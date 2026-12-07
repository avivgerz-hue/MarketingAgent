import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine, Runner, RunResult } from "@marketingagent/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COMMANDS, type Deps, type IO, main } from "../src/index.js";

function capture(cwd: string) {
  let out = "";
  let err = "";
  const io: IO = {
    stdout: {
      write: (t) => {
        out += t;
      },
    },
    stderr: {
      write: (t) => {
        err += t;
      },
    },
    cwd,
    env: {},
  };
  return { io, out: () => out, err: () => err };
}

const engine = {
  id: "fake",
  name: "Fake",
  probe: async () => ({ id: "fake", name: "Fake", available: true, issues: [] }),
  fingerprint: async () => "fake",
} as unknown as RenderEngine;

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-audio-cli-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

type Answers = Record<string, unknown>;

function deps(answers: Answers, calls: string[][] = []): Deps {
  const runner: Runner = async (command, args) => {
    calls.push([command, ...args]);
    const sub = args[args.indexOf("marketingagent_audio") + 1] ?? "";
    const answer = answers[sub];
    const result: RunResult = {
      command,
      args,
      code: 0,
      signal: null,
      stdout: `${JSON.stringify(
        answer instanceof Error
          ? { ok: false, error: { code: "no-model", message: answer.message, fix: "install it" } }
          : { ok: true, data: answer },
      )}\n`,
      stderr: "",
      durationMs: 1,
      timedOut: false,
    };
    return result;
  };
  return { engine, runner, tmpDir: work };
}

async function makeProject(extra: Record<string, unknown> = {}) {
  const dir = join(work, "film");
  const c = capture(work);
  expect(await main(["init", "Film", "--dir", dir, "--json"], c.io, deps({}))).toBe(0);
  const file = join(dir, "video.json");
  const video = JSON.parse(await readFile(file, "utf8"));
  Object.assign(video, extra);
  await writeFile(file, JSON.stringify(video, null, 2));
  return dir;
}

describe("the audio commands", () => {
  it("are registered and documented in --help", async () => {
    const names = COMMANDS.map((c) => c.name);
    for (const name of ["voice", "captions", "music", "snap", "sfx", "mix", "inspect"])
      expect(names).toContain(name);
    const c = capture(work);
    expect(await main(["mix", "--help"], c.io, deps({}))).toBe(0);
    expect(c.out()).toContain("--target");
    expect(c.out()).toContain("--no-verify");
  });

  it("voice --list prints the catalog without needing a project", async () => {
    const c = capture(work);
    const data = {
      default: "af_heart",
      voices: [
        { id: "af_heart", accent: "American", gender: "female", grade: "A", character: "warm" },
      ],
    };
    expect(await main(["voice", "--list"], c.io, deps({ voice: data }))).toBe(0);
    expect(c.out()).toContain("af_heart");
    expect(c.out()).toContain("Default: af_heart");
  });

  it("voice speaks the script, prints line times and words to check", async () => {
    const dir = await makeProject({
      audio: { voice: { lines: [{ id: "hook", text: "Hello Flurbix." }] } },
    });
    await mkdir(join(dir, "audio"), { recursive: true });
    await writeFile(
      join(dir, "audio/voice.words.json"),
      JSON.stringify({ words: [{ text: "Hello", start: 0.4, end: 0.7 }] }),
    );
    const answer = {
      provider: "kokoro",
      wav: join(dir, "audio/voice.wav"),
      words: join(dir, "audio/voice.words.json"),
      wordCount: 2,
      duration: 1.6,
      lines: [{ id: "hook", start: 0.4, end: 1.6, cached: false, unknownWords: ["Flurbix"] }],
      unknownWords: ["Flurbix"],
      skippedSymbols: [],
    };
    const c = capture(dir);
    expect(await main(["voice", dir], c.io, deps({ voice: answer }))).toBe(0);
    expect(c.out()).toContain("hook");
    expect(c.out()).toContain("Flurbix");
    expect(c.out()).toContain("markers.words");
    const j = capture(dir);
    expect(await main(["voice", dir, "--json"], j.io, deps({ voice: answer }))).toBe(0);
    expect(JSON.parse(j.out()).data.unknownWords).toEqual(["Flurbix"]);
  });

  it("explains a missing model with its fix, as an error", async () => {
    const dir = await makeProject({ audio: { voice: { lines: [{ id: "a", text: "Hi." }] } } });
    const c = capture(dir);
    const code = await main(["voice", dir, "--json"], c.io, deps({ voice: new Error("no model") }));
    expect(code).toBe(1);
    const parsed = JSON.parse(c.out());
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe("no-model");
    expect(parsed.error.message).toContain("install it");
  });

  it("voice without a script says what to add, as bad usage", async () => {
    const dir = await makeProject();
    const c = capture(dir);
    expect(await main(["voice", dir, "--json"], c.io, deps({}))).toBe(2);
    expect(JSON.parse(c.out()).error.message).toContain("audio.voice");
  });

  it("snap shows each cut and what it did; --dry-run changes nothing", async () => {
    const dir = await makeProject({ markers: { tempo: { bpm: 120, offset: 0 } } });
    const before = await readFile(join(dir, "video.json"), "utf8");
    const c = capture(dir);
    expect(await main(["snap", dir, "--dry-run", "--tolerance", "0.25"], c.io, deps({}))).toBe(0);
    expect(c.out()).toMatch(/mid transition|cut/);
    expect(await readFile(join(dir, "video.json"), "utf8")).toBe(before);
    const bad = capture(dir);
    expect(await main(["snap", dir, "--tolerance", "5"], bad.io, deps({}))).toBe(2);
  });

  it("mix reports loudness, balance and sync, and fails when it did not pass", async () => {
    const dir = await makeProject({
      audio: { voice: { lines: [{ id: "a", text: "Hi." }] }, music: { mood: "lo-fi" } },
      markers: { words: [{ text: "Hi.", start: 0.5, end: 0.8 }] },
    });
    await mkdir(join(dir, "audio"), { recursive: true });
    await writeFile(join(dir, "audio/voice.wav"), "x");
    await writeFile(join(dir, "audio/music.wav"), "x");
    const report = {
      target: { lufs: -14, truePeakDb: -1 },
      measured: { integratedLufs: -14.1, truePeakDb: -1.4, loudnessRange: 3, clippedSamples: 0 },
      balance: { voiceToMusicDb: 13, musicDuckDb: 9 },
      pass: true,
    };
    const sync = { pass: true, words: 1, aligned: 1, driftMeanAbsMs: 12, rawMeanAbsMs: 80 };
    const ok = capture(dir);
    expect(await main(["mix", dir], ok.io, deps({ mix: report, verify: sync }))).toBe(0);
    expect(ok.out()).toContain("-14.1 LUFS");
    expect(ok.out()).toContain("voice sits 13.0 dB");
    expect(ok.out()).toContain("drift 12 ms");
    expect(ok.out()).toContain("Passed.");
    const bad = capture(dir);
    const code = await main(
      ["mix", dir, "--json"],
      bad.io,
      deps({ mix: { ...report, pass: false }, verify: sync }),
    );
    expect(code).toBe(1);
    expect(JSON.parse(bad.out()).error.code).toBe("mix-failed");
  });

  it("doctor --audio lists models and capabilities", async () => {
    const c = capture(work);
    const data = {
      models: [{ name: "kokoro-v1.0.onnx", installed: false, bytes: 325000000, purpose: "voice" }],
      installed: null,
      capabilities: { voice: false, captions: true, musicProcedural: true, aligner: true },
      gpu: null,
      aceStep: { available: false, reason: "no GPU" },
      samples: { instruments: 19 },
      modelsDir: "/m",
    };
    const calls: string[][] = [];
    await main(["doctor", "--audio"], c.io, deps({ doctor: data }, calls));
    expect(c.out()).toContain("kokoro-v1.0.onnx: missing");
    expect(c.out()).toContain("doctor --install-models");
    expect(c.out()).toContain("19 instruments");
    expect(calls.some((a) => a.includes("doctor"))).toBe(true);
  });

  it("render gets --no-audio", async () => {
    const c = capture(work);
    expect(await main(["render", "--help"], c.io, deps({}))).toBe(0);
    expect(c.out()).toContain("--no-audio");
  });
});

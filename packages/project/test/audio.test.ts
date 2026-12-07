import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CompiledFilm } from "@marketingagent/compiler";
import type { Runner, RunResult } from "@marketingagent/engine";
import { resolveTiming, type Scene, type VideoJson } from "@marketingagent/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AudioToolError,
  assembleVideo,
  audioInvocation,
  beatTimes,
  buildCaptions,
  buildMix,
  buildMusic,
  buildSfx,
  buildVoice,
  callAudio,
  captionsPath,
  dropWaitingCaptionWords,
  editVideoJson,
  filmDuration,
  loadCaptions,
  loadProject,
  mixPath,
  type Project,
  ProjectError,
  snapCuts,
  speechWindows,
} from "../src/index.js";

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-audio-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
  delete process.env.MARKETINGAGENT_AUDIO_PYTHON;
});

const plain = (text: string, extra: Record<string, unknown> = {}) => ({
  id: "bg",
  component: "background" as const,
  props: {},
  ...extra,
  _text: text,
});
void plain;

function video(extra: Partial<VideoJson> = {}): VideoJson {
  const scene = (id: string, duration: number, transitionOut = true): Scene => ({
    id,
    duration,
    layers: [
      { id: "bg", component: "background" as const, props: {} },
      {
        id: "t",
        component: "title" as const,
        props: { text: id, fit: "shrink" as const },
        in: { preset: "rise" as const, unit: "words" as const, at: 0.1 },
      },
    ],
    ...(transitionOut
      ? { transitionOut: { type: "push" as const, direction: "left" as const, duration: 0.5 } }
      : {}),
  });
  return {
    schema: 1,
    meta: { id: "t", fps: 30, aspects: ["16:9"], seed: 1 },
    style: { pack: "swiss-minimal" },
    markers: { tempo: { bpm: 120, offset: 0, beatsPerBar: 4 } },
    scenes: [scene("a", 4.45), scene("b", 4.4), scene("c", 4.5, false)],
    ...extra,
  };
}

async function projectWith(v: VideoJson): Promise<Project> {
  await writeFile(join(work, "video.json"), `${JSON.stringify(v, null, 2)}\n`);
  return loadProject(work);
}

interface Call {
  command: string;
  args: string[];
  request?: Record<string, unknown>;
}

function fakeRunner(answers: Record<string, unknown>, calls: Call[] = []): Runner {
  return async (command, args, options) => {
    const file = args[args.indexOf("--request") + 1];
    const sub = args[args.indexOf("marketingagent_audio") + 1] ?? "";
    calls.push({
      command,
      args,
      ...(file ? { request: JSON.parse(await readFile(file, "utf8")) } : {}),
    });
    options?.onLine?.(JSON.stringify({ type: "progress", stage: "x" }), "stderr");
    const answer = answers[sub];
    const result: RunResult = {
      command,
      args,
      code: 0,
      signal: null,
      stdout: `${JSON.stringify(
        answer instanceof Error
          ? { ok: false, error: { code: "boom", message: answer.message, fix: "do this" } }
          : { ok: true, data: answer },
      )}\n`,
      stderr: "",
      durationMs: 1,
      timedOut: false,
    };
    return result;
  };
}

const services = (runner: Runner) => ({ engine: {} as never, runner });

describe("the bridge to the audio tools", () => {
  it("runs Python through uv by default and through MARKETINGAGENT_AUDIO_PYTHON when set", () => {
    const viaUv = audioInvocation("voice", "/tmp/r.json");
    expect(viaUv.command).toBe("uv");
    expect(viaUv.args).toEqual(
      expect.arrayContaining(["run", "--frozen", "-m", "marketingagent_audio", "voice", "--json"]),
    );
    process.env.MARKETINGAGENT_AUDIO_PYTHON = "/venv/bin/python";
    const direct = audioInvocation("mix", undefined, ["--x"]);
    expect(direct.command).toBe("/venv/bin/python");
    expect(direct.args.slice(-1)).toEqual(["--x"]);
    expect(direct.env.PYTHONPATH).toBe(direct.cwd);
  });

  it("sends the request as a file and returns the data", async () => {
    const calls: Call[] = [];
    const project = await projectWith(video());
    const data = await callAudio<{ hello: string }>(
      project,
      "voice",
      { a: 1 },
      services(fakeRunner({ voice: { hello: "world" } }, calls)),
    );
    expect(data.hello).toBe("world");
    expect(calls[0]?.request).toEqual({ a: 1 });
  });

  it("turns a tool error into one with its code and fix, and a missing uv into advice", async () => {
    const project = await projectWith(video());
    await expect(
      callAudio(project, "voice", {}, services(fakeRunner({ voice: new Error("no model") }))),
    ).rejects.toMatchObject({ code: "boom", message: "no model", fix: "do this" });
    const missing: Runner = async (command, args) => ({
      command,
      args,
      code: null,
      signal: null,
      stdout: "",
      stderr: "",
      durationMs: 0,
      timedOut: false,
      spawnError: "ENOENT",
    });
    await expect(callAudio(project, "voice", {}, services(missing))).rejects.toMatchObject({
      code: "uv-missing",
    });
    const garbage: Runner = async (command, args) => ({
      command,
      args,
      code: 1,
      signal: null,
      stdout: "Traceback...",
      stderr: "boom",
      durationMs: 0,
      timedOut: false,
    });
    await expect(callAudio(project, "voice", {}, services(garbage))).rejects.toBeInstanceOf(
      AudioToolError,
    );
  });
});

describe("voice, captions, music and the markers", () => {
  it("voice writes the word times into video.json as markers", async () => {
    const v = video({
      audio: { voice: { lines: [{ id: "a", text: "Hello there." }], lexicon: "audio/lex.json" } },
    });
    const project = await projectWith(v);
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(
      join(work, "audio/voice.words.json"),
      JSON.stringify({
        words: [
          { text: "Hello", start: 0.5, end: 0.8 },
          { text: "there.", start: 0.9, end: 1.3 },
        ],
      }),
    );
    const calls: Call[] = [];
    const answer = {
      provider: "kokoro",
      wav: join(work, "audio/voice.wav"),
      words: join(work, "audio/voice.words.json"),
      wordCount: 2,
      duration: 1.3,
      lines: [{ id: "a", start: 0.5, end: 1.3, cached: false, unknownWords: [] }],
      unknownWords: [],
      skippedSymbols: [],
    };
    const { project: next, result } = await buildVoice(
      project,
      services(fakeRunner({ voice: answer }, calls)),
      {
        speed: 0.9,
      },
    );
    expect(next.video.markers?.words).toEqual([
      { text: "Hello", start: 0.5, end: 0.8 },
      { text: "there.", start: 0.9, end: 1.3 },
    ]);
    expect(next.video.markers?.tempo?.bpm).toBe(120); // other markers are kept
    expect(result.wav).toBe("audio/voice.wav");
    expect(calls[0]?.request).toMatchObject({
      speed: 0.9,
      provider: "kokoro",
      lexicon: join(work, "audio/lex.json"),
    });
    const onDisk = JSON.parse(await readFile(join(work, "video.json"), "utf8"));
    expect(onDisk.markers.words).toHaveLength(2);
  });

  it("voice needs a script, captions need word times", async () => {
    const project = await projectWith(video());
    await expect(buildVoice(project, services(fakeRunner({})))).rejects.toBeInstanceOf(
      ProjectError,
    );
    await expect(buildCaptions(project, services(fakeRunner({})))).rejects.toThrow(/voice/);
  });

  it("captions come back with project relative paths, one set per aspect", async () => {
    const project = await projectWith(video());
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(join(work, "audio/voice.words.json"), "{}");
    const calls: Call[] = [];
    const out = await buildCaptions(
      project,
      services(
        fakeRunner(
          {
            captions: {
              aspects: {
                "16:9": {
                  files: { json: join(work, "audio/captions.json") },
                  cues: 3,
                  warnings: [],
                },
              },
            },
          },
          calls,
        ),
      ),
    );
    expect(out.aspects["16:9"]?.files.json).toBe("audio/captions.json");
    expect(calls[0]?.request?.aspects).toEqual(["16:9"]);
    expect(captionsPath("16:9")).toBe("audio/captions.json");
    expect(captionsPath("9:16")).toBe("audio/captions.9x16.json");
  });

  it("music writes tempo and snapped hits, and detects the beats of a file you supply", async () => {
    const v = video({ audio: { music: { mood: "lo-fi" } }, markers: { hits: { logo: 5.03 } } });
    const project = await projectWith(v);
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(
      join(work, "audio/music.grid.json"),
      JSON.stringify({ bpm: 96, beatsPerBar: 4, offset: 0, beats: [0, 0.625] }),
    );
    const calls: Call[] = [];
    const { project: next, result } = await buildMusic(
      project,
      services(
        fakeRunner(
          {
            music: {
              provider: "procedural",
              fallbackReason: null,
              wav: join(work, "audio/music.wav"),
              grid: join(work, "audio/music.grid.json"),
              bpm: 96,
              key: "C major",
              bars: 12,
              sections: [],
              hits: [{ name: "logo", requested: 5.03, snapped: 5.0, delta: -0.03 }],
              seconds: filmDuration(project),
            },
          },
          calls,
        ),
      ),
    );
    expect(next.video.markers?.tempo).toEqual({ bpm: 96, offset: 0, beatsPerBar: 4 });
    expect(next.video.markers?.hits?.logo).toBe(5);
    expect(result.bpm).toBe(96);
    expect(calls[0]?.request?.duration).toBeCloseTo(filmDuration(project), 3);
    // a logo hit is a sting cue for the music (and is snapped back into the markers)
    expect(calls[0]?.request?.hits).toEqual({});
    expect(calls[0]?.request?.cues).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "logo", kind: "sting", t: 5.03 })]),
    );
    expect(calls[0]?.request?.stems).toBe(true);

    const own = await projectWith(video({ audio: { music: { src: "audio/mine.mp3" } } }));
    const detected = await buildMusic(
      own,
      services(
        fakeRunner({
          beats: {
            bpm: 101.5,
            beats: [0.2, 0.8, 1.4],
            offset: 0.2,
            beatsPerBar: 4,
            confidence: 0.9,
          },
        }),
      ),
    );
    expect(detected.result.detected).toBe(true);
    expect(detected.project.video.markers?.beats).toEqual([0.2, 0.8, 1.4]);
  });

  it("sfx asks for events from the compiled film and respects off", async () => {
    const project = await projectWith(video({ audio: { sfx: { density: "sparse" } } }));
    const calls: Call[] = [];
    const out = await buildSfx(
      project,
      services(
        fakeRunner(
          {
            sfx: {
              wav: join(work, "audio/sfx.wav"),
              placed: [],
              dropped: [],
              events: 7,
              soundsPerSecond: 0.2,
            },
          },
          calls,
        ),
      ),
    );
    expect(out?.events).toBe(7);
    const request = calls[0]?.request as {
      events: { kind: string }[];
      density: string;
      duration: number;
    };
    expect(request.density).toBe("sparse");
    // Spotted from the motion data, in the style pack's own material (swiss-minimal: digital).
    expect((request as { mode?: string }).mode).toBe("auto");
    expect((request as { material?: string }).material).toBe("digital");
    expect(request.events.every((e) => "velocity" in e && "size" in e && "x" in e)).toBe(true);
    expect(request.events.some((e) => e.kind === "transition")).toBe(true);
    expect(request.duration).toBeCloseTo(filmDuration(project), 3);
    const off = await projectWith(video({ audio: { sfx: { density: "off" } } }));
    expect(await buildSfx(off, services(fakeRunner({})))).toBeNull();
  });

  it("mix passes what exists, writes the report and checks sync", async () => {
    const project = await projectWith(
      video({
        audio: {
          voice: { lines: [{ id: "a", text: "Hi." }] },
          music: { mood: "lo-fi" },
          master: { duckDb: 9 },
        },
        markers: { words: [{ text: "Hi.", start: 0.5, end: 0.8 }] },
      }),
    );
    await mkdir(join(work, "audio"), { recursive: true });
    for (const f of ["voice.wav", "music.wav"]) await writeFile(join(work, "audio", f), "x");
    const calls: Call[] = [];
    const report = { target: { lufs: -14 }, measured: { integratedLufs: -14.1 }, pass: true };
    const out = await buildMix(
      project,
      services(
        fakeRunner(
          { mix: report, verify: { pass: true, driftMeanAbsMs: 12, aligned: 1, words: 1 } },
          calls,
        ),
      ),
    );
    expect(out.passed).toBe(true);
    expect(out.file).toBe("audio/mix.wav");
    const mixRequest = calls.find((c) => c.args.includes("mix"))?.request as Record<
      string,
      unknown
    >;
    expect(mixRequest).toMatchObject({
      target: "social",
      duckDb: 9,
      voice: join(work, "audio/voice.wav"),
    });
    expect(mixRequest.sfx).toBeUndefined();
    expect(JSON.parse(await readFile(join(work, "audio/mix.report.json"), "utf8")).pass).toBe(true);
    const failing = await buildMix(
      project,
      services(fakeRunner({ mix: report, verify: { pass: false } })),
    );
    expect(failing.passed).toBe(false);
    await expect(buildMix(await projectWith(video()), services(fakeRunner({})))).rejects.toThrow(
      /nothing to mix/i,
    );
  });
});

describe("snapping cuts to the beat", () => {
  it("lists beats from the tempo grid or explicit beats", async () => {
    const project = await projectWith(video());
    expect(beatTimes(project.video, 2).slice(0, 4)).toEqual([0, 0.5, 1, 1.5]);
    const explicit = await projectWith(video({ markers: { beats: [0.1, 0.7, 1.2] } }));
    expect(beatTimes(explicit.video, 5)).toEqual([0.1, 0.7, 1.2]);
  });

  it("moves each cut onto a beat, keeps the film as long as it was, and is stable", async () => {
    const project = await projectWith(video());
    const before = filmDuration(project);
    const { project: next, moves } = await snapCuts(project, 0.25, true);
    expect(moves).toHaveLength(2);
    expect(moves.every((m) => Math.abs(m.after - m.beat) < 0.034 + 1e-9)).toBe(true);
    expect(filmDuration(next)).toBeCloseTo(before, 2);
    const again = await snapCuts(next, 0.25, false);
    expect(again.moves.every((m) => !m.moved)).toBe(true);
    const onDisk = JSON.parse(await readFile(join(work, "video.json"), "utf8"));
    expect(onDisk.scenes[0].duration).not.toBe(4.45);
  });

  it("leaves a cut alone when no beat is close enough, and says so; a dry run changes nothing", async () => {
    const project = await projectWith(video({ markers: { tempo: { bpm: 30, offset: 0.1 } } }));
    const { moves } = await snapCuts(project, 0.05, true);
    expect(moves.some((m) => m.reason === "no beat close enough")).toBe(true);
    const dry = await projectWith(video());
    await snapCuts(dry, 0.25, false);
    expect(JSON.parse(await readFile(join(work, "video.json"), "utf8")).scenes[0].duration).toBe(
      4.45,
    );
  });

  it("moves a scene with its own start together with its cut, keeping its end", async () => {
    const base = video();
    // Give every scene an explicit start and keep the 0.5 s overlap of the transition.
    let at = 0;
    const scenes = base.scenes.map((sc, i) => {
      const out = { ...sc, start: Number(at.toFixed(3)) } as Scene;
      at += (sc.duration as number) - (i < base.scenes.length - 1 ? 0.5 : 0);
      return out;
    });
    const project = await projectWith({ ...base, scenes });
    const before = filmDuration(project);
    const { project: next, moves } = await snapCuts(project, 0.25, true);
    expect(moves.some((m) => m.moved)).toBe(true);
    // the overlap of every transition is still its length, so the film still resolves
    const timing = resolveTiming(next.video, 30);
    expect(
      timing.scenes[0] && timing.scenes[1] ? timing.scenes[0].end - timing.scenes[1].start : 0,
    ).toBeCloseTo(0.5, 1);
    expect(
      timing.scenes[1] && timing.scenes[2] ? timing.scenes[1].end - timing.scenes[2].start : 0,
    ).toBeCloseTo(0.5, 1);
    expect(filmDuration(next)).toBeCloseTo(before, 1);
  });

  it("needs a beat grid", async () => {
    const bare = video();
    delete bare.markers;
    await expect(snapCuts(await projectWith(bare), 0.2, true)).rejects.toThrow(/beat grid/);
  });

  it("merges words into the quiet stretches effects must avoid", () => {
    expect(
      speechWindows([
        { start: 1, end: 1.4 },
        { start: 1.5, end: 2 },
        { start: 4, end: 4.5 },
      ]),
    ).toEqual([
      [1, 2],
      [4, 4.5],
    ]);
  });
});

describe("captions and the mix in the render", () => {
  it("loads captions for an aspect, and refuses a broken file", async () => {
    const project = await projectWith(video());
    expect(loadCaptions(project, "16:9")).toBeUndefined();
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(join(work, "audio/captions.json"), JSON.stringify({ version: 1, cues: [] }));
    expect(loadCaptions(project, "16:9")?.cues).toEqual([]);
    expect(loadCaptions(project, "9:16")).toBeUndefined();
    await writeFile(join(work, "audio/captions.json"), "not json");
    expect(() => loadCaptions(project, "16:9")).toThrow(ProjectError);
    const off = await projectWith(video({ captions: { enabled: false } }));
    await writeFile(join(work, "audio/captions.json"), JSON.stringify({ version: 1, cues: [{}] }));
    expect(loadCaptions(off, "16:9")).toBeUndefined();
  });

  it("finds the mix by the default name or the one video.json gives", async () => {
    const project = await projectWith(video());
    expect(mixPath(project)).toBeUndefined();
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(join(work, "audio/mix.wav"), "x");
    expect(mixPath(project)).toBe(join(work, "audio/mix.wav"));
    await writeFile(join(work, "audio/final.wav"), "x");
    expect(mixPath(await projectWith(video({ audio: { mix: "audio/final.wav" } })))).toBe(
      join(work, "audio/final.wav"),
    );
  });

  it("assembles with an AAC track when a mix is given, and without audio otherwise", async () => {
    const seen: string[][] = [];
    const runner: Runner = async (command, args) => {
      seen.push(args);
      return {
        command,
        args,
        code: 0,
        signal: null,
        stdout: "",
        stderr: "",
        durationMs: 0,
        timedOut: false,
      };
    };
    const base = {
      clips: ["a.mp4", "b.mp4"],
      fps: 30,
      crf: 18,
      preset: "slow",
      output: join(work, "o.mp4"),
      workDir: join(work, "w"),
    };
    await assembleVideo(base, runner);
    await assembleVideo({ ...base, audio: { path: "/m.wav", durationSec: 30.0333 } }, runner);
    expect(seen[0]).toContain("-an");
    expect(seen[0]).not.toContain("aac");
    const withAudio = seen[1] ?? [];
    expect(withAudio).toEqual(
      expect.arrayContaining(["-i", "/m.wav", "-c:a", "aac", "-t", "30.0333", "-map", "1:a:0"]),
    );
    expect(withAudio).not.toContain("-an");
    expect(withAudio.slice(-1)).toEqual([join(work, "o.mp4")]);
  });

  it("edits video.json without breaking it", async () => {
    const project = await projectWith(video());
    await expect(
      editVideoJson(project, (raw) => {
        raw.scenes = [];
      }),
    ).rejects.toBeInstanceOf(ProjectError);
    expect(JSON.parse(await readFile(join(work, "video.json"), "utf8")).scenes).toHaveLength(3);
  });
});

describe("the browser audit and waiting captions", () => {
  const film = {
    captionCues: [
      {
        id: "c1",
        start: 1,
        end: 2.5,
        text: "puzzle.",
        lines: [[{ text: "puzzle.", start: 1, end: 1.5 }]],
      },
      {
        id: "c2",
        start: 5,
        end: 6,
        text: "Forty",
        lines: [[{ text: "Forty", start: 5, end: 5.4 }]],
      },
    ],
  } as unknown as CompiledFilm;
  const finding = (word: string, timeSec: number, code = "outside_safe_zone") => ({
    section: "layout" as const,
    severity: "warning" as const,
    code,
    message: `<span> "${word}" is outside the safe area: TikTok (bottom edge).`,
    timeSec,
  });

  it("ignores a caption word whose cue is not on screen, and keeps one that is", () => {
    const report = {
      ok: true,
      errors: [],
      warnings: [finding("puzzle.", 1.67), finding("Forty", 1.67), finding("Other", 1.67)],
    };
    const out = dropWaitingCaptionWords(report, film);
    expect(out.warnings.map((w) => w.message.match(/"(.+?)"/)?.[1])).toEqual(["puzzle.", "Other"]);
  });

  it("leaves other findings alone and returns the report unchanged without captions", () => {
    const report = { ok: false, errors: [finding("Forty", 1, "text_box_overflow")], warnings: [] };
    expect(dropWaitingCaptionWords(report, film).errors).toHaveLength(1);
    expect(dropWaitingCaptionWords(report, { captionCues: [] } as unknown as CompiledFilm)).toBe(
      report,
    );
  });
});

describe("a style pack's audio defaults", () => {
  const spoken = {
    wav: "audio/voice.wav",
    words: "audio/voice.words.json",
    wordCount: 1,
    duration: 1,
    lines: [],
    unknownWords: [],
    skippedSymbols: [],
  };

  it("supplies the voice and pace when the video does not say", async () => {
    const v = video();
    v.style.pack = "cinematic-dark";
    v.audio = { voice: { lines: [{ id: "a", text: "Hello." }] } };
    const project = await projectWith(v);
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(join(work, "audio/voice.words.json"), JSON.stringify({ words: [] }));
    const calls: Call[] = [];
    await buildVoice(
      project,
      services(
        fakeRunner({ voice: { ...spoken, words: join(work, "audio/voice.words.json") } }, calls),
      ),
    );
    expect(calls[0]?.request).toMatchObject({ voice: "am_onyx", speed: 0.92 });
    // What the video says wins.
    v.audio = { voice: { voice: "af_heart", speed: 1.1, lines: [{ id: "a", text: "Hello." }] } };
    const own = await projectWith(v);
    const again: Call[] = [];
    await buildVoice(
      own,
      services(
        fakeRunner({ voice: { ...spoken, words: join(work, "audio/voice.words.json") } }, again),
      ),
    );
    expect(again[0]?.request).toMatchObject({ voice: "af_heart", speed: 1.1 });
  });

  it("supplies the music mood, tempo and energy, and the sound set", async () => {
    const v = video();
    v.style.pack = "retro-synthwave";
    v.audio = { music: {}, sfx: {} };
    const project = await projectWith(v);
    const calls: Call[] = [];
    const answer = {
      provider: "procedural",
      fallbackReason: null,
      wav: join(work, "audio/music.wav"),
      grid: join(work, "audio/music.grid.json"),
      bpm: 104,
      key: "A minor",
      bars: 8,
      sections: [],
      hits: [],
      seconds: 8,
    };
    await mkdir(join(work, "audio"), { recursive: true });
    await writeFile(
      join(work, "audio/music.grid.json"),
      JSON.stringify({ bpm: 104, beatsPerBar: 4, offset: 0, beats: [0] }),
    );
    await buildMusic(project, services(fakeRunner({ music: answer }, calls)));
    expect(calls[0]?.request).toMatchObject({ mood: "synthwave", bpm: 104, energy: "arc" });
    const sfxCalls: Call[] = [];
    await buildSfx(
      project,
      services(
        fakeRunner(
          { sfx: { wav: "x", placed: [], dropped: [], events: 0, soundsPerSecond: 0 } },
          sfxCalls,
        ),
      ),
    );
    expect(sfxCalls[0]?.request).toMatchObject({ density: "normal", material: "synth" });
  });
});

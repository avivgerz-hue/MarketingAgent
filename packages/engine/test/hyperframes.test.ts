import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EngineError,
  engineEnvironment,
  HyperFramesEngine,
  PINNED_ENGINE_VERSION,
  type ProgressEvent,
  parseJsonOutput,
  parseProgressLine,
  type RunOptions,
  type RunResult,
  renderTimeoutMs,
} from "../src/index.js";

const result = (partial: Partial<RunResult>): RunResult => ({
  command: "",
  args: [],
  code: 0,
  signal: null,
  stdout: "",
  stderr: "",
  durationMs: 1,
  timedOut: false,
  ...partial,
});

interface Call {
  command: string;
  args: string[];
  options: RunOptions | undefined;
}

let work: string;
let project: string;
let bin: string;

beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-engine-"));
  project = join(work, "project");
  await mkdir(project);
  await writeFile(join(project, "index.html"), "<html></html>");
  await mkdir(join(work, "hf", "bin"), { recursive: true });
  await writeFile(join(work, "hf", "package.json"), JSON.stringify({ version: "9.9.9" }));
  bin = join(work, "hf", "bin", "hyperframes.mjs");
  await writeFile(bin, "");
});

afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

function engineWith(handler: (call: Call) => RunResult | Promise<RunResult>, calls: Call[] = []) {
  return new HyperFramesEngine({
    binPath: bin,
    browserPath: "/x/chrome",
    env: { PATH: "/usr/bin", HYPERFRAMES_API_KEY: "secret", KEEP: "1" },
    runner: async (command, args, options) => {
      const call = { command, args, options };
      calls.push(call);
      return handler(call);
    },
  });
}

describe("engine environment", () => {
  it("switches off telemetry, update checks, skill installs and cloud keys", () => {
    const env = engineEnvironment({ HYPERFRAMES_API_KEY: "k", KEEP: "1" }, "/x/chrome");
    expect(env.HYPERFRAMES_NO_TELEMETRY).toBe("1");
    expect(env.DO_NOT_TRACK).toBe("1");
    expect(env.HYPERFRAMES_NO_UPDATE_CHECK).toBe("1");
    expect(env.HYPERFRAMES_SKIP_SKILLS).toBe("1");
    expect(env.HYPERFRAMES_API_KEY).toBeUndefined();
    expect(env.HYPERFRAMES_BROWSER_PATH).toBe("/x/chrome");
    expect(env.KEEP).toBe("1");
  });

  it("pins the same HyperFrames version that package.json installs", async () => {
    const manifest = JSON.parse(
      await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    expect(manifest.dependencies.hyperframes).toBe(PINNED_ENGINE_VERSION);
  });
});

describe("parseJsonOutput", () => {
  it("parses clean JSON and JSON surrounded by log lines", () => {
    expect(parseJsonOutput<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonOutput<{ a: number }>('[log] hi\n{"a":2}\n[log] bye')).toEqual({ a: 2 });
    expect(parseJsonOutput("no json")).toBeUndefined();
    expect(parseJsonOutput("")).toBeUndefined();
  });
});

describe("HyperFramesEngine", () => {
  it("probe reports the version and the browser", async () => {
    const probe = await engineWith(() => result({})).probe();
    expect(probe).toMatchObject({
      id: "hyperframes",
      version: "9.9.9",
      available: true,
      issues: [],
    });
    expect(probe.browser?.path).toBe("/x/chrome");
  });

  it("lint runs the engine linter with the safe environment and maps findings", async () => {
    const calls: Call[] = [];
    const engine = engineWith(
      () =>
        result({
          code: 1,
          stdout: JSON.stringify({
            findings: [
              {
                code: "a",
                severity: "error",
                message: "bad",
                file: "index.html",
                line: 3,
                fixHint: "do x",
              },
              { code: "b", severity: "warning", message: "meh" },
              { code: "c", severity: "weird", message: "?" },
            ],
          }),
        }),
      calls,
    );
    const report = await engine.lint(project);
    expect(report).toMatchObject({ ok: false, errorCount: 1, warningCount: 1 });
    expect(report.findings[0]).toMatchObject({ code: "a", line: 3, fixHint: "do x" });
    expect(report.findings[2]?.severity).toBe("info");
    expect(calls[0]?.args).toEqual([bin, "lint", "--json"]);
    expect(calls[0]?.options?.cwd).toBe(project);
    expect(calls[0]?.options?.env?.HYPERFRAMES_NO_TELEMETRY).toBe("1");
    expect(calls[0]?.options?.env?.HYPERFRAMES_API_KEY).toBeUndefined();
  });

  it("lint throws when the engine returns no report", async () => {
    await expect(
      engineWith(() => result({ code: 2, stderr: "boom" })).lint(project),
    ).rejects.toMatchObject({
      code: "lint-failed",
    });
  });

  it("refuses a folder without index.html", async () => {
    const empty = join(work, "empty");
    await mkdir(empty);
    await expect(engineWith(() => result({})).lint(empty)).rejects.toMatchObject({
      code: "invalid-project",
    });
  });

  it("render passes quality, fps, format, workers, range and strict through", async () => {
    const calls: Call[] = [];
    const output = join(work, "out", "video.mp4");
    const engine = engineWith((call) => {
      if (call.command === "ffprobe") {
        return result({
          stdout: JSON.stringify({
            streams: [
              {
                codec_type: "video",
                codec_name: "h264",
                width: 1920,
                height: 1080,
                avg_frame_rate: "30/1",
                pix_fmt: "yuv420p",
              },
            ],
            format: { duration: "5.0", size: "1000" },
          }),
        });
      }
      return result({});
    }, calls);
    // The fake render writes nothing, so create the output as the real one would.
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, "x");
    const rendered = await engine.renderVideo(project, {
      output,
      quality: "high",
      fps: 24,
      format: "mp4",
      workers: 2,
      startSec: 1,
      endSec: 3,
    });
    const render = calls.find((c) => c.args.includes("render"));
    expect(render?.args).toEqual([
      bin,
      "render",
      "--output",
      output,
      "--quality",
      "delivery",
      "--fps",
      "24",
      "--format",
      "mp4",
      "--workers",
      "2",
      "--start",
      "1",
      "--end",
      "3",
      "--strict",
    ]);
    expect(rendered.engineVersion).toBe("9.9.9");
    expect(rendered.media.video).toMatchObject({ width: 1920, height: 1080, fps: 30 });
  });

  it("maps quality names and omits --strict when asked", async () => {
    const calls: Call[] = [];
    const output = join(work, "v.mp4");
    await writeFile(output, "x");
    const engine = engineWith(
      (c) => (c.command === "ffprobe" ? result({ stdout: "{}" }) : result({})),
      calls,
    );
    await engine.renderVideo(project, { output, quality: "draft", strict: false });
    const args = calls.find((c) => c.args.includes("render"))?.args ?? [];
    expect(args).toContain("draft");
    expect(args).not.toContain("--strict");
    await engine.renderVideo(project, { output });
    expect(calls.filter((c) => c.args.includes("render")).at(-1)?.args).toContain("looks");
  });

  it("render fails clearly when the engine fails or produces no file", async () => {
    const missingOutput = join(work, "never.mp4");
    await expect(
      engineWith(() => result({ code: 1, stderr: "chrome crashed" })).renderVideo(project, {
        output: missingOutput,
      }),
    ).rejects.toMatchObject({
      code: "render-failed",
      details: expect.stringContaining("chrome crashed"),
    });
    await expect(
      engineWith(() => result({ code: 0 })).renderVideo(project, { output: missingOutput }),
    ).rejects.toBeInstanceOf(EngineError);
  });

  it("render reports a timeout", async () => {
    await expect(
      engineWith(() => result({ code: null, timedOut: true })).renderVideo(project, {
        output: join(work, "t.mp4"),
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("snapshot parses the frame list", async () => {
    const calls: Call[] = [];
    const engine = engineWith(
      () =>
        result({
          stdout: JSON.stringify({
            frames: [
              { path: "/a.png", time: 1 },
              { path: "/b.png", time: 2 },
            ],
            contactSheets: ["/s.jpg"],
          }),
        }),
      calls,
    );
    const snap = await engine.snapshot(project, { atSec: [1, 2], outDir: join(work, "snaps") });
    expect(snap).toEqual({
      frames: [
        { timeSec: 1, path: "/a.png" },
        { timeSec: 2, path: "/b.png" },
      ],
      contactSheet: "/s.jpg",
    });
    expect(calls[0]?.args).toEqual([
      bin,
      "snapshot",
      "--json",
      "--no-end",
      "--at",
      "1,2",
      "--output",
      join(work, "snaps"),
    ]);
    await expect(engine.snapshot(project, { atSec: [] })).rejects.toMatchObject({
      code: "snapshot-failed",
    });
  });
});

describe("progress, frames, stills, audit and fingerprint", () => {
  it("parses @hf-progress lines into events and ignores everything else", () => {
    expect(
      parseProgressLine('@hf-progress {"code":"capture","done":13,"total":30,"pct":45}'),
    ).toEqual({
      type: "progress",
      phase: "capture",
      done: 13,
      total: 30,
      pct: 45,
    });
    expect(parseProgressLine('  noise @hf-progress {"code":"encode","pct":75}')).toEqual({
      type: "progress",
      phase: "encode",
      pct: 75,
    });
    expect(parseProgressLine("[INFO] something")).toBeUndefined();
    expect(parseProgressLine("@hf-progress {not json")).toBeUndefined();
    expect(parseProgressLine('@hf-progress {"pct":1}')).toBeUndefined();
  });

  it("streams progress events from the engine's output while it runs", async () => {
    const events: ProgressEvent[] = [];
    const outDir = join(work, "frames");
    const engine = new HyperFramesEngine({
      binPath: bin,
      browserPath: "/x/chrome",
      env: {},
      runner: async (_c, args, options) => {
        options?.onLine?.('@hf-progress {"code":"capture","done":1,"total":2,"pct":30}', "stdout");
        options?.onLine?.("[INFO] noise", "stderr");
        await mkdir(outDir, { recursive: true });
        await writeFile(join(outDir, "frame_000001.png"), "x");
        await writeFile(join(outDir, "frame_000002.png"), "x");
        expect(args).toContain("png-sequence");
        return result({});
      },
    });
    const frames = await engine.renderFrames(project, {
      outDir,
      startSec: 0,
      endSec: 2 / 30,
      fps: 30,
      onProgress: (e) => events.push(e),
    });
    expect(events).toEqual([{ type: "progress", phase: "capture", done: 1, total: 2, pct: 30 }]);
    expect(frames).toMatchObject({
      frameCount: 2,
      firstIndex: 1,
      pattern: "frame_%06d.png",
      engineVersion: "9.9.9",
    });
  });

  it("checks the frame count against the requested range", async () => {
    const outDir = join(work, "short");
    const engine = new HyperFramesEngine({
      binPath: bin,
      browserPath: "/x/chrome",
      env: {},
      runner: async () => {
        await mkdir(outDir, { recursive: true });
        await writeFile(join(outDir, "frame_000001.png"), "x");
        return result({});
      },
    });
    await expect(
      engine.renderFrames(project, { outDir, startSec: 0, endSec: 1, fps: 30 }),
    ).rejects.toMatchObject({ code: "frame-count" });
  });

  it("renderStill asks for exactly one frame and writes the file", async () => {
    const calls: Call[] = [];
    const output = join(work, "still.png");
    const engine = new HyperFramesEngine({
      binPath: bin,
      browserPath: "/x/chrome",
      env: {},
      runner: async (command, args, options) => {
        calls.push({ command, args, options });
        const dir = args[args.indexOf("--output") + 1] as string;
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, "frame_000001.png"), "png");
        return result({});
      },
    });
    const still = await engine.renderStill(project, { atSec: 1.5, fps: 30, output });
    expect(still).toMatchObject({ output, atSec: 1.5 });
    expect(await readFile(output, "utf8")).toBe("png");
    const args = calls[0]?.args ?? [];
    expect(args[args.indexOf("--start") + 1]).toBe("1.5");
    expect(Number(args[args.indexOf("--end") + 1])).toBeCloseTo(1.5 + 1 / 30, 6);
    expect(args[args.indexOf("--workers") + 1]).toBe("1");
  });

  it("audit separates errors from warnings and ignores info", async () => {
    const engine = engineWith(() =>
      result({
        stdout: JSON.stringify({
          lint: { findings: [] },
          runtime: { findings: [] },
          layout: { issues: [{ severity: "info", code: "text_box_overflow", message: "mask" }] },
          contrast: {
            findings: [
              {
                severity: "error",
                code: "contrast_aa_failure",
                message: "2.8:1",
                selector: "div",
                time: 1,
              },
              { severity: "warning", code: "contrast_aa_failure", message: "2.9:1" },
            ],
          },
        }),
      }),
    );
    const report = await engine.audit(project, [1, 2]);
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([
      expect.objectContaining({ section: "contrast", code: "contrast_aa_failure", timeSec: 1 }),
    ]);
    expect(report.warnings).toHaveLength(1);
    await expect(
      engineWith(() => result({ stdout: "nope" })).audit(project, [1]),
    ).rejects.toMatchObject({ code: "audit-failed" });
  });

  it("fingerprint includes the engine and browser versions and is cached", async () => {
    let calls = 0;
    const engine = new HyperFramesEngine({
      binPath: bin,
      browserPath: "/x/chrome",
      env: {},
      runner: async () => {
        calls += 1;
        return result({ stdout: "Chromium 158.0.1\n" });
      },
    });
    expect(await engine.fingerprint()).toBe("hyperframes@9.9.9; Chromium 158.0.1");
    await engine.fingerprint();
    expect(calls).toBe(1);
  });
});

describe("renderTimeoutMs", () => {
  it("keeps twenty minutes for short renders", () => {
    expect(renderTimeoutMs({ fps: 30, startSec: 0, endSec: 10 })).toBe(20 * 60_000);
    expect(renderTimeoutMs({})).toBe(20 * 60_000);
  });

  it("grows with the number of frames so a long master is not cut off", () => {
    expect(renderTimeoutMs({ fps: 120, startSec: 0, endSec: 26.4 })).toBe(3168 * 1500);
  });

  it("obeys an explicit limit", () => {
    expect(renderTimeoutMs({ fps: 120, endSec: 60, timeoutMs: 5000 })).toBe(5000);
  });
});

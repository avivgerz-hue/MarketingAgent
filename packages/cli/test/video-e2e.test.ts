import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { findBrowser, probeMedia, run } from "@marketingagent/engine";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../bin/marketingagent.mjs", import.meta.url));

const haveTools =
  findBrowser() !== undefined &&
  (await run("ffmpeg", ["-version"])).code === 0 &&
  (await run("ffprobe", ["-version"])).code === 0 &&
  existsSync(fileURLToPath(new URL("../dist/index.js", import.meta.url)));

if (!haveTools && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1") {
  throw new Error("Chrome, FFmpeg and a built CLI are required for the end to end tests.");
}

interface Result {
  code: number;
  data: any;
  error: any;
  stderr: string;
}

async function cli(cwd: string, args: string[]): Promise<Result> {
  try {
    const { stdout, stderr } = await exec(process.execPath, [bin, ...args, "--json"], {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout);
    return { code: 0, data: parsed.data, error: parsed.error, stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    let parsed: { data?: unknown; error?: unknown } = {};
    try {
      parsed = JSON.parse(e.stdout ?? "{}");
    } catch {
      // not JSON
    }
    return { code: e.code ?? 1, data: parsed.data, error: parsed.error, stderr: e.stderr ?? "" };
  }
}

/** Hash of the decoded pixels of an image, independent of how the PNG was compressed. */
async function pixelHash(file: string): Promise<string> {
  const result = await run("ffmpeg", ["-v", "error", "-i", file, "-f", "md5", "-"]);
  return result.stdout.trim();
}

describe.skipIf(!haveTools)("the render pipeline with the real toolchain", () => {
  let root: string;
  let dir: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ma-video-e2e-"));
    const init = await cli(root, ["init", "Starter", "--dir", "starter"]);
    expect(init.code).toBe(0);
    dir = join(root, "starter");
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("renders a draft film at 540p and 15 fps, then reuses every clip", async () => {
    const first = await cli(dir, ["render", "--draft"]);
    expect(first.code, first.stderr).toBe(0);
    const render = first.data.renders[0];
    expect(render).toMatchObject({
      aspect: "16:9",
      mode: "draft",
      fps: 15,
      size: { width: 960, height: 540 },
      rendered: 6,
      reused: 0,
    });
    const info = await probeMedia(render.output);
    expect(info.video).toMatchObject({
      codec: "h264",
      pixelFormat: "yuv420p",
      width: 960,
      height: 540,
      frameCount: render.totalFrames,
    });
    expect(info.audio).toBeUndefined();
    expect(Math.abs(info.durationSec - render.durationSec)).toBeLessThan(0.05);
    // faststart: the index sits before the media data so it plays while downloading
    const head = (await readFile(render.output)).subarray(0, 4096).toString("latin1");
    expect(head.indexOf("moov")).toBeGreaterThan(-1);
    expect(head.indexOf("moov")).toBeLessThan(
      head.indexOf("mdat") === -1 ? Number.POSITIVE_INFINITY : head.indexOf("mdat"),
    );

    const second = await cli(dir, ["render", "--draft"]);
    expect(second.data.renders[0]).toMatchObject({ rendered: 0, reused: 6 });
    expect(second.data.renders[0].timings.totalMs).toBeLessThan(
      first.data.renders[0].timings.totalMs / 4,
    );
  }, 180_000);

  it("emits progress as JSON lines on stderr while leaving stdout one document", async () => {
    const forced = await cli(dir, ["render", "--draft", "--force", "--aspect", "1:1"]);
    expect(forced.code).toBe(0);
    const events = forced.stderr
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(events.some((e) => e.type === "stage" && e.stage === "plan")).toBe(true);
    expect(
      events.some(
        (e) => e.type === "progress" && e.phase === "capture" && typeof e.done === "number",
      ),
    ).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "stage", stage: "done" });
  }, 180_000);

  it("changing one scene re-renders only the clips that show it", async () => {
    const path = join(dir, "video.json");
    const video = JSON.parse(await readFile(path, "utf8"));
    video.scenes[2].layers[2].props.text = "Then the **whole point**.";
    await writeFile(path, JSON.stringify(video));
    const result = await cli(dir, ["render", "--draft"]);
    expect(result.code, result.stderr).toBe(0);
    const segments = result.data.renders[0].segments as { label: string; cached: boolean }[];
    expect(segments.filter((s) => !s.cached).map((s) => s.label)).toEqual([
      "transition:beat-two>beat-three",
      "body:beat-three",
    ]);
    expect(segments.filter((s) => s.cached)).toHaveLength(4);
  }, 180_000);

  it("renders every aspect at the right size", async () => {
    const all = await cli(dir, ["render", "--draft", "--aspect", "all"]);
    expect(all.code, all.stderr).toBe(0);
    const sizes = Object.fromEntries(
      all.data.renders.map((r: any) => [r.aspect, `${r.size.width}x${r.size.height}`]),
    );
    expect(sizes).toEqual({ "16:9": "960x540", "9:16": "540x960", "1:1": "540x540" });
  }, 240_000);

  it("a real browser finds nothing clipped, overlapping or unreadable in any aspect", async () => {
    const check = await cli(dir, ["check", "--browser"]);
    expect(
      check.code,
      JSON.stringify(check.data?.results?.map((r: any) => r.browser?.errors)),
    ).toBe(0);
    for (const result of check.data.results) {
      expect(result.errors, result.aspect).toBe(0);
      expect(result.browser.errors, result.aspect).toEqual([]);
    }
  }, 240_000);

  it("renders the same frame in two separate processes with identical pixels", async () => {
    const a = await cli(dir, ["still", "--at", "3.13", "--draft", "--out", join(root, "a.png")]);
    const b = await cli(dir, ["still", "--at", "3.13", "--draft", "--out", join(root, "b.png")]);
    expect(a.code, a.stderr).toBe(0);
    expect(b.code, b.stderr).toBe(0);
    expect(await pixelHash(join(root, "a.png"))).toBe(await pixelHash(join(root, "b.png")));
    const other = await cli(dir, ["still", "--at", "4.2", "--draft", "--out", join(root, "c.png")]);
    expect(await pixelHash(join(root, "c.png"))).not.toBe(await pixelHash(join(root, "a.png")));
    expect(other.data).toMatchObject({ size: { width: 960, height: 540 } });
  }, 240_000);

  it("makes a contact sheet with one tile per scene and per transition", async () => {
    const sheet = await cli(dir, ["sheet", "--out", join(root, "sheet.png")]);
    expect(sheet.code, sheet.stderr).toBe(0);
    expect(sheet.data.sheets[0].tiles).toHaveLength(6);
    expect((await stat(join(root, "sheet.png"))).size).toBeGreaterThan(10_000);
  }, 120_000);

  it("exports mp4, webm, a size limited gif, a poster and a png frame", async () => {
    for (const format of ["mp4", "webm", "gif", "poster"]) {
      const out = await cli(dir, ["export", "--format", format, "--draft", "--aspect", "16:9"]);
      expect(out.code, `${format}: ${out.stderr}`).toBe(0);
      expect(out.data.exports[0].bytes).toBeGreaterThan(1000);
    }
    const png = await cli(dir, ["export", "--format", "png", "--at", "2", "--draft"]);
    expect(png.code).toBe(0);
    const tooBig = await cli(dir, ["export", "--format", "gif", "--draft", "--max-mb", "0.01"]);
    expect(tooBig.code).toBe(1);
    expect(tooBig.error.code).toBe("gif-too-large");
    expect(tooBig.error.message).toContain("limit");
    const gif = join(dir, "exports", "starter-16x9.gif");
    expect(existsSync(gif)).toBe(true);
    const info = await probeMedia(gif);
    expect(info.video?.width).toBeLessThanOrEqual(640);
    expect((await stat(gif)).size).toBeLessThanOrEqual(8 * 1024 * 1024);
  }, 240_000);

  describe("sound and captions", () => {
    const cues = (second: string) => ({
      version: 1,
      aspect: "16:9",
      maxCharsPerLine: 42,
      maxLines: 2,
      cues: [
        {
          id: "c1",
          start: 1.0,
          end: 2.4,
          text: "Plan the week",
          lines: [
            [
              { text: "Plan", start: 1.0, end: 1.3 },
              { text: "the", start: 1.4, end: 1.55 },
              { text: "week", start: 1.6, end: 2.0 },
            ],
          ],
        },
        {
          id: "c2",
          start: 9.0,
          end: 10.6,
          text: second,
          lines: [
            second
              .split(" ")
              .map((text, i) => ({ text, start: 9.0 + i * 0.4, end: 9.3 + i * 0.4 })),
          ],
        },
      ],
    });

    it("burns captions in, only re-renders the clips they touch, and puts the mix under the picture", async () => {
      const before = await cli(dir, ["render", "--draft", "--force"]);
      expect(before.code, before.stderr).toBe(0);
      const total = before.data.renders[0].segments.length as number;
      await cli(dir, ["still", "--draft", "--at", "1.8", "--out", join(root, "plain.png")]);

      await mkdir(join(dir, "audio"), { recursive: true });
      await writeFile(join(dir, "audio", "captions.json"), JSON.stringify(cues("Then it ships")));
      const tone = await run("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=330:duration=14",
        "-ar",
        "48000",
        "-ac",
        "2",
        join(dir, "audio", "mix.wav"),
      ]);
      expect(tone.code).toBe(0);

      const captioned = await cli(dir, ["render", "--draft"]);
      expect(captioned.code, captioned.stderr).toBe(0);
      const render = captioned.data.renders[0];
      expect(render.rendered).toBeGreaterThan(0);
      expect(render.rendered).toBeLessThan(total);
      expect(render.reused).toBeGreaterThan(0);
      const info = await probeMedia(render.output);
      expect(info.audio).toMatchObject({ codec: "aac", sampleRate: 48000, channels: 2 });
      expect(Math.abs(info.durationSec - render.durationSec)).toBeLessThan(0.1);

      await cli(dir, ["still", "--draft", "--at", "1.8", "--out", join(root, "captioned.png")]);
      expect(await pixelHash(join(root, "captioned.png"))).not.toBe(
        await pixelHash(join(root, "plain.png")),
      );

      // editing one caption re-renders only the clips around it
      await writeFile(
        join(dir, "audio", "captions.json"),
        JSON.stringify(cues("Then it ships fast")),
      );
      const edited = await cli(dir, ["render", "--draft"]);
      const touched = (edited.data.renders[0].segments as { cached: boolean }[]).filter(
        (x) => !x.cached,
      );
      expect(touched.length).toBeGreaterThan(0);
      expect(touched.length).toBeLessThan(total - 1);

      const silent = await cli(dir, [
        "render",
        "--draft",
        "--no-audio",
        "--output",
        join(root, "silent.mp4"),
      ]);
      expect(silent.code, silent.stderr).toBe(0);
      expect((await probeMedia(join(root, "silent.mp4"))).audio).toBeUndefined();
      expect((await cli(dir, ["export", "--format", "webm", "--draft"])).code).toBe(0);
      expect((await probeMedia(join(dir, "exports", "starter-16x9.webm"))).audio?.codec).toBe(
        "opus",
      );
    }, 400_000);
  });
});

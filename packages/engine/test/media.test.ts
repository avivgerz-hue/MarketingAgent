import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  contactSheet,
  extractFrames,
  frameStats,
  probeMedia,
  type RunResult,
  run,
  videoFrameDigest,
} from "../src/index.js";

const ok = (stdout: string): RunResult => ({
  command: "",
  args: [],
  code: 0,
  signal: null,
  stdout,
  stderr: "",
  durationMs: 1,
  timedOut: false,
});

describe("media parsing with a fake ffprobe", () => {
  it("reads video and audio streams", async () => {
    const info = await probeMedia("/x.mp4", async () =>
      ok(
        JSON.stringify({
          streams: [
            {
              codec_type: "video",
              codec_name: "h264",
              width: 1280,
              height: 720,
              avg_frame_rate: "30000/1001",
              pix_fmt: "yuv420p",
              nb_frames: "300",
            },
            { codec_type: "audio", codec_name: "aac", sample_rate: "48000", channels: 2 },
          ],
          format: { duration: "10.01", size: "123456" },
        }),
      ),
    );
    expect(info.durationSec).toBeCloseTo(10.01);
    expect(info.video).toMatchObject({ width: 1280, height: 720, frameCount: 300 });
    expect(info.video?.fps).toBeCloseTo(29.97, 2);
    expect(info.audio).toEqual({ codec: "aac", sampleRate: 48000, channels: 2 });
  });

  it("raises MediaError for ffprobe failures and bad JSON", async () => {
    await expect(
      probeMedia("/x", async () => ({ ...ok(""), code: 1, stderr: "nope" })),
    ).rejects.toThrow(/ffprobe failed/);
    await expect(probeMedia("/x", async () => ok("not json"))).rejects.toThrow(/invalid JSON/);
    await expect(
      probeMedia("/x", async () => ({ ...ok(""), code: null, spawnError: "ENOENT" })),
    ).rejects.toThrow(/could not start/);
  });

  it("parses frame statistics", async () => {
    const stats = await frameStats("/x.mp4", 2, async () =>
      ok("lavfi.signalstats.YMIN=16\nlavfi.signalstats.YAVG=40.5\nlavfi.signalstats.YMAX=235\n"),
    );
    expect(stats).toEqual({ timeSec: 2, yMin: 16, yAvg: 40.5, yMax: 235 });
    await expect(frameStats("/x.mp4", 2, async () => ok("nothing"))).rejects.toThrow(
      /did not report/,
    );
  });
});

// These need real FFmpeg. In CI, MARKETINGAGENT_REQUIRE_TOOLS=1 turns a missing tool into a failure.
const haveFfmpeg = (await run("ffmpeg", ["-version"])).code === 0;
if (!haveFfmpeg && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1") {
  throw new Error("FFmpeg is required for these tests but was not found.");
}

describe.skipIf(!haveFfmpeg)("media tools with real FFmpeg", () => {
  let dir: string;
  let video: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ma-media-"));
    video = join(dir, "test.mp4");
    // 2 seconds: black for the first second, then white.
    const made = await run("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=320x180:r=10:d=1",
      "-f",
      "lavfi",
      "-i",
      "color=c=white:s=320x180:r=10:d=1",
      "-filter_complex",
      "[0][1]concat=n=2:v=1:a=0",
      "-pix_fmt",
      "yuv420p",
      video,
    ]);
    expect(made.code).toBe(0);
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("probes a real file", async () => {
    const info = await probeMedia(video);
    expect(info.durationSec).toBeCloseTo(2, 1);
    expect(info.video).toMatchObject({ codec: "h264", width: 320, height: 180 });
    expect(info.video?.fps).toBeCloseTo(10, 1);
  });

  it("measures brightness: dark first, bright later", async () => {
    const dark = await frameStats(video, 0.3);
    const bright = await frameStats(video, 1.5);
    expect(dark.yMax).toBeLessThan(40);
    expect(bright.yMax).toBeGreaterThan(200);
  });

  it("extracts PNG frames and a contact sheet", async () => {
    const frames = await extractFrames(video, [0.2, 1.5], join(dir, "frames"), { width: 160 });
    expect(frames).toHaveLength(2);
    for (const frame of frames) expect((await stat(frame.path)).size).toBeGreaterThan(100);
    const sheet = join(dir, "sheet.png");
    await contactSheet(video, [0.2, 0.6, 1.2, 1.6], sheet, join(dir, "tiles"), {
      columns: 2,
      tileWidth: 160,
    });
    expect((await stat(sheet)).size).toBeGreaterThan(100);
  });

  it("clamps a time at the very end to the last frame and refuses to drop a frame silently", async () => {
    const frames = await extractFrames(video, [0.2, 1.999, 2.0, 30], join(dir, "end"), {
      width: 160,
    });
    expect(frames).toHaveLength(4);
    for (const frame of frames) expect((await stat(frame.path)).size).toBeGreaterThan(100);
    const missing = join(dir, "nope.mp4");
    await expect(extractFrames(missing, [0.5], join(dir, "none"))).rejects.toThrow();
  });

  it("a second contact sheet in the same folder does not pick up the first one's tiles", async () => {
    const work = join(dir, "reuse");
    await contactSheet(video, [0.1, 0.3, 0.6, 0.9, 1.2, 1.5], join(dir, "first.png"), work, {
      columns: 3,
      tileWidth: 160,
    });
    await contactSheet(video, [0.1, 1.5], join(dir, "second.png"), work, {
      columns: 2,
      tileWidth: 160,
    });
    const { readdir } = await import("node:fs/promises");
    expect((await readdir(work)).sort()).toEqual(["frame-001.png", "frame-002.png"]);
    const info = await probeMedia(join(dir, "second.png"));
    expect(info.video?.width).toBeLessThan(400);
  });

  it("hashes decoded frames: identical files match, different files do not", async () => {
    const a = await videoFrameDigest(video);
    const b = await videoFrameDigest(video);
    expect(a).toEqual(b);
    expect(a.frames).toBe(20);
    const other = join(dir, "other.mp4");
    await run("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=red:s=320x180:r=10:d=2",
      "-pix_fmt",
      "yuv420p",
      other,
    ]);
    expect((await videoFrameDigest(other)).digest).not.toBe(a.digest);
  });
});

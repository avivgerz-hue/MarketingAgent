import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { run } from "@marketingagent/engine";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../bin/marketingagent.mjs", import.meta.url));

const haveTools =
  (await run("ffmpeg", ["-version"])).code === 0 &&
  (await run("ffprobe", ["-version"])).code === 0 &&
  existsSync(fileURLToPath(new URL("../dist/index.js", import.meta.url)));

if (!haveTools && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1") {
  throw new Error("FFmpeg and a built CLI are required for the clip test.");
}

describe.skipIf(!haveTools)("clip on a recording that waits and then does something", () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ma-clip-e2e-"));
    // Six seconds of a still screen; a small box appears near the bottom right from second 4.
    const made = await run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=white:s=640x360:r=30:d=6",
      "-vf",
      "drawbox=x=480:y=260:w=80:h=50:color=black:t=fill:enable='gte(t,4)'",
      "-pix_fmt",
      "yuv420p",
      join(root, "screen.mp4"),
    ]);
    expect(made.code, made.stderr).toBe(0);
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const clip = async (out: string, extra: string[]) => {
    const { stdout } = await exec(
      process.execPath,
      [bin, "clip", "screen.mp4", "--out", out, ...extra, "--json"],
      { cwd: root },
    );
    return JSON.parse(stdout).data;
  };

  it("keeps every frame by default and never widens the video", async () => {
    const data = await clip("plain", []);
    expect(data.count).toBe(180);
    expect(data.layer.props).toEqual({ dir: "plain", count: 180, fps: 30, aspect: 1.7778 });
  });

  it("cuts the waiting, renumbers the frames and sends the camera to the change", async () => {
    const data = await clip("cut", ["--trim-idle", "--auto-zoom"]);
    expect(data.count).toBeLessThan(40);
    expect(data.trimmedSeconds).toBeGreaterThan(4);
    const files = (await readdir(join(root, "cut"))).sort();
    expect(files).toHaveLength(data.count);
    expect(files.at(-1)).toBe(`${String(data.count).padStart(4, "0")}.jpg`);
    const [zoom] = data.layer.props.zooms;
    expect(zoom.x + zoom.w / 2).toBeGreaterThan(0.6);
    expect(zoom.y + zoom.h / 2).toBeGreaterThan(0.6);
  });
});

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { encodeClip } from "../src/index.js";

const haveFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
if (!haveFfmpeg && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1")
  throw new Error("FFmpeg is required for the motion blur format tests.");

const dir = mkdtempSync(join(tmpdir(), "ma-blur-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Writes numbered captures from `first`, in the pixel format given. */
function captures(into: string, first: number, count: number, format: "rgb24" | "rgba"): void {
  execFileSync("ffmpeg", [
    ...["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=64x64:rate=90"],
    ...["-frames:v", String(count), "-pix_fmt", format, "-start_number", String(first)],
    join(into, "frame_%06d.png"),
  ]);
}

describe.skipIf(!haveFfmpeg)("motion blur over captures with and without alpha", () => {
  it("keeps every frame when the pixel format changes part way", async () => {
    const frames = join(dir, "frames");
    mkdirSync(frames);
    captures(frames, 1, 3, "rgb24");
    captures(frames, 4, 40, "rgba");
    captures(frames, 44, 2, "rgb24");
    const clip = join(dir, "clip.mp4");
    await encodeClip(frames, 1, 15, 30, clip, undefined, { subframes: 3, window: 3 });
    const count = execFileSync("ffprobe", [
      ...["-v", "error", "-count_frames", "-select_streams", "v"],
      ...["-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", clip],
    ]);
    expect(count.toString().trim()).toBe("15");
  });
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("../bin/marketingagent.mjs", import.meta.url));

const haveFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
if (!haveFfmpeg && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1")
  throw new Error("FFmpeg is required for the tighten tests.");

const dir = mkdtempSync(join(tmpdir(), "ma-tighten-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args: string[]) =>
  JSON.parse(execFileSync(process.execPath, [BIN, ...args, "--json"], { cwd: dir }).toString()) as {
    ok: boolean;
    data: { seconds: number; keptSeconds: number; cuts: number; outSeconds: number };
  };

/** Nine seconds: tone, then three quiet seconds, then tone again. */
function recording(name: string): void {
  execFileSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=640x360:rate=30:duration=9",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=9",
    "-af",
    "volume=enable='between(t,3,6)':volume=0",
    "-shortest",
    "-pix_fmt",
    "yuv420p",
    join(dir, name),
  ]);
}

describe.skipIf(!haveFfmpeg)("tighten, on a real file", () => {
  it("cuts the quiet middle and writes a shorter video", () => {
    recording("talk.mp4");
    const plan = run("tighten", "talk.mp4", "--dry-run");
    expect(plan.data.cuts).toBe(1);
    expect(plan.data.keptSeconds).toBeGreaterThan(5.9);
    expect(plan.data.keptSeconds).toBeLessThan(6.6);
    const made = run("tighten", "talk.mp4", "--out", "out/tight.mp4", "--vertical");
    expect(made.ok).toBe(true);
    expect(Math.abs(made.data.outSeconds - plan.data.keptSeconds)).toBeLessThan(0.15);
  }, 120_000);

  it("refuses to write over the recording", () => {
    recording("same.mp4");
    expect(() => run("tighten", "same.mp4", "--out", "same.mp4")).toThrow();
  }, 60_000);
});

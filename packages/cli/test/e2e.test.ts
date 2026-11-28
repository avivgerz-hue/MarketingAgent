import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { findBrowser, PRODUCT, probeMedia, run, videoFrameDigest } from "@marketingagent/engine";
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

async function cli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await exec(process.execPath, [bin, ...args], {
      maxBuffer: 32 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    return { code: e.code ?? 1, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
  }
}

describe("process level", () => {
  it("prints the version through the real bin", async () => {
    const result = await cli(["--version"]);
    expect(result).toMatchObject({ code: 0 });
    expect(result.stdout.trim()).toBe(PRODUCT.version);
  });

  it("exits 2 for bad usage through the real bin", async () => {
    expect((await cli(["bogus"])).code).toBe(2);
  });
});

describe.skipIf(!haveTools)("real toolchain", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ma-e2e-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("doctor --smoke-test renders a real 5 second video and verifies it", async () => {
    const out = join(dir, "smoke.mp4");
    const result = await cli(["doctor", "--smoke-test", "--json", "--out", out]);
    expect(result.code, result.stdout + result.stderr).toBe(0);
    const parsed = JSON.parse(result.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.data.smokeTest.checks.every((c: { ok: boolean }) => c.ok)).toBe(true);
    expect((await stat(out)).size).toBeGreaterThan(10_000);
    const info = await probeMedia(out);
    expect(info.durationSec).toBeCloseTo(5, 1);
    expect(info.video).toMatchObject({ width: 1280, height: 720, frameCount: 150 });
  }, 120_000);

  it("is deterministic: rendering twice gives identical frames", async () => {
    const a = join(dir, "a.mp4");
    const b = join(dir, "b.mp4");
    expect((await cli(["doctor", "--smoke-test", "--out", a])).code).toBe(0);
    expect((await cli(["doctor", "--smoke-test", "--out", b])).code).toBe(0);
    const first = await videoFrameDigest(a);
    const second = await videoFrameDigest(b);
    expect(first.frames).toBe(150);
    expect(second).toEqual(first);
  }, 180_000);

  it("frames extracts PNGs and a contact sheet from the render", async () => {
    const out = join(dir, "smoke.mp4");
    const sheet = join(dir, "sheet.png");
    const result = await cli([
      "frames",
      out,
      "--at",
      "0.1,1,4.5",
      "--out",
      join(dir, "frames"),
      "--sheet",
      sheet,
      "--json",
    ]);
    expect(result.code, result.stdout + result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).data.frames).toHaveLength(3);
    expect((await stat(sheet)).size).toBeGreaterThan(1000);
  }, 60_000);
});

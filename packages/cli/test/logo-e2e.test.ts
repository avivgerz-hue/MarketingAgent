import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { findBrowser, run } from "@marketingagent/engine";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../bin/marketingagent.mjs", import.meta.url));

const haveTools =
  findBrowser() !== undefined &&
  (await run("ffmpeg", ["-version"])).code === 0 &&
  (await run("ffprobe", ["-version"])).code === 0 &&
  existsSync(fileURLToPath(new URL("../dist/index.js", import.meta.url)));

interface Result {
  code: number;
  data: any;
  stderr: string;
}

async function cli(cwd: string, args: string[]): Promise<Result> {
  try {
    const { stdout, stderr } = await exec(process.execPath, [bin, ...args, "--json"], {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, data: JSON.parse(stdout).data, stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    return { code: e.code ?? 1, data: undefined, stderr: e.stderr ?? e.stdout ?? "" };
  }
}

async function pixelHash(file: string): Promise<string> {
  return (await run("ffmpeg", ["-v", "error", "-i", file, "-f", "md5", "-"])).stdout.trim();
}

const logos = fileURLToPath(new URL("../../../examples/logos/", import.meta.url));

describe.skipIf(!haveTools)("logo animation with the real toolchain", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ma-logo-e2e-"));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("renders every reveal: the mark is hidden before the hit and on screen after it", async () => {
    for (const [file, style] of [
      ["orbit", "stroke"],
      ["bloom", "assemble"],
      ["kite", "morph"],
      ["gear", "sweep"],
      ["ripple", "mask"],
    ] as const) {
      const dir = join(root, file);
      await mkdir(dir, { recursive: true });
      const made = await cli(dir, ["logo", join(logos, `${file}.svg`), "--outro", "0"]);
      expect(made.code, made.stderr).toBe(0);
      expect(made.data.style).toBe(style);
      const early = join(root, `${file}-early.png`);
      const late = join(root, `${file}-late.png`);
      const a = await cli(dir, ["still", "--draft", "--at", "0.2", "--out", early]);
      const b = await cli(dir, ["still", "--draft", "--at", "3.6", "--out", late]);
      expect(a.code, a.stderr).toBe(0);
      expect(b.code, b.stderr).toBe(0);
      expect(await pixelHash(early), file).not.toBe(await pixelHash(late));
    }
  }, 240_000);

  it("is deterministic: the same frame twice is the same pixels", async () => {
    const dir = join(root, "kite");
    const a = join(root, "k1.png");
    const b = join(root, "k2.png");
    await cli(dir, ["still", "--draft", "--at", "1.9", "--out", a]);
    await cli(dir, ["still", "--draft", "--at", "1.9", "--out", b]);
    expect(await pixelHash(a)).toBe(await pixelHash(b));
  }, 120_000);

  it("takes a bitmap logo through the sweep or mask reveal", async () => {
    const dir = join(root, "raster");
    await mkdir(dir, { recursive: true });
    const sample = join(root, "mark.png");
    const gen = await run("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=0xdc3c5a:s=120x120",
      "-frames:v",
      "1",
      "-y",
      sample,
    ]);
    expect(gen.code).toBe(0);
    const made = await cli(dir, ["logo", sample, "--outro", "0"]);
    expect(made.code, made.stderr).toBe(0);
    expect(["mask", "sweep"]).toContain(made.data.style);
    const still = await cli(dir, ["still", "--draft", "--at", "3.6", "--out", join(root, "r.png")]);
    expect(still.code, still.stderr).toBe(0);
  }, 120_000);
});

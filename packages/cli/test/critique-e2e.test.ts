import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  existsSync(fileURLToPath(new URL("../dist/index.js", import.meta.url)));

if (!haveTools && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1") {
  throw new Error("Chrome, FFmpeg and a built CLI are required for the end to end tests.");
}

async function cli(cwd: string, args: string[]) {
  try {
    const { stdout } = await exec(process.execPath, [bin, ...args, "--json"], {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, ...JSON.parse(stdout) };
  } catch (error) {
    const e = error as { code?: number; stdout?: string };
    return { code: e.code ?? 1, ...JSON.parse(e.stdout || "{}") };
  }
}

describe.skipIf(!haveTools)("critique, end to end", () => {
  let root: string;
  let dir: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ma-critique-"));
    dir = join(root, "film");
    expect((await cli(root, ["init", "Critique Film", "--dir", dir])).ok).toBe(true);
  }, 60_000);
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes every picture and critique.json, then verifies a filled rubric", async () => {
    const result = await cli(dir, ["critique", "--animatic"]);
    expect(result.ok, JSON.stringify(result.error)).toBe(true);
    const c = result.data.critiques[0];
    expect(c.pass).toBe(true);
    for (const file of [
      "sheet.png",
      "timeline.png",
      "attention.png",
      "motion.json",
      "critique.json",
    ]) {
      expect(existsSync(join(dir, "critique", file)), file).toBe(true);
    }
    expect(Object.keys(c.images.strips).length).toBe(4);
    expect(Object.keys(c.images.graphs).length).toBe(4);
    expect(c.rubric.dimensions.length).toBe(10);
    expect(c.maScore).toBeGreaterThan(50);

    // an empty rubric is refused, a filled one is accepted
    const empty = await cli(dir, ["critique", "--verify"]);
    expect(empty.ok).toBe(false);
    const file = join(dir, "critique", "critique.json");
    const data = JSON.parse(await readFile(file, "utf8"));
    const images: string[] = [
      data.images.sheet,
      data.images.timeline,
      data.images.attention,
      ...Object.values<string>(data.images.strips),
      ...Object.values<string>(data.images.graphs),
    ];
    data.rubric.viewed = images;
    for (const id of Object.keys(data.rubric.scores)) {
      data.rubric.scores[id] = { score: 9, frames: [], notes: "" };
    }
    data.rubric.scores.motion = {
      score: 8,
      frames: [30],
      notes: "the headline settles late at f30",
    };
    await writeFile(file, JSON.stringify(data));
    const verified = await cli(dir, ["critique", "--verify"]);
    expect(verified.ok, JSON.stringify(verified.data)).toBe(true);
    expect(verified.data.average).toBeCloseTo(8.9, 5);
  }, 240_000);

  it("a second critique keeps the first one's score and rubric under previous", async () => {
    const again = await cli(dir, ["critique", "--animatic", "--no-images"]);
    expect(again.data.critiques[0].previous.maScore).toBeGreaterThan(0);
    expect(again.data.critiques[0].previous.rubricAverage).toBeCloseTo(8.9, 5);
  }, 240_000);

  it("--scene draws one scene and says which scenes exist when the name is wrong", async () => {
    const bad = await cli(dir, ["critique", "--scene", "nope", "--no-render"]);
    expect(bad.ok).toBe(false);
    expect(JSON.stringify(bad.error)).toContain("beat-one");
    const one = await cli(dir, ["critique", "--scene", "beat-two", "--no-render"]);
    expect(Object.keys(one.data.critiques[0].images.graphs)).toEqual(["beat-two"]);
  }, 120_000);
});

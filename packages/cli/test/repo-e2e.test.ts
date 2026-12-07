import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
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

const demoApp = fileURLToPath(new URL("../../../examples/demo-app", import.meta.url));

describe.skipIf(!haveTools)("repo to film with the real toolchain", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ma-repo-e2e-"));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("opens the repository's own page in a browser, plans a film around it and renders it", async () => {
    const dir = join(root, "film");
    const made = await cli(root, ["repo", demoApp, "--dir", dir]);
    expect(made.code, made.stderr).toBe(0);
    expect(made.data.capture.shots).toBeGreaterThanOrEqual(2);
    expect(made.data.scenes.film).toContain("ui");
    expect(
      existsSync(join(dir, "assets", "capture", made.data.capture.name, "manifest.json")),
    ).toBe(true);
    for (const project of [dir, join(dir, "short")]) {
      const check = await cli(project, ["check"]);
      expect(check.code, check.stderr).toBe(0);
    }
    const still = join(root, "ui.png");
    const at = await cli(dir, [
      "still",
      "--draft",
      "--aspect",
      "16:9",
      "--at",
      "8",
      "--out",
      still,
    ]);
    expect(at.code, at.stderr).toBe(0);
    expect((await stat(still)).size).toBeGreaterThan(5000);
  }, 240_000);

  it("is repeatable: the same repository gives the same film", async () => {
    const a = await cli(root, ["repo", demoApp, "--dir", join(root, "a"), "--no-capture"]);
    const b = await cli(root, ["repo", demoApp, "--dir", join(root, "b"), "--no-capture"]);
    expect(a.code, a.stderr).toBe(0);
    expect(b.code, b.stderr).toBe(0);
    expect(await readFile(join(root, "a", "video.json"), "utf8")).toBe(
      await readFile(join(root, "b", "video.json"), "utf8"),
    );
  }, 60_000);
});

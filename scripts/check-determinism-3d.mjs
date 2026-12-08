#!/usr/bin/env node
// Proves rule 2 for 3D scenes: a short film with extruded text, a sphere, dust, shadows, a mirror
// floor, a seeded handheld camera and a dolly plus an orbit is rendered twice in two separate
// processes with separate caches, and every decoded frame is compared by hash.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "packages/cli/bin/marketingagent.mjs");
const work = mkdtempSync(join(tmpdir(), "ma-determinism-3d-"));

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw new Error(`marketingagent ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

function frameHashes(file) {
  const out = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "framemd5", "-"], {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(",").pop().trim());
}

try {
  const runs = [1, 2].map((n) => {
    const dir = join(work, `run-${n}`);
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(root, "scripts/fixtures/determinism-3d.video.json"), join(dir, "video.json"));
    run(["render", "--draft"], dir);
    return frameHashes(join(dir, "renders/16x9/determinism-3d-draft.mp4"));
  });
  const [a, b] = runs;
  if (a.length === 0 || a.length !== b.length) {
    console.error(`3D determinism check failed: ${a.length} frames against ${b.length}.`);
    process.exit(1);
  }
  const differing = a.map((h, i) => (h === b[i] ? -1 : i)).filter((i) => i >= 0);
  if (differing.length > 0) {
    console.error(
      `3D determinism check failed: ${differing.length} of ${a.length} frames differ between two processes (first: frame ${differing[0]}).`,
    );
    process.exit(1);
  }
  console.log(`ok  ${a.length} frames of a 3D scene are identical in two processes`);
  console.log("3D determinism check passed.");
} finally {
  rmSync(work, { recursive: true, force: true });
}

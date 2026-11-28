#!/usr/bin/env node
// Proves rule 2 on this machine: the same frame, rendered twice in two separate processes,
// has identical pixels. It makes a project, renders one frame at two moments in two fresh
// `still` processes each, and compares hashes of the decoded pixels (not the PNG bytes).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "packages/cli/bin/marketingagent.mjs");
const work = mkdtempSync(join(tmpdir(), "ma-determinism-"));
const problems = [];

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

function pixelHash(file) {
  return execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "md5", "-"], {
    encoding: "utf8",
  }).trim();
}

try {
  run(["init", "Determinism", "--dir", "project"], work);
  const project = join(work, "project");
  // One moment mid transition (two scenes live) and one at rest.
  for (const at of ["3.13", "4.2"]) {
    const hashes = [1, 2].map((n) => {
      const out = join(work, `still-${at}-${n}.png`);
      run(["still", "--at", at, "--draft", "--out", out], project);
      return pixelHash(out);
    });
    if (hashes[0] !== hashes[1])
      problems.push(
        `The frame at ${at} s differs between two processes (${hashes[0]} and ${hashes[1]}).`,
      );
    else console.log(`ok  frame at ${at} s: ${hashes[0]} in both processes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.error(`Determinism check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("Determinism check passed.");

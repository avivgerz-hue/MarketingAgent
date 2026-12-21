#!/usr/bin/env node
// Repository hygiene that biome cannot check:
//  - no video files tracked in git (rule 8)
//  - no em dashes in written text (rule 9)
//  - no placeholder markers in shipped code (definition of done, step 1)
//  - no AI attribution lines in commit messages (rule 8)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const problems = [];

const tracked = git("ls-files", "-z").split("\0").filter(Boolean);

const VIDEO = /\.(mp4|mov|webm|mkv|avi|m4v|gif|hls)$/i;
for (const file of tracked) {
  if (VIDEO.test(file)) problems.push(`${file} is a video file. Never commit video files.`);
}

// Built from a code point so this file does not contain the character it forbids.
const EM_DASH = String.fromCodePoint(0x2014);
const TEXT = /\.(md|ts|mjs|js|json|html|yml|yaml|toml|py|txt)$/i;
// The library is other people's text, copied unchanged under their licenses.
const SKIP_DASH = [
  /^pnpm-lock\.yaml$/,
  /^styles\/fonts\/.*OFL\.txt$/,
  /^skills\/marketingagent\/library\//,
];
const MARKERS = new RegExp(["TO" + "DO", "FIX" + "ME", "X" + "XX", "HA" + "CK:"].join("|"));
const CODE = /^(packages\/[^/]+\/(src|bin|scripts)\/|scripts\/[^/]+\.mjs$|scripts\/lib\/)/;

for (const file of tracked) {
  if (!TEXT.test(file)) continue;
  const text = readFileSync(resolve(root, file), "utf8");
  if (!SKIP_DASH.some((pattern) => pattern.test(file)) && text.includes(EM_DASH)) {
    const line = text.slice(0, text.indexOf(EM_DASH)).split("\n").length;
    problems.push(`${file}:${line} contains an em dash. Rewrite the sentence.`);
  }
  if (CODE.test(file) && file !== "scripts/check-repo.mjs" && MARKERS.test(text)) {
    problems.push(`${file} contains a placeholder marker. Finish the work or remove the note.`);
  }
}

const ATTRIBUTION = /co-authored-by|claude-session|claude\.ai\/code|generated with \[?claude/i;
try {
  const log = git("log", "--format=%H%n%B%n==END==");
  for (const entry of log.split("==END==")) {
    const [hash, ...body] = entry.trim().split("\n");
    if (hash && ATTRIBUTION.test(body.join("\n"))) {
      problems.push(
        `Commit ${hash.slice(0, 8)} has an AI attribution line. Commit messages must not carry them.`,
      );
    }
  }
} catch {
  // A repository with no commits yet has nothing to check.
}

if (problems.length > 0) {
  console.error(`Repository check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Repository check passed: ${tracked.length} tracked files.`);

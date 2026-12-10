#!/usr/bin/env node
/**
 * Prints the release notes for a tag from CHANGELOG.md.
 *
 *   node scripts/release-notes.mjs v1.0.0      the "## [1.0.0]" section
 *   node scripts/release-notes.mjs v1.0.0-rc1  a pre-release tag: the "## [1.0.0-rc1]" section, else "## [Unreleased]"
 *
 * Exit code 1 when the tag has no section and is not a pre-release.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function sectionFor(changelog, tag) {
  const version = tag.replace(/^v/, "");
  const lines = changelog.split("\n");
  const find = (name) =>
    lines.findIndex((l) => l.trim().toLowerCase().startsWith(`## [${name.toLowerCase()}]`));
  let start = find(version);
  if (start === -1 && version.includes("-")) start = find("Unreleased");
  if (start === -1) return undefined;
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## ["));
  if (end === -1) end = lines.length;
  return lines
    .slice(start + 1, end)
    .join("\n")
    .trim();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tag = process.argv[2];
  if (!tag) {
    console.error("Usage: node scripts/release-notes.mjs <tag>");
    process.exit(2);
  }
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const notes = sectionFor(changelog, tag);
  if (!notes) {
    console.error(`CHANGELOG.md has no section for ${tag}. Add "## [${tag.replace(/^v/, "")}]".`);
    process.exit(1);
  }
  console.log(notes);
}

#!/usr/bin/env node
/**
 * Writes the rubric section of docs/QUALITY_BAR.md from the data in packages/critique/src/rubric.ts,
 * so the document the agent reads and the data `critique.json` carries cannot disagree.
 *
 *   node scripts/sync-rubric.mjs          rewrite the section
 *   node scripts/sync-rubric.mjs --check  exit 1 when it is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RUBRIC } from "@marketingagent/critique";

const file = fileURLToPath(new URL("../docs/QUALITY_BAR.md", import.meta.url));
const START = "<!-- rubric:start -->";
const END = "<!-- rubric:end -->";

export function rubricMarkdown() {
  const lines = [
    "| Dimension | Ask | Open | 4 | 7 | 10 |",
    "| --- | --- | --- | --- | --- | --- |",
    ...RUBRIC.map(
      (d) =>
        `| **${d.name}** | ${d.question} | ${d.evidence.map((e) => `\`${e}\``).join(", ")} | ${d.anchors[4]} | ${d.anchors[7]} | ${d.anchors[10]} |`,
    ),
  ];
  return `${START}\n${lines.join("\n")}\n${END}`;
}

const text = readFileSync(file, "utf8");
const a = text.indexOf(START);
const b = text.indexOf(END);
if (a < 0 || b < 0) {
  console.error("docs/QUALITY_BAR.md has no rubric markers.");
  process.exit(1);
}
const next = text.slice(0, a) + rubricMarkdown() + text.slice(b + END.length);
if (process.argv.includes("--check")) {
  if (next !== text) {
    console.error(
      "The rubric in docs/QUALITY_BAR.md is out of date. Run: node scripts/sync-rubric.mjs",
    );
    process.exit(1);
  }
} else {
  writeFileSync(file, next);
  console.log("rubric section written");
}

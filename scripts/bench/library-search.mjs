#!/usr/bin/env node
/**
 * Can the skill find the right know-how for a plain request? Runs every task in library-tasks.json
 * through a checkout's own `library search` and counts how often a right answer comes first, or in
 * the first five. Point --root at another checkout to grade an older version.
 *
 *   node scripts/bench/library-search.mjs [--root <checkout>] [--json]
 *
 * A match is a pattern over the name and description, so it is a floor and a ceiling at once: it
 * cannot tell a good skill from a weak one that uses the same words.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(args.includes("--root") ? args[args.indexOf("--root") + 1] : `${here}../..`);
const { tasks } = JSON.parse(readFileSync(join(here, "library-tasks.json"), "utf8"));

const bin = readdirSync(join(root, "packages", "cli", "bin")).find((f) => f.endsWith(".mjs"));
const index = join(root, "skills");
const skill = readdirSync(index).find((d) => existsSync(join(index, d, "library", "index.json")));
const all = JSON.parse(readFileSync(join(index, skill, "library", "index.json"), "utf8")).skills;
const described = new Map(all.map((s) => [`${s.source}/${s.slug}`, `${s.name} ${s.description}`]));

const results = tasks.map((task) => {
  const out = execFileSync(
    process.execPath,
    [
      join(root, "packages", "cli", "bin", bin),
      "library",
      "search",
      task.ask,
      "--limit",
      "5",
      "--json",
    ],
    { cwd: root, encoding: "utf8" },
  );
  const hits = JSON.parse(out).data.hits.map((h) => h.id);
  const want = new RegExp(task.want, "i");
  const rank = hits.findIndex((id) => want.test(described.get(id) ?? "")) + 1;
  return { area: task.area, ask: task.ask, rank, hits };
});

const score = (rows) => ({
  tasks: rows.length,
  first: rows.filter((r) => r.rank === 1).length,
  inFive: rows.filter((r) => r.rank > 0).length,
  meanReciprocalRank: Number(
    (rows.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0) / rows.length).toFixed(3),
  ),
});
const areas = [...new Set(tasks.map((t) => t.area))];
const summary = {
  skills: all.length,
  overall: score(results),
  areas: Object.fromEntries(areas.map((a) => [a, score(results.filter((r) => r.area === a))])),
};

if (args.includes("--json")) console.log(JSON.stringify({ ...summary, results }, null, 1));
else {
  console.log(`${summary.skills} skills in the library`);
  for (const [name, s] of [["all", summary.overall], ...Object.entries(summary.areas)])
    console.log(`${name.padEnd(10)} first ${s.first}/${s.tasks}   in five ${s.inFive}/${s.tasks}`);
}

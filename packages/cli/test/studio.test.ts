import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "../src/cli.js";

const read = (path: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../skills/marketingagent/${path}`, import.meta.url)),
    "utf8",
  );
const studio = read("references/studio.md");
const index = JSON.parse(read("library/index.json")) as {
  skills: { source: string; slug: string }[];
};

describe("the studio routes", () => {
  it("names only skills that are in the library", () => {
    const known = new Set(index.skills.map((s) => `${s.source}/${s.slug}`));
    const named = [...studio.matchAll(/`([a-z0-9-]+\/[a-z0-9-]+)`/g)].map((m) => m[1] as string);
    expect(named.length).toBeGreaterThan(40);
    expect(named.filter((id) => !known.has(id))).toEqual([]);
  });
  it("runs only commands that exist", () => {
    const commands = new Set(COMMANDS.map((c) => c.name));
    const cells = studio
      .split("\n")
      .filter((l) => l.startsWith("| ") && !l.includes("| --- |") && !l.startsWith("| Job"))
      .map((l) => l.split("|")[3] ?? "");
    const run = cells.flatMap((cell) =>
      [...cell.matchAll(/`([a-z][a-z0-9-]*)[^`]*`/g)].map((m) => m[1] as string),
    );
    // Layer and flag names that appear beside commands.
    const other = new Set(["scene3d"]);
    expect(run.length).toBeGreaterThan(40);
    expect(run.filter((c) => !commands.has(c) && !other.has(c))).toEqual([]);
  });
});

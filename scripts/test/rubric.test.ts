import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RUBRIC } from "@marketingagent/critique";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("the rubric in docs/QUALITY_BAR.md", () => {
  it("is generated from the data critique.json carries", () => {
    const out = spawnSync("node", ["scripts/sync-rubric.mjs", "--check"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out.status, out.stderr).toBe(0);
  });

  it("has ten dimensions with the anchors for 4, 7 and 10", () => {
    const doc = readFileSync(`${root}docs/QUALITY_BAR.md`, "utf8");
    expect(RUBRIC.length).toBe(10);
    for (const d of RUBRIC) {
      expect(doc).toContain(d.name);
      for (const anchor of [4, 7, 10] as const) expect(doc).toContain(d.anchors[anchor]);
    }
  });
});

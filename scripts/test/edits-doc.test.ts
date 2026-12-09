import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("references/edits.md", () => {
  it("is generated from the edit vocabulary", () => {
    const out = spawnSync("node", ["scripts/sync-edits-doc.mjs", "--check"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out.status, out.stderr).toBe(0);
  });
});

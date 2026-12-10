import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain script with no types
import { sectionFor } from "../release-notes.mjs";

const CHANGELOG =
  "# Changelog\n\n## [Unreleased]\n\n- next\n\n## [1.0.0]\n\n- first\n- second\n\n## [0.9.0]\n\n- old\n";

describe("release notes", () => {
  it("takes the section of the version", () => {
    expect(sectionFor(CHANGELOG, "v1.0.0")).toBe("- first\n- second");
    expect(sectionFor(CHANGELOG, "0.9.0")).toBe("- old");
  });
  it("lets a pre-release fall back to Unreleased, but not a release", () => {
    expect(sectionFor(CHANGELOG, "v1.1.0-rc1")).toBe("- next");
    expect(sectionFor(CHANGELOG, "v1.1.0")).toBeUndefined();
  });
  it("works as a command against the real changelog", () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const out = spawnSync("node", ["scripts/release-notes.mjs", "v1.0.0-rc1"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toContain("edit");
  });
});

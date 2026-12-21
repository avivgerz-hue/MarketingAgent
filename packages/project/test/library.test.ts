import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadLibrary, searchLibrary, showLibrarySkill } from "../src/library.js";

const SKILL = resolve(fileURLToPath(new URL("../../..", import.meta.url)), "skills/marketingagent");

describe("library", () => {
  it("ranks a copy request to the copywriting skill", async () => {
    const index = await loadLibrary(SKILL);
    const hits = searchLibrary(index, "rewrite my landing page headline copy");
    expect(hits.slice(0, 3).map((h) => h.id)).toContain("marketingskills/copywriting");
  });
  it("finds other jobs", async () => {
    const index = await loadLibrary(SKILL);
    expect(searchLibrary(index, "cold email outreach")[0]?.id).toMatch(/email/);
    expect(searchLibrary(index, "pricing page tiers")[0]?.id).toMatch(/pricing/);
    expect(searchLibrary(index, "zzzz qqqq")).toEqual([]);
  });
  it("reads a skill and refuses paths outside the library", async () => {
    const doc = await showLibrarySkill(SKILL, "marketingskills/copywriting");
    expect(doc.text).toContain("name: copywriting");
    await expect(showLibrarySkill(SKILL, "../SKILL")).rejects.toThrow();
    await expect(
      showLibrarySkill(SKILL, "marketingskills/copywriting", "../../LICENSE"),
    ).rejects.toThrow();
    await expect(showLibrarySkill(SKILL, "nope/nothing")).rejects.toThrow(/No library skill/);
  });
  it("keeps a license beside every source, and no Remotion or GSAP instructions", async () => {
    const index = await loadLibrary(SKILL);
    for (const source of index.sources) {
      expect(existsSync(join(SKILL, "library", source.id, "LICENSE")), source.id).toBe(true);
      expect(["MIT", "Apache-2.0"]).toContain(source.license);
    }
    const walk = async (dir: string): Promise<string[]> => {
      const out: string[] = [];
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) out.push(...(await walk(p)));
        else if (e.name.endsWith(".md") && e.name !== "INDEX.md") out.push(p);
      }
      return out;
    };
    for (const file of await walk(join(SKILL, "library"))) {
      const text = await readFile(file, "utf8");
      expect(/remotion|gsap/i.test(text), file).toBe(false);
    }
  });
});

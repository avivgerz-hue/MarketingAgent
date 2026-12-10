import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine } from "@marketingagent/engine";
import { run } from "@marketingagent/engine";
import { listStylePacks } from "@marketingagent/scenes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Deps, type IO, main } from "../src/index.js";

function capture(cwd = process.cwd()) {
  let out = "";
  let err = "";
  const io: IO = {
    stdout: {
      write: (t) => {
        out += t;
      },
    },
    stderr: {
      write: (t) => {
        err += t;
      },
    },
    cwd,
    env: {},
  };
  return { io, out: () => out, err: () => err };
}

let work: string;
const deps = (): Deps => ({ engine: {} as RenderEngine, runner: run, tmpDir: work });
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-design-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("styles", () => {
  it("lists all twelve packs, with the fonts when asked", async () => {
    const c = capture();
    expect(await main(["styles", "list", "--fonts", "--json"], c.io, deps())).toBe(0);
    const data = JSON.parse(c.out()).data;
    expect(data.packs.map((p: { id: string }) => p.id)).toEqual(listStylePacks());
    expect(data.packs).toHaveLength(12);
    expect(data.fonts.length).toBeGreaterThanOrEqual(20);
  });

  it("validates every pack and reports the contrast it checked", async () => {
    const c = capture();
    expect(await main(["styles", "validate", "--json"], c.io, deps())).toBe(0);
    const data = JSON.parse(c.out()).data;
    expect(data.valid).toBe(12);
    expect(data.invalid).toBe(0);
    expect(data.packs[0].contrast.length).toBeGreaterThanOrEqual(8);
    const one = capture();
    expect(await main(["styles", "validate", "swiss-minimal"], one.io, deps())).toBe(0);
    expect(one.out()).toContain("All 1 packs are valid.");
  });

  it("shows a pack with its contrast table, and explains unknown packs and actions", async () => {
    const c = capture();
    expect(await main(["styles", "show", "terminal-code", "--json"], c.io, deps())).toBe(0);
    expect(JSON.parse(c.out()).data.pack.fonts.display.family).toBe("JetBrains Mono");
    const bad = capture();
    expect(await main(["styles", "validate", "nope"], bad.io, deps())).toBe(2);
    expect(bad.err()).toContain("Available:");
    const act = capture();
    expect(await main(["styles", "frobnicate"], act.io, deps())).toBe(2);
  });
});

describe("brand", () => {
  async function project(pack = "swiss-minimal") {
    const dir = join(work, "p");
    const c = capture(work);
    await main(["init", "Brand Film", "--dir", dir], c.io, deps());
    const file = join(dir, "video.json");
    const video = JSON.parse(await readFile(file, "utf8"));
    video.style.pack = pack;
    await writeFile(file, JSON.stringify(video, null, 2));
    return { dir, file };
  }

  it("adapts a pack to brand colors and prints the mapping and the contrast", async () => {
    const { dir } = await project();
    const c = capture(dir);
    expect(await main(["brand", "--colors", "#ff5a2c,#1f6feb", "--json"], c.io, deps())).toBe(0);
    const data = JSON.parse(c.out()).data;
    expect(data.pack).toBe("swiss-minimal");
    expect(data.brand.accents).toEqual(["#ff5a2c", "#1f6feb"]);
    expect(data.overrides.colors.accent).toBeDefined();
    expect(data.contrast.every((r: { ok: boolean }) => r.ok)).toBe(true);
    expect(data.applied).toBe(false);
  });

  it("writes the overrides into video.json with --apply, and the result still validates", async () => {
    const { dir, file } = await project("editorial-serif");
    const c = capture(dir);
    expect(await main(["brand", "--colors", "#0e7c66", "--apply"], c.io, deps())).toBe(0);
    const video = JSON.parse(await readFile(file, "utf8"));
    expect(video.style.pack).toBe("editorial-serif");
    expect(video.style.overrides.colors.accent).toMatch(/^#[0-9a-f]{6}$/);
    const check = capture(dir);
    expect(await main(["check", "--json"], check.io, { ...deps() })).not.toBe(2);
  });

  it("reads an svg logo", async () => {
    const { dir } = await project();
    const svg = join(work, "logo.svg");
    await writeFile(
      svg,
      '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#7a2fd0" width="10" height="10"/><circle fill="#f5b700" r="4"/></svg>',
    );
    const c = capture(dir);
    expect(await main(["brand", svg, "--pack", "flat-explainer", "--json"], c.io, deps())).toBe(0);
    expect(JSON.parse(c.out()).data.brand.accents).toEqual(["#7a2fd0", "#f5b700"]);
  });

  it("needs a logo or colors, and refuses colors it cannot read", async () => {
    const a = capture(work);
    expect(await main(["brand"], a.io, deps())).toBe(2);
    const b = capture(work);
    expect(
      await main(["brand", "--colors", "blorange", "--pack", "swiss-minimal"], b.io, deps()),
    ).toBe(2);
  });
});

describe("preview and grid", () => {
  it("asks for styles or a mix, rejects unknown ones and absurd counts", async () => {
    const dir = join(work, "p");
    await main(["init", "P", "--dir", dir], capture(work).io, deps());
    const none = capture(dir);
    expect(await main(["preview"], none.io, deps())).toBe(2);
    expect(none.err()).toContain("--styles");
    const unknown = capture(dir);
    expect(await main(["preview", "--styles", "swiss-minimal,nope"], unknown.io, deps())).toBe(2);
    const badMix = capture(dir);
    expect(await main(["preview", "--mix", "fonts:swiss-minimal"], badMix.io, deps())).toBe(1);
  });

  it("grid checks its labels, packs and size before it runs anything", async () => {
    const a = capture(work);
    expect(await main(["grid", "a.mp4", "b.mp4", "--labels", "only one"], a.io, deps())).toBe(2);
    const b = capture(work);
    expect(await main(["grid", "a.mp4", "--packs", "x,y"], b.io, deps())).toBe(2);
  });

  it("documents the new commands", async () => {
    for (const name of ["styles", "preview", "brand", "grid"]) {
      const c = capture();
      expect(await main([name, "--help"], c.io, deps())).toBe(0);
      expect(c.out()).toContain("Usage:");
    }
  });
});

describe("genres plan", () => {
  it("plans no more scenes than the content has items, and says so", async () => {
    const c = capture();
    expect(
      await main(
        ["genres", "plan", "vertical-short", "--duration", "60", "--items", "points=3", "--json"],
        c.io,
        deps(),
      ),
    ).toBe(0);
    const data = JSON.parse(c.out()).data;
    expect(data.scenes.filter((s: { beat: string }) => s.beat === "points")).toHaveLength(3);
    expect(data.notes.join(" ")).toContain("3 scenes for 3 items");
    const text = capture();
    await main(["genres", "plan", "vertical-short", "--items", "points=3"], text.io, deps());
    expect(text.out()).toContain("note:");
  });

  it("refuses an item count that is not a whole number", async () => {
    const c = capture();
    expect(
      await main(["genres", "plan", "vertical-short", "--items", "points=lots"], c.io, deps()),
    ).toBe(2);
  });
});

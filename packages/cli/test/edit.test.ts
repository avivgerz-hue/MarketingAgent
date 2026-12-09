import { copyFile, cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RenderEngine, Runner } from "@marketingagent/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Deps, type IO, main } from "../src/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function capture(cwd: string) {
  let out = "";
  const io: IO = {
    stdout: {
      write: (t) => {
        out += t;
      },
    },
    stderr: { write: () => {} },
    cwd,
    env: {},
  };
  return { io, out: () => out };
}

const engine = {
  id: "fake",
  name: "Fake",
  probe: async () => ({ id: "fake", name: "Fake", available: true, issues: [] }),
  fingerprint: async () => "fake",
} as unknown as RenderEngine;

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-edit-cli-"));
  await copyFile(join(root, "examples/hello/video.json"), join(work, "video.json"));
  await cp(join(root, "examples/hello/assets"), join(work, "assets"), { recursive: true });
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

const deps = (): Deps => ({
  engine,
  runner: (async () => {
    throw new Error("no tools needed");
  }) as unknown as Runner,
  tmpDir: work,
});

async function run(args: string[]) {
  const c = capture(work);
  const code = await main([...args, "--json"], c.io, deps());
  return {
    code,
    doc: JSON.parse(c.out()) as {
      ok: boolean;
      // biome-ignore lint/suspicious/noExplicitAny: a test reads loose JSON
      data: Record<string, any>;
      error?: { code: string; message: string; details?: { fix?: string } };
    },
  };
}

const readVideo = async () => JSON.parse(await readFile(join(work, "video.json"), "utf8"));

describe("edit", () => {
  it("lists every request it understands", async () => {
    const { code, doc } = await run(["edit", "--list"]);
    expect(code).toBe(0);
    expect(doc.data.entries.length).toBeGreaterThanOrEqual(45);
    expect(doc.data.entries.map((e: { id: string }) => e.id)).toContain("punchier");
  });

  it("a dry run changes nothing and says what it would change", async () => {
    const before = await readFile(join(work, "video.json"), "utf8");
    const { code, doc } = await run(["edit", "make it punchier", "--dry-run"]);
    expect(code).toBe(0);
    expect(doc.data.written).toBe(false);
    expect(doc.data.ops.length).toBeGreaterThan(0);
    expect(doc.data.guard.violations).toEqual([]);
    expect(await readFile(join(work, "video.json"), "utf8")).toBe(before);
  });

  it("edits, records versions, shows the diff and restores", async () => {
    const original = await readVideo();
    const edited = await run(["edit", "switch to Retro Synthwave and make it vertical"]);
    expect(edited.code).toBe(0);
    expect(edited.doc.data.written).toBe(true);
    expect(edited.doc.data.steps.map((s: { entry: string }) => s.entry)).toEqual([
      "switch-pack",
      "vertical",
    ]);
    const video = await readVideo();
    expect(video.style.pack).toBe("retro-synthwave");
    expect(video.meta.aspects).toEqual(["9:16"]);
    // the scenes themselves were not touched
    expect(video.scenes).toEqual(original.scenes);

    const versions = await run(["versions"]);
    expect(versions.doc.data.head).toBe(2);
    expect(versions.doc.data.versions.map((v: { source: string }) => v.source)).toEqual([
      "init",
      "edit",
    ]);

    const diff = await run(["diff", "1", "2", "--no-sheet"]);
    expect(diff.doc.data.equal).toBe(true);
    expect(diff.doc.data.scenes.changed).toEqual([]);
    expect(diff.doc.data.pictures.length).toBe(original.scenes.length);

    const restored = await run(["restore", "1"]);
    expect(restored.code).toBe(0);
    expect(restored.doc.data.restored).toBe(1);
    expect(await readVideo()).toEqual(original);
    const after = await run(["versions"]);
    expect(after.doc.data.head).toBe(3);
  });

  it("keeps changes made by hand as their own version before an edit", async () => {
    await run(["versions"]);
    const video = await readVideo();
    video.meta.seed = 4242;
    await (await import("node:fs/promises")).writeFile(
      join(work, "video.json"),
      JSON.stringify(video),
    );
    const edited = await run(["edit", "louder voice"]);
    // hello has no voice: the refusal says so and nothing is lost
    expect(edited.code).toBe(1);
    const again = await run(["edit", "add film grain"]);
    expect(again.code).toBe(0);
    expect(again.doc.data.savedBefore).toBe(2);
    const versions = await run(["versions"]);
    expect(versions.doc.data.versions.map((v: { source: string }) => v.source)).toEqual([
      "init",
      "manual",
      "edit",
    ]);
  });

  it("says what it could not understand, with the closest requests", async () => {
    const { code, doc } = await run(["edit", "make it taste like purple"]);
    expect(code).toBe(1);
    expect(doc.error?.code).toBe("no-match");
    expect(doc.error?.message).toContain("make it taste like purple");
  });

  it("refuses a request it cannot do safely, and writes nothing", async () => {
    const before = await readFile(join(work, "video.json"), "utf8");
    const { code, doc } = await run(["edit", "new CTA: Try it free"]);
    expect(code).toBe(1);
    expect(doc.error?.code).toBe("refused");
    expect(doc.error?.details?.fix).toContain("cta");
    expect(await readFile(join(work, "video.json"), "utf8")).toBe(before);
  });
});

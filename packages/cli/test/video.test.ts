import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine } from "@marketingagent/engine";
import { run } from "@marketingagent/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Deps, type IO, main } from "../src/index.js";

function capture(cwd: string) {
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

const engine = (): RenderEngine => ({
  id: "fake",
  name: "Fake",
  probe: async () => ({ id: "fake", name: "Fake", available: true, issues: [] }),
  fingerprint: async () => "fake",
  lint: async () => ({ engine: "fake", ok: true, errorCount: 0, warningCount: 0, findings: [] }),
  audit: async () => ({ ok: true, errors: [], warnings: [] }),
  snapshot: async () => ({ frames: [] }),
  renderFrames: async () => {
    throw new Error("not used");
  },
  renderVideo: async () => {
    throw new Error("not used");
  },
  renderStill: async () => {
    throw new Error("not used");
  },
});

let work: string;
const deps = (): Deps => ({ engine: engine(), runner: run, tmpDir: work });
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-video-cli-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

async function init(name = "Demo") {
  const c = capture(work);
  expect(await main(["init", name, "--dir", join(work, "demo"), "--json"], c.io, deps())).toBe(0);
  return join(work, "demo");
}

describe("init", () => {
  it("creates a project and says what to do next", async () => {
    const c = capture(work);
    expect(await main(["init", "My Film", "--dir", "film"], c.io, deps())).toBe(0);
    expect(c.out()).toContain("render --draft");
    const video = JSON.parse(await readFile(join(work, "film", "video.json"), "utf8"));
    expect(video.meta.id).toBe("my-film");
  });

  it("refuses to overwrite and reports it as a problem, not bad usage", async () => {
    await init();
    const c = capture(work);
    expect(await main(["init", "Demo", "--dir", join(work, "demo"), "--json"], c.io, deps())).toBe(
      1,
    );
    expect(JSON.parse(c.out()).error.code).toBe("exists");
  });
});

describe("check", () => {
  it("passes the starter in every aspect", async () => {
    const dir = await init();
    const c = capture(dir);
    expect(await main(["check", "--json"], c.io, deps())).toBe(0);
    const results = JSON.parse(c.out()).data.results;
    expect(results.map((r: { aspect: string }) => r.aspect)).toEqual(["16:9", "9:16", "1:1"]);
    expect(results.every((r: { ok: boolean }) => r.ok)).toBe(true);
  });

  it("fails with the aspect and a fix when text does not fit", async () => {
    const dir = await init();
    const video = JSON.parse(await readFile(join(dir, "video.json"), "utf8"));
    video.scenes[0].layers[2].props = { text: "Wonderfully" };
    await writeFile(join(dir, "video.json"), JSON.stringify(video));
    const c = capture(dir);
    expect(await main(["check", "--aspect", "9:16", "--json"], c.io, deps())).toBe(1);
    const result = JSON.parse(c.out()).data.results[0];
    expect(result.ok).toBe(false);
    expect(
      result.diagnostics.find((d: { code: string }) => d.code === "text-overflow").message,
    ).toContain("9:16");
  });
});

describe("errors and usage", () => {
  it("says there is no project when run outside one", async () => {
    const c = capture(work);
    expect(await main(["render", "--json"], c.io, deps())).toBe(1);
    expect(JSON.parse(c.out()).error.code).toBe("no-project");
  });

  it("lists every problem in a broken video.json with its path", async () => {
    const dir = await init();
    await writeFile(
      join(dir, "video.json"),
      JSON.stringify({
        schema: 1,
        meta: { id: "x", fps: 30, aspects: ["4:3"], seed: 1 },
        style: { pack: "p" },
        scenes: [],
      }),
    );
    const c = capture(dir);
    expect(await main(["render"], c.io, deps())).toBe(1);
    expect(c.err()).toContain("meta.aspects[0]");
    expect(c.err()).toContain("scenes");
  });

  it("rejects conflicting and unknown options with exit 2", async () => {
    const dir = await init();
    for (const args of [
      ["render", "--draft", "--master"],
      ["render", "--aspect", "4:3"],
      ["render", "--aspect", "all", "--output", "x.mp4"],
      ["render", "--workers", "0"],
      ["still"],
      ["still", "--at", "abc"],
      ["export"],
      ["export", "--format", "avi"],
      ["sheet", "--at", "1,x"],
    ]) {
      const c = capture(dir);
      expect(await main(args, c.io, deps()), args.join(" ")).toBe(2);
    }
  });

  it("refuses an aspect the video is not meant for", async () => {
    const dir = await init();
    const video = JSON.parse(await readFile(join(dir, "video.json"), "utf8"));
    video.meta.aspects = ["16:9"];
    await writeFile(join(dir, "video.json"), JSON.stringify(video));
    const c = capture(dir);
    expect(await main(["render", "--aspect", "9:16", "--json"], c.io, deps())).toBe(2);
    expect(JSON.parse(c.out()).error.message).toContain("meta.aspects");
  });

  it("documents the new commands in help", async () => {
    const c = capture(work);
    await main(["--help"], c.io, deps());
    for (const name of ["init", "render", "still", "sheet", "export", "check"])
      expect(c.out()).toContain(`  ${name}`);
    const h = capture(work);
    await main(["export", "--help"], h.io, deps());
    expect(h.out()).toContain("--format");
    expect(h.out()).toContain("--max-mb");
  });
});

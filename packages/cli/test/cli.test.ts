import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine, RenderOptions } from "@marketingagent/engine";
import { PRODUCT, run } from "@marketingagent/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  COMMANDS,
  commandHelp,
  type Deps,
  formatDoctor,
  helpText,
  type IO,
  main,
} from "../src/index.js";

function capture() {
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
    cwd: process.cwd(),
    env: {},
  };
  return { io, out: () => out, err: () => err };
}

const fakeEngine = (overrides: Partial<RenderEngine> = {}): RenderEngine => ({
  id: "fake",
  name: "Fake",
  probe: async () => ({ id: "fake", name: "Fake", available: true, issues: [] }),
  lint: async () => ({ engine: "fake", ok: true, errorCount: 0, warningCount: 0, findings: [] }),
  fingerprint: async () => "fake",
  audit: async () => ({ ok: true, errors: [], warnings: [] }),
  renderFrames: async (_d, o) => ({
    dir: o.outDir,
    pattern: "frame_%06d.png",
    firstIndex: 1,
    frameCount: 0,
    wallMs: 1,
    engineVersion: "1",
  }),
  renderStill: async (_d, o) => ({ output: o.output, atSec: o.atSec, wallMs: 1 }),
  snapshot: async () => ({ frames: [{ timeSec: 1, path: "/a.png" }] }),
  renderVideo: async (_dir, options) => ({
    engine: "fake",
    engineVersion: "1",
    output: options.output,
    wallMs: 5,
    media: {
      path: options.output,
      durationSec: 5,
      sizeBytes: 2048,
      video: { codec: "h264", width: 1920, height: 1080, fps: 30, pixelFormat: "yuv420p" },
    },
  }),
  ...overrides,
});

let work: string;
const deps = (engine = fakeEngine()): Deps => ({ engine, runner: run, tmpDir: work });

beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-cli-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

async function makeProject(html: string): Promise<string> {
  const dir = join(work, "proj");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "index.html"), html);
  return dir;
}

const GOOD = `<!doctype html><html><body><script>var a = 1;</script></body></html>`;
const BAD = `<!doctype html><html><body><script>Math.random();</script></body></html>`;

describe("basics", () => {
  it("--version prints the product version", async () => {
    const c = capture();
    expect(await main(["--version"], c.io, deps())).toBe(0);
    expect(c.out().trim()).toBe(PRODUCT.version);
  });

  it("--version --json prints an envelope", async () => {
    const c = capture();
    await main(["--version", "--json"], c.io, deps());
    expect(JSON.parse(c.out())).toMatchObject({
      ok: true,
      command: "version",
      version: PRODUCT.version,
    });
  });

  it("shows help with no arguments and lists every command", async () => {
    const c = capture();
    expect(await main([], c.io, deps())).toBe(0);
    for (const command of COMMANDS) expect(c.out()).toContain(command.name);
    expect(helpText()).toContain(PRODUCT.cli);
  });

  it("shows per command help", async () => {
    const c = capture();
    expect(await main(["render-html", "--help"], c.io, deps())).toBe(0);
    expect(c.out()).toContain("--quality");
    for (const command of COMMANDS) expect(commandHelp(command)).toContain(command.usage);
  });

  it("exits 2 on unknown commands and bad flags, as text or JSON", async () => {
    const a = capture();
    expect(await main(["nope"], a.io, deps())).toBe(2);
    expect(a.err()).toContain("Unknown command");
    const b = capture();
    expect(await main(["lint", "--wat"], b.io, deps())).toBe(2);
    const c = capture();
    expect(await main(["lint", "--wat", "--json"], c.io, deps())).toBe(2);
    expect(JSON.parse(c.out())).toMatchObject({ ok: false, error: { code: "usage" } });
    const d = capture();
    expect(await main(["still"], d.io, deps())).toBe(2);
  });

  it("every command accepts --json", () => {
    for (const command of COMMANDS) expect(command.options.json?.type).toBe("boolean");
  });
});

describe("lint", () => {
  it("passes a clean project", async () => {
    const dir = await makeProject(GOOD);
    const c = capture();
    expect(await main(["lint", dir, "--json"], c.io, deps())).toBe(0);
    expect(JSON.parse(c.out())).toMatchObject({ ok: true, command: "lint", data: { ok: true } });
  });

  it("fails with exit 1 and a fix line for a determinism violation", async () => {
    const dir = await makeProject(BAD);
    const c = capture();
    expect(await main(["lint", dir], c.io, deps())).toBe(1);
    expect(c.out()).toContain("no-unseeded-random");
    expect(c.out()).toContain("fix:");
  });

  it("fails when the engine lint fails and skips it with --no-engine", async () => {
    const dir = await makeProject(GOOD);
    const engine = fakeEngine({
      lint: async () => ({
        engine: "fake",
        ok: false,
        errorCount: 1,
        warningCount: 0,
        findings: [{ code: "x", severity: "error", message: "engine says no" }],
      }),
    });
    const a = capture();
    expect(await main(["lint", dir], a.io, deps(engine))).toBe(1);
    expect(a.out()).toContain("engine says no");
    const b = capture();
    expect(await main(["lint", dir, "--no-engine"], b.io, deps(engine))).toBe(0);
  });

  it("lists rules", async () => {
    const c = capture();
    expect(await main(["lint", "--rules"], c.io, deps())).toBe(0);
    expect(c.out()).toContain("no-wall-clock");
    expect(c.out()).toContain("Why:");
  });
});

describe("render-html", () => {
  it("renders a clean project to the default location", async () => {
    const dir = await makeProject(GOOD);
    const c = capture();
    expect(await main(["render-html", dir, "--json"], c.io, deps())).toBe(0);
    const parsed = JSON.parse(c.out());
    expect(parsed.data.render.output).toBe(join(dir, "renders", "video.mp4"));
  });

  it("refuses to render a project with lint errors", async () => {
    const dir = await makeProject(BAD);
    let rendered = false;
    const engine = fakeEngine({
      renderVideo: async () => {
        rendered = true;
        throw new Error("should not run");
      },
    });
    const c = capture();
    expect(await main(["render-html", dir], c.io, deps(engine))).toBe(1);
    expect(rendered).toBe(false);
    expect(c.out()).toContain("Not rendering until lint passes");
  });

  it("validates options", async () => {
    const dir = await makeProject(GOOD);
    for (const bad of [
      ["--quality", "ultra"],
      ["--format", "avi"],
      ["--workers", "0"],
      ["--fps", "abc"],
    ]) {
      const c = capture();
      expect(await main(["render-html", dir, ...bad], c.io, deps()), bad.join(" ")).toBe(2);
    }
  });

  it("passes options to the engine", async () => {
    const dir = await makeProject(GOOD);
    let seen: unknown;
    const engine = fakeEngine({
      renderVideo: async (d, o) => {
        seen = o;
        return fakeEngine().renderVideo(d, o);
      },
    });
    const c = capture();
    await main(
      [
        "render-html",
        dir,
        "-o",
        join(work, "x.webm"),
        "--quality",
        "high",
        "--format",
        "webm",
        "--workers",
        "2",
        "--fps",
        "24",
        "--start",
        "1",
        "--end",
        "3",
        "--no-strict",
      ],
      c.io,
      deps(engine),
    );
    expect(seen).toMatchObject({
      quality: "high",
      format: "webm",
      workers: 2,
      fps: 24,
      startSec: 1,
      endSec: 3,
      strict: false,
    });
  });
});

describe("snapshot", () => {
  it("needs --at", async () => {
    const dir = await makeProject(GOOD);
    const c = capture();
    expect(await main(["snapshot", dir], c.io, deps())).toBe(1);
    expect(c.out()).toContain("--at");
  });

  it("returns the frames", async () => {
    const dir = await makeProject(GOOD);
    const c = capture();
    expect(await main(["snapshot", dir, "--at", "1,2", "--json"], c.io, deps())).toBe(0);
    expect(JSON.parse(c.out()).data.frames[0].path).toBe("/a.png");
    const bad = capture();
    expect(await main(["snapshot", dir, "--at", "x"], bad.io, deps())).toBe(2);
  });
});

describe("doctor formatting", () => {
  it("shows fixes under failing checks and a clear verdict", () => {
    const text = formatDoctor({
      ok: false,
      platform: "linux",
      arch: "x64",
      summary: { ok: 0, warn: 0, fail: 1 },
      checks: [
        {
          id: "ffmpeg",
          label: "FFmpeg",
          status: "fail",
          required: true,
          detail: "ffmpeg was not found on PATH.",
          fix: ["sudo apt-get install -y ffmpeg"],
        },
      ],
    });
    expect(text).toContain("[fail] FFmpeg");
    expect(text).toContain("fix: sudo apt-get install -y ffmpeg");
    expect(text).toContain("Not ready. 1 required item failing");
  });
});

describe("title-card", () => {
  it("writes a lint clean project and does not render unless asked", async () => {
    let rendered = false;
    const engine = fakeEngine({
      renderVideo: async (d, o) => {
        rendered = true;
        return fakeEngine().renderVideo(d, o);
      },
    });
    const out = join(work, "card");
    const c = capture();
    const code = await main(
      ["title-card", "--title", "Acme", "--tagline", "Make it", "--out", out, "--json"],
      c.io,
      deps(engine),
    );
    expect(code).toBe(0);
    const parsed = JSON.parse(c.out());
    expect(parsed.data.projectDir).toBe(out);
    expect(parsed.data.plan).toMatchObject({ width: 1920, height: 1080, fps: 30, durationSec: 5 });
    expect(rendered).toBe(false);
    const html = await readFile(join(out, "compositions", "title.html"), "utf8");
    expect(html).toContain("Acme");
  });

  it("renders when --render is given, with the chosen ratio and quality", async () => {
    let seen: RenderOptions | undefined;
    const engine = fakeEngine({
      renderVideo: async (d, o) => {
        seen = o;
        return fakeEngine().renderVideo(d, o);
      },
    });
    const c = capture();
    const code = await main(
      [
        "title-card",
        "--title",
        "Acme",
        "--out",
        join(work, "v"),
        "--render",
        join(work, "v.mp4"),
        "--ratio",
        "9:16",
        "--quality",
        "draft",
        "--json",
      ],
      c.io,
      deps(engine),
    );
    expect(code).toBe(0);
    expect(JSON.parse(c.out()).data.plan).toMatchObject({ width: 1080, height: 1920 });
    expect(seen).toMatchObject({ quality: "draft", format: "mp4" });
  });

  it("validates its options", async () => {
    for (const bad of [
      [],
      ["--title", " "],
      ["--title", "A", "--ratio", "4:3"],
      ["--title", "A", "--duration", "2"],
      ["--title", "A", "--quality", "ultra"],
    ]) {
      const c = capture();
      expect(
        await main(["title-card", "--out", join(work, "x"), ...bad], c.io, deps()),
        bad.join(" "),
      ).toBe(2);
    }
  });
});

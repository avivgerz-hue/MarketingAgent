import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { compileFilm, hasErrors, planSegments } from "@marketingagent/compiler";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ClipCache,
  initProject,
  loadProject,
  ModeError,
  modeSettings,
  ProjectError,
  parseFormat,
  parseMode,
  projectPaths,
  safeReadAsset,
  specAtFrame,
  starterVideo,
  xstackLayout,
} from "../src/index.js";

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-project-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("starter and init", () => {
  it("starter video is valid and has no errors in any aspect", () => {
    const video = starterVideo("My Launch");
    expect(parseVideo(video).ok).toBe(true);
    for (const aspect of video.meta.aspects) {
      const film = compileFilm({
        video,
        aspect,
        shortSide: 540,
        fps: 15,
        readAsset: () => new Uint8Array(),
      });
      expect(hasErrors(film.diagnostics), aspect).toBe(false);
      expect(
        film.diagnostics.filter((d) => d.code === "hold-too-short"),
        aspect,
      ).toEqual([]);
    }
  });

  it("makes ids from names, even awkward ones", () => {
    expect(starterVideo("My Launch!").meta.id).toBe("my-launch");
    expect(starterVideo("2026 recap").meta.id).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(
      starterVideo("Hello")
        .scenes.at(-1)
        ?.layers?.some(
          (l) => l.component === "title" && "text" in l.props && l.props.text === "Hello",
        ),
    ).toBe(true);
  });

  it("creates a project folder that loads, and refuses to overwrite one", async () => {
    const result = await initProject("Demo Reel", join(work, "demo"));
    expect(result.files).toContain("video.json");
    const project = await loadProject(result.dir);
    expect(project.video.meta.title).toBe("Demo Reel");
    expect(await readFile(join(result.dir, ".gitignore"), "utf8")).toContain("renders/");
    await expect(initProject("Demo Reel", join(work, "demo"))).rejects.toMatchObject({
      code: "exists",
    });
    await expect(initProject("  ", join(work, "x"))).rejects.toMatchObject({ code: "usage" });
  });
});

describe("loadProject", () => {
  it("explains a missing project, broken JSON and schema problems with paths", async () => {
    await expect(loadProject(work)).rejects.toMatchObject({ code: "no-project" });
    await writeFile(join(work, "video.json"), "{ nope");
    await expect(loadProject(work)).rejects.toThrow(/not valid JSON/);
    await writeFile(
      join(work, "video.json"),
      JSON.stringify({
        schema: 1,
        meta: { id: "x" },
        style: { pack: "swiss-minimal" },
        scenes: [],
      }),
    );
    const error = await loadProject(work).catch((e: ProjectError) => e);
    expect(error).toBeInstanceOf(ProjectError);
    expect((error as ProjectError).code).toBe("invalid-video");
    expect((error as ProjectError).message).toContain("meta.fps");
    expect((error as ProjectError).issues?.length).toBeGreaterThan(1);
  });

  it("reads assets only from inside the project", async () => {
    await mkdir(join(work, "assets"));
    await writeFile(join(work, "assets", "a.txt"), "hi");
    expect(Buffer.from(safeReadAsset(work, "assets/a.txt")).toString()).toBe("hi");
    expect(() => safeReadAsset(work, "../secret.txt")).toThrow(/outside the project/);
    expect(() => safeReadAsset(work, "assets/../../x")).toThrow(/outside the project/);
    expect(() => safeReadAsset(work, "/etc/passwd")).toThrow(/absolute/);
  });

  it("puts work and output where the gitignore says", () => {
    const paths = projectPaths("/p");
    expect(paths.cache).toContain(".marketingagent");
    expect(paths.renders).toBe(join(resolve("/p"), "renders"));
  });
});

describe("modes", () => {
  const video = starterVideo("x");
  it("draft is 540p at 15 fps, master 1080p at the film's rate, 4k 2160p", () => {
    expect(modeSettings("draft", video)).toMatchObject({ shortSide: 540, fps: 15 });
    expect(modeSettings("master", video)).toMatchObject({ shortSide: 1080, fps: 30 });
    expect(modeSettings("master", video, 60)).toMatchObject({ shortSide: 1080, fps: 60 });
    expect(modeSettings("master-4k", video)).toMatchObject({ shortSide: 2160 });
    expect(modeSettings("master", video).crf).toBeLessThan(modeSettings("draft", video).crf);
  });

  it("rejects bad modes and frame rates", () => {
    expect(() => parseMode("huge")).toThrow(ModeError);
    expect(parseMode(undefined, "master")).toBe("master");
    expect(() => modeSettings("draft", video, 0)).toThrow(/whole number/);
    expect(() => modeSettings("draft", video, 500)).toThrow(/1 to 120/);
  });

  it("parses export formats", () => {
    expect(parseFormat("gif")).toBe("gif");
    expect(() => parseFormat("avi")).toThrow(/must be one of/);
    expect(() => parseFormat(undefined)).toThrow(ProjectError);
  });
});

describe("ClipCache", () => {
  it("stores clips by key, reports them, and prunes the ones not wanted", async () => {
    const cache = new ClipCache(join(work, "cache"));
    expect(await cache.has("a")).toBe(false);
    await writeFile(join(work, "clip.mp4"), "video");
    await cache.put("a", join(work, "clip.mp4"), {
      label: "body:one",
      frames: 10,
      createdFor: "fp",
    });
    await cache.put("b", join(work, "clip.mp4"), {
      label: "body:two",
      frames: 12,
      createdFor: "fp",
    });
    expect(await cache.has("a")).toBe(true);
    expect((await cache.list()).map((m) => m.label).sort()).toEqual(["body:one", "body:two"]);
    expect(await cache.prune(new Set(["a"]))).toBe(1);
    expect(await cache.has("b")).toBe(false);
    expect(await cache.has("a")).toBe(true);
    expect(await new ClipCache(join(work, "none")).prune(new Set())).toBe(0);
  });

  it("trims to a size limit, oldest use first, and never removes the clips in the keep set", async () => {
    const cache = new ClipCache(join(work, "cache"));
    const sizes: Record<string, number> = { old: 400, mid: 300, new: 200, keep: 500 };
    let age = 0;
    for (const [key, bytes] of Object.entries(sizes)) {
      await writeFile(join(work, `${key}.mp4`), Buffer.alloc(bytes));
      await cache.put(key, join(work, `${key}.mp4`), { label: key, frames: 1, createdFor: "fp" });
      // spread the times so the order does not depend on the clock
      const when = new Date(Date.now() - (10 - age) * 60_000);
      await utimes(cache.path(key), when, when);
      age += 1;
    }
    // "old" is used again just now: it is no longer the oldest
    await cache.touch("old");
    expect((await cache.entries()).map((e) => e.key)).toEqual(["mid", "new", "keep", "old"]);
    const out = await cache.trim(900, new Set(["keep"]));
    expect(out).toEqual({ removed: 2, freedBytes: 500, remainingBytes: 900 });
    expect(await cache.has("mid")).toBe(false);
    expect(await cache.has("new")).toBe(false);
    expect(await cache.has("old")).toBe(true);
    // the kept clip stays even when it alone is over the limit
    const again = await cache.trim(10, new Set(["keep"]));
    expect(again.remainingBytes).toBe(500);
    expect(await cache.has("keep")).toBe(true);
    expect(await cache.has("old")).toBe(false);
    expect((await cache.list()).map((m) => m.label)).toEqual(["keep"]);
  });

  it("does not trust an empty file", async () => {
    const cache = new ClipCache(join(work, "cache"));
    await mkdir(join(work, "cache"));
    await writeFile(join(work, "cache", "z.mp4"), "");
    expect(await cache.has("z")).toBe(false);
  });
});

describe("specAtFrame", () => {
  const film = compileFilm({
    video: starterVideo("x"),
    aspect: "16:9",
    shortSide: 540,
    fps: 15,
    readAsset: () => new Uint8Array(),
  });

  it("maps every frame of the film to the segment that shows it", () => {
    const segments = planSegments(film);
    for (const segment of segments) {
      for (const offset of [0, segment.frames - 1]) {
        const spec = specAtFrame(film, segment.filmStart + offset);
        expect(spec.kind).toBe(segment.spec.kind);
        expect(spec.frames).toBe(1);
        expect(spec.fromFrame).toBe(segment.spec.fromFrame + offset);
      }
    }
  });

  it("refuses times outside the film", () => {
    expect(() => specAtFrame(film, -1)).toThrow(/no frame/);
    expect(() => specAtFrame(film, film.timing.totalFrames)).toThrow(/long/);
  });
});

describe("xstackLayout", () => {
  it("positions tiles by the widths and heights of the ones before them", () => {
    expect(xstackLayout(1, 3)).toBe("0_0");
    expect(xstackLayout(4, 2)).toBe("0_0|w0_0|0_h0|w2_h0");
    expect(xstackLayout(3, 3)).toBe("0_0|w0_0|w0+w1_0");
  });
});

describe("workerCount", () => {
  it("uses an explicit count, and otherwise what the machine can carry", async () => {
    const { workerCount } = await import("../src/index.js");
    expect(workerCount({ workers: 2, mode: "draft" })).toBe(2);
    const auto = workerCount({ workers: undefined, mode: "draft" });
    expect(auto).toBeGreaterThanOrEqual(1);
    expect(auto).toBeLessThanOrEqual(6);
    expect(workerCount({ workers: "auto", mode: "master" })).toBe(auto);
  });
});

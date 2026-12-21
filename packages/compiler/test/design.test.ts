import { readFileSync } from "node:fs";
import { listStylePacks, loadStylePack } from "@marketingagent/scenes";
import { parseVideo, type VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  blurFor,
  buildStitchedProject,
  compileFilm,
  hasErrors,
  planSegments,
  resolvePackTransitions,
  transitionRefs,
} from "../src/index.js";
import { noAssets } from "./fixtures.js";

const showcase = (): VideoJson => {
  const raw = JSON.parse(
    readFileSync(new URL("../../../examples/style-showcase/video.json", import.meta.url), "utf8"),
  );
  const parsed = parseVideo(raw);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.video;
};

const compile = (pack: string, finish = false, fps = 30, shortSide = 540) => {
  const video = showcase();
  video.style.pack = pack;
  return compileFilm({ video, aspect: "16:9", shortSide, fps, readAsset: noAssets, finish });
};

describe("the style showcase in every pack", () => {
  it("compiles without errors in all twelve packs and keeps its length", () => {
    const frames = new Set<number>();
    for (const pack of listStylePacks()) {
      const film = compile(pack);
      expect(
        film.diagnostics.filter((d) => d.severity === "error"),
        pack,
      ).toEqual([]);
      expect(hasErrors(film.diagnostics)).toBe(false);
      frames.add(film.timing.totalFrames);
    }
    // Scene starts are fixed, so the pack's transition lengths do not change the film's length.
    expect([...frames]).toEqual([300]);
  });

  it("takes each transition from the pack's own list, in order, with its own length", () => {
    for (const pack of ["swiss-minimal", "cinematic-dark", "playful-cartoon"]) {
      const style = loadStylePack(pack);
      const film = compile(pack);
      const types = film.timing.transitions.map((t) => t.type);
      expect(types, pack).toEqual(style.motion.transitions.slice(0, 3));
      for (const t of film.timing.transitions) {
        expect(t.seconds).toBeCloseTo(style.motion.transitionSec, 1);
      }
    }
  });

  it("warns when a transition does not belong to the pack", () => {
    const video = showcase();
    video.style.pack = "swiss-minimal";
    const scene = video.scenes[1];
    if (scene) scene.transitionIn = { type: "glitch" };
    const film = compileFilm({
      video,
      aspect: "16:9",
      shortSide: 540,
      fps: 15,
      readAsset: noAssets,
    });
    expect(film.diagnostics.map((d) => d.code)).toContain("transition-off-style");
  });

  it("resolves auto transitions before timing and leaves explicit ones alone", () => {
    const video = showcase();
    const style = loadStylePack("flat-explainer");
    const resolved = resolvePackTransitions(video, style);
    expect(resolved.scenes[0]?.transitionOut?.type).toBe(style.motion.transitions[0]);
    expect(resolved.scenes[1]?.transitionIn?.type).toBe(style.motion.transitions[0]);
    expect(resolved.scenes[1]?.transitionOut?.type).toBe(style.motion.transitions[1]);
    const explicit = showcase();
    explicit.scenes[1]!.transitionIn = { type: "push", duration: 0.5 };
    expect(resolvePackTransitions(explicit, style).scenes[1]?.transitionIn).toEqual({
      type: "push",
      duration: 0.5,
    });
  });

  it("the same words move differently in each pack: auto picks the pack's entrance by role", () => {
    const entrance = (pack: string) =>
      compile(pack)
        .scenes[0]?.plan({ id: "x", offsetSec: 0, durationSec: 2 })
        .layers.find((l) => l.id === "title")?.in;
    expect(entrance("swiss-minimal")?.preset).toBe("rise");
    expect(entrance("neo-brutalist")?.preset).toBe("punch");
    expect(entrance("terminal-code")?.preset).toBe("type");
    expect(entrance("cinematic-dark")?.preset).toBe("blur");
    expect(entrance("cinematic-dark")?.blur).toBeGreaterThan(0);
    expect(entrance("paper-cutout")?.ease).toBe("stepped");
    expect(new Set(listStylePacks().map((p) => entrance(p)?.preset)).size).toBeGreaterThanOrEqual(
      7,
    );
  });

  it("separates layers by depth into groups that the camera moves by different amounts", () => {
    const film = compile("soft-gradient-saas");
    const plan = film.scenes[0]?.plan({ id: "x", offsetSec: 0, durationSec: 2.6 });
    const parallax = loadStylePack("soft-gradient-saas").motion.camera.parallax;
    expect(plan?.camera?.layers?.map((l) => l.factor).sort()).toEqual(
      [1 + -0.4 * parallax, 1 + 0.8 * parallax].sort(),
    );
    const html = film.scenes[0]?.composition({ id: "x", offsetSec: 0, durationSec: 2.6 }) ?? "";
    expect(html.match(/class="world"/g)?.length).toBe(3);
  });

  it("gives every scene the pack's slow camera when it does not set its own", () => {
    for (const pack of ["editorial-serif", "terminal-code"]) {
      const style = loadStylePack(pack);
      const camera = compile(pack).scenes[0]?.plan({
        id: "x",
        offsetSec: 0,
        durationSec: 2.6,
      }).camera;
      if (style.motion.camera.pushIn > 0) {
        expect(camera?.moves[0]?.to.zoom).toBeCloseTo(1 + style.motion.camera.pushIn, 6);
      } else {
        expect(camera).toBeUndefined();
      }
    }
  });

  it("fills the box with fit fill and says nothing about it", () => {
    const codes = compile("cinematic-dark").diagnostics.map((d) => d.code);
    expect(codes).not.toContain("text-shrunk");
  });
});

describe("the finishing pass in the compiler", () => {
  it("blurs only depth layers away from focus, and only in a master", () => {
    const draft =
      compile("cinematic-dark", false).scenes[1]?.composition({
        id: "x",
        offsetSec: 0,
        durationSec: 2.6,
      }) ?? "";
    const master =
      compile("cinematic-dark", true).scenes[1]?.composition({
        id: "x",
        offsetSec: 0,
        durationSec: 2.6,
      }) ?? "";
    expect(draft).not.toMatch(/filter:blur\(/);
    expect(master).toMatch(/class="world" id="x-world-[^"]*" style="filter:blur\(/);
    expect(master).not.toMatch(/id="x-world" style="filter/);
    expect(compile("cinematic-dark", true).fingerprint).not.toBe(
      compile("cinematic-dark", false).fingerprint,
    );
  });

  it("picks sub-frames from the shutter: none for sharp packs, more for transitions", () => {
    expect(blurFor(0, "body")).toEqual({ subframes: 1, window: 1 });
    expect(blurFor(90, "body")).toEqual({ subframes: 1, window: 1 });
    expect(blurFor(180, "body")).toEqual({ subframes: 4, window: 2 });
    expect(blurFor(180, "transition")).toEqual({ subframes: 6, window: 3 });
    expect(blurFor(360, "body")).toEqual({ subframes: 4, window: 4 });
  });

  it("splits bodies into still and moving pieces and blurs the moving ones", () => {
    const film = compile("cinematic-dark", true, 30, 1080);
    const segments = planSegments(film, { finish: true });
    const total = segments.reduce((n, s) => n + s.frames, 0);
    expect(total).toBe(film.timing.totalFrames);
    const blurred = segments.filter((s) => (s.spec.subframes ?? 1) > 1);
    const still = segments.filter((s) => (s.spec.subframes ?? 1) === 1 && s.spec.kind === "body");
    expect(blurred.length).toBeGreaterThan(0);
    expect(still.length).toBeGreaterThan(0);
    // Moving pieces are a minority of the film: that is what keeps the cost down.
    const blurredFrames = blurred.reduce((n, s) => n + s.frames, 0);
    expect(blurredFrames).toBeLessThan(film.timing.totalFrames);
    // Same cache key when nothing changed, different keys with and without blur.
    expect(planSegments(film, { finish: true }).map((s) => s.key)).toEqual(
      segments.map((s) => s.key),
    );
    const plain = planSegments(film, { finish: false });
    expect(plain.every((s) => (s.spec.subframes ?? 1) === 1)).toBe(true);
    expect(plain.map((s) => s.key)).not.toEqual(segments.map((s) => s.key));
  });

  it("does no motion blur for a pack with a sharp shutter", () => {
    const film = compile("neo-brutalist", true, 30, 1080);
    expect(planSegments(film, { finish: true }).every((s) => (s.spec.subframes ?? 1) === 1)).toBe(
      true,
    );
  });

  it("stitches blurred segments at the frame rate of the sub-frames the shutter is open for", () => {
    const film = compile("cinematic-dark", true, 30, 1080);
    const moving = planSegments(film, { finish: true }).filter((s) => s.spec.subframes === 4);
    const stitched = buildStitchedProject(
      film,
      moving.map((s) => s.spec),
    );
    // A 180 degree shutter over 4 sub-frames uses 2 of them, so only those are captured.
    expect(moving.every((s) => s.spec.window === 2)).toBe(true);
    expect(stitched.totalFrames).toBe(moving.reduce((n, s) => n + s.frames * 2, 0));
    expect(String(stitched.files.get("index.html"))).toContain('data-fps="60"');
    expect(() =>
      buildStitchedProject(
        film,
        planSegments(film, { finish: true }).map((s) => s.spec),
      ),
    ).toThrow(/same motion blur/);
    expect(transitionRefs(film).length).toBe(3);
  });
});

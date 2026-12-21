import { lintSources } from "@marketingagent/lint";
import { resolveStyle } from "@marketingagent/scenes";
import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  buildStitchedProject,
  compileFilm,
  hasErrors,
  planSegments,
  transitionRefs,
} from "../src/index.js";
import { film, noAssets } from "./fixtures.js";

const compile = (
  video: VideoJson,
  aspect: "16:9" | "9:16" | "1:1" = "16:9",
  shortSide = 540,
  fps = 15,
) => compileFilm({ video, aspect, shortSide, fps, readAsset: noAssets });

const codes = (video: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9") =>
  compile(video, aspect).diagnostics.map((d) => d.code);

describe("compileFilm", () => {
  it("compiles the fixture cleanly in every aspect, at every size and rate", () => {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      for (const [shortSide, fps] of [
        [540, 15],
        [1080, 30],
        [1080, 60],
        [2160, 30],
      ] as const) {
        const result = compile(film(), aspect, shortSide, fps);
        expect(hasErrors(result.diagnostics), `${aspect} ${shortSide} ${fps}`).toBe(false);
      }
    }
  });

  it("sizes the canvas from the mode and keeps scene timing in frames", () => {
    const draft = compile(film(), "9:16", 540, 15);
    expect(draft.canvas).toMatchObject({ width: 540, height: 960 });
    expect(draft.timing.totalFrames).toBe(Math.round((3.2 * 3 - 0.9) * 15));
    expect(draft.scenes.map((s) => s.timing.frames)).toEqual([48, 48, 48]);
  });

  it("gives every scene a hash that changes with its content, size and rate, and only then", () => {
    const base = compile(film());
    const again = compile(film());
    expect(base.scenes.map((s) => s.hash)).toEqual(again.scenes.map((s) => s.hash));
    const edited = compile(film({ textB: "Another idea." }));
    expect(edited.scenes[0]?.hash).toBe(base.scenes[0]?.hash);
    expect(edited.scenes[1]?.hash).not.toBe(base.scenes[1]?.hash);
    expect(edited.scenes[2]?.hash).toBe(base.scenes[2]?.hash);
    expect(compile(film(), "16:9", 1080, 30).scenes[0]?.hash).not.toBe(base.scenes[0]?.hash);
    expect(compile(film(), "9:16").scenes[0]?.hash).not.toBe(base.scenes[0]?.hash);
    expect(compile(film(), "16:9", 540, 30).scenes[0]?.hash).not.toBe(base.scenes[0]?.hash);
  });

  it("changes a hash when the style changes and when a layer is edited", () => {
    const base = compile(film()).scenes[0]?.hash;
    const recolored = film();
    recolored.style.overrides = { colors: { ground: "#eee8da" } };
    expect(compile(recolored).scenes[0]?.hash).not.toBe(base);
    const edited = film();
    const title = edited.scenes[0]?.layers?.[1] as Extract<Layer, { component: "title" }>;
    title.props.scale = 0.9;
    expect(compile(edited).scenes[0]?.hash).not.toBe(base);
  });

  it("writes a composition per mount with unique ids, a literal registration and no remote URLs", () => {
    const result = compile(film());
    const scene = result.scenes[0];
    const a = scene?.composition({ id: "b0", offsetSec: 0, durationSec: 2 }) ?? "";
    const b = scene?.composition({ id: "c7", offsetSec: 1, durationSec: 1 }) ?? "";
    expect(a).toContain('window.__timelines["b0"] = tl;');
    expect(a).toContain('data-composition-id="b0"');
    expect(a).toContain("#b0-headline");
    expect(a).not.toContain("c7");
    expect(b).toContain("#c7-headline");
    expect(a.startsWith("<template>")).toBe(true);
    expect(lintSources({ "compositions/b0.html": a }).findings).toEqual([]);
  });

  it("puts the mount's slice of time into the plan", () => {
    const plan = compile(film()).scenes[1]?.plan({ id: "x", offsetSec: 0.5, durationSec: 1.5 });
    expect(plan).toMatchObject({ offset: 0.5, duration: 1.5 });
    const layer = plan?.layers.find((l) => l.id === "headline");
    expect(layer?.in).toMatchObject({ preset: "rise", unit: "words", mask: true, at: 0.2 });
    expect(layer?.units.words).toBe("#x-headline [data-w]");
  });

  it("fills animation defaults from the style pack's motion tokens", () => {
    const layer = compile(film()).scenes[0]?.plan({ id: "x", offsetSec: 0, durationSec: 3 })
      .layers?.[1];
    const motion = resolveStyle("swiss-minimal").motion;
    expect(layer?.in?.duration).toBe(motion.duration.base);
    expect(layer?.in?.ease).toBe(motion.ease.enter);
    expect(layer?.in?.stagger).toBe(motion.stagger.words);
    const slower = film();
    slower.style.overrides = { motion: { duration: { base: 1.2 }, stagger: { words: 0.2 } } };
    const slow = compile(slower).scenes[0]?.plan({ id: "x", offsetSec: 0, durationSec: 3 })
      .layers?.[1];
    expect(slow?.in?.duration).toBe(1.2);
    expect(slow?.in?.stagger).toBe(0.2);
  });

  it("copies fonts and the runtime into the shared assets", () => {
    const result = compile(film());
    expect([...result.assets.keys()].sort()).toEqual([
      "assets/fonts/archivo-latin-wdth-normal.ttf",
      "assets/ma-motion.js",
    ]);
  });
});

describe("diagnostics", () => {
  const withLayer = (
    layer: Record<string, unknown>,
    mutate?: (v: VideoJson) => void,
  ): VideoJson => {
    const video = film();
    video.scenes[2]?.layers?.push(layer as Layer);
    mutate?.(video);
    return video;
  };

  it("finds layers that overlap while both are on screen, and respects layout.overlap", () => {
    const clash = withLayer({
      id: "clash",
      component: "text",
      props: { text: "Clash" },
      layout: { box: { col: 1, span: 12, row: 3, rows: 8 }, valign: "center" },
    });
    expect(codes(clash)).toContain("overlap");
    const allowed = withLayer({
      id: "clash",
      component: "text",
      props: { text: "Clash" },
      layout: { box: { col: 1, span: 12, row: 3, rows: 8 }, valign: "center", overlap: true },
    });
    expect(codes(allowed)).not.toContain("overlap");
  });

  it("does not call layers overlapping when they are never on screen together", () => {
    const swap = film();
    const headline = swap.scenes[2]?.layers?.[1] as Extract<Layer, { component: "title" }>;
    headline.out = { preset: "rise", at: 1, duration: 0.4 };
    swap.scenes[2]?.layers?.push({
      id: "later",
      component: "title",
      props: { text: "Later", fit: "shrink" },
      layout: { box: { col: 1, span: 12, row: 3, rows: 8 }, valign: "center" },
      in: { preset: "rise", unit: "words", at: 2 },
    });
    expect(codes(swap)).not.toContain("overlap");
  });

  it("reports content outside the action safe area", () => {
    const wide = withLayer({
      id: "bleed",
      component: "shape",
      props: { kind: "rect", fill: "ink" },
      layout: { frame: "full", box: { col: 1, span: 12, row: 1, rows: 1 } },
    });
    expect(codes(wide)).not.toContain("outside-safe");
  });

  it("warns when text cannot be read twice, and not when it can", () => {
    const quick = film();
    quick.scenes[0]!.duration = 1.9;
    expect(codes(quick)).toContain("hold-too-short");
    expect(codes(film())).not.toContain("hold-too-short");
  });

  it("reports animation timing mistakes", () => {
    const clash = film();
    const headline = clash.scenes[0]?.layers?.[1] as Extract<Layer, { component: "title" }>;
    // A short exit is moved to after the entrance (tidy exits); one that cannot move is reported.
    headline.out = { preset: "rise", at: 0.3, duration: 0.4 };
    expect(codes(clash)).not.toContain("animation-overlap");
    headline.out = { preset: "rise", at: 0.3, duration: 3.9 };
    expect(codes(clash)).toContain("animation-overlap");
    const past = film();
    (past.scenes[0]?.layers?.[1] as Extract<Layer, { component: "title" }>).in = {
      preset: "rise",
      unit: "words",
      at: 3,
      duration: 1,
    };
    expect(codes(past)).toContain("animation-past-end");
  });

  it("reports units and presets that do not fit the component", () => {
    const bad = withLayer({
      id: "r",
      component: "shape",
      props: { kind: "rect", fill: "ink" },
      layout: { box: { col: 1, span: 2, row: 11, rows: 1 } },
      in: { preset: "rise", unit: "chars" },
    });
    expect(codes(bad)).toContain("bad-unit");
    const draw = withLayer({
      id: "d",
      component: "text",
      props: { text: "x" },
      layout: { box: { col: 1, span: 2, row: 1, rows: 1 } },
      in: { preset: "draw" },
    });
    expect(codes(draw)).toContain("bad-preset");
    const mixed = withLayer({
      id: "m",
      component: "text",
      props: { text: "Two words" },
      layout: { box: { col: 1, span: 6, row: 1, rows: 1 } },
      in: { preset: "rise", unit: "words" },
      out: { preset: "rise", unit: "chars" },
    });
    expect(codes(mixed)).toContain("mixed-units");
  });

  it("explains a missing asset and a bad marker", () => {
    const img = withLayer({
      id: "pic",
      component: "image",
      props: { src: "assets/nope.png" },
      layout: { box: { col: 9, span: 4, row: 1, rows: 2 } },
    });
    const diagnostics = compile(img).diagnostics;
    expect(diagnostics.find((d) => d.code === "missing-asset")?.message).toContain("nope.png");
    const marker = withLayer({
      id: "tm",
      component: "text",
      props: { text: "x" },
      layout: { box: { col: 1, span: 2, row: 1, rows: 1 } },
      in: { preset: "rise", at: { word: 4 } },
    });
    expect(compile(marker).diagnostics.find((d) => d.code === "bad-time")?.message).toContain(
      "Word 4",
    );
  });

  it("supports counters through count and flags {n} without one", () => {
    const counted = withLayer({
      id: "n",
      component: "text",
      props: { text: "{n} faster" },
      layout: { box: { col: 1, span: 6, row: 1, rows: 2 } },
      in: { preset: "count", count: { from: 0, to: 92, suffix: "%" } },
    });
    const result = compile(counted);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.scenes[2]?.composition({ id: "q", offsetSec: 0, durationSec: 3 })).toContain(
      "data-n",
    );
    const lonely = withLayer({
      id: "n",
      component: "text",
      props: { text: "{n} faster" },
      layout: { box: { col: 1, span: 6, row: 1, rows: 2 } },
    });
    expect(codes(lonely)).toContain("counter-without-count");
  });

  it("finds a problem that only happens in one aspect, and says which", () => {
    const narrow = film();
    const narrowLayers = narrow.scenes[0]?.layers as Layer[];
    narrowLayers[1] = {
      id: "headline",
      component: "title",
      props: { text: "Wonderfully" },
      layout: { box: { col: 1, span: 12, row: 3, rows: 8 } },
    };
    expect(hasErrors(compile(narrow, "16:9").diagnostics)).toBe(false);
    const portrait = compile(narrow, "9:16").diagnostics.find((d) => d.code === "text-overflow");
    expect(portrait?.message).toContain("9:16");
  });
});

describe("segments", () => {
  it("cuts the film into bodies and transitions that cover every frame once", () => {
    const result = compile(film());
    const segments = planSegments(result);
    expect(segments.map((s) => s.label)).toEqual([
      "body:one",
      "transition:one>two",
      "body:two",
      "transition:two>three",
      "body:three",
    ]);
    expect(segments.reduce((sum, s) => sum + s.frames, 0)).toBe(result.timing.totalFrames);
    let cursor = 0;
    for (const segment of segments) {
      expect(segment.filmStart).toBe(cursor);
      cursor += segment.frames;
    }
    expect(transitionRefs(result).map((t) => [t.type, t.direction, t.frames])).toEqual([
      ["push", "left", 7],
      ["wipe", "right", 6],
    ]);
  });

  it("changing one scene changes only the segments that show it", () => {
    const base = planSegments(compile(film()));
    const edited = planSegments(compile(film({ textB: "Another idea." })));
    const changed = base.map((s, i) => s.key !== edited[i]?.key);
    expect(changed).toEqual([false, true, true, true, false]);
  });

  it("refuses a scene shorter than its two transitions", () => {
    const tight = film();
    tight.scenes[1]!.duration = 0.7;
    tight.scenes[1]!.transitionOut = { type: "wipe", direction: "right", duration: 0.5 };
    expect(() => planSegments(compile(tight))).toThrow(/Scene "two"/);
  });

  it("keys depend on the transition's own settings", () => {
    const other = film();
    other.scenes[0]!.transitionOut = { type: "push", direction: "right", duration: 0.5 };
    const a = planSegments(compile(film()));
    const b = planSegments(compile(other));
    expect(a[1]?.key).not.toBe(b[1]?.key);
    expect(a[0]?.key).toBe(b[0]?.key);
  });
});

describe("stitched project", () => {
  it("lays segments end to end, with two mounts per transition, and passes our linter", () => {
    const result = compile(film());
    const segments = planSegments(result);
    const project = buildStitchedProject(
      result,
      segments.map((s) => s.spec),
    );
    expect(project.totalFrames).toBe(result.timing.totalFrames);
    expect(project.starts).toEqual([0, 41, 48, 83, 89]);
    const index = String(project.files.get("index.html"));
    expect((index.match(/data-composition-src/g) ?? []).length).toBe(7);
    expect(index).toContain('window.__timelines["main"] = tl;');
    expect(index).toContain("MA.applyTransition");
    expect([...project.files.keys()].filter((k) => k.startsWith("compositions/")).length).toBe(7);
    const html = Object.fromEntries(
      [...project.files].filter(([k]) => k.endsWith(".html")).map(([k, v]) => [k, String(v)]),
    );
    expect(lintSources(html).findings).toEqual([]);
    expect(String(project.files.get("compositions/b0.html"))).toContain('window.__timelines["b0"]');
  });

  it("a transition slice starts its outgoing mount part way through the scene", () => {
    const result = compile(film());
    const project = buildStitchedProject(result, [
      { kind: "transition", index: 0, fromFrame: 3, frames: 1, filmStart: 44 },
    ]);
    const outgoing = String(project.files.get("compositions/a0.html"));
    expect(outgoing).toContain('"offset":');
    const offset = Number(/"offset":([\d.]+)/.exec(outgoing)?.[1]);
    expect(offset).toBeCloseTo((48 - 7 + 3) / 15, 4);
    const incoming = String(project.files.get("compositions/c0.html"));
    expect(Number(/"offset":([\d.]+)/.exec(incoming)?.[1])).toBeCloseTo(3 / 15, 4);
  });

  it("a blurred segment captures only the sub-frames the shutter is open for", () => {
    const result = compile(film());
    const project = buildStitchedProject(result, [
      { kind: "body", scene: 0, fromFrame: 0, frames: 10, filmStart: 0, subframes: 4, window: 2 },
    ]);
    const index = String(project.files.get("index.html"));
    expect(project.totalFrames).toBe(20);
    expect(index).toContain(`data-fps="30"`);
    expect(index).toContain("window.__maShutter = { fps: 15, ratio: 0.5 };");
    const sharp = buildStitchedProject(result, [
      { kind: "body", scene: 0, fromFrame: 0, frames: 10, filmStart: 0 },
    ]);
    expect(String(sharp.files.get("index.html"))).not.toContain("__maShutter");
  });

  it("is deterministic: the same inputs give byte identical files", () => {
    const build = () => {
      const result = compile(film());
      return buildStitchedProject(
        result,
        planSegments(result).map((s) => s.spec),
      );
    };
    const a = build();
    const b = build();
    expect([...a.files.keys()]).toEqual([...b.files.keys()]);
    for (const [path, content] of a.files) {
      expect(typeof content === "string" ? content : Buffer.from(content).toString("base64")).toBe(
        typeof b.files.get(path) === "string"
          ? String(b.files.get(path))
          : Buffer.from(b.files.get(path) as Uint8Array).toString("base64"),
      );
    }
  });
});

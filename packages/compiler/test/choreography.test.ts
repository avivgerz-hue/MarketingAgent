import { principlesFromVector, springByOvershoot } from "@marketingagent/motion";
import { loadStylePack } from "@marketingagent/scenes";
import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { anchorDirection, buildMotion, compileFilm, flowOfTransition } from "../src/index.js";
import { noAssets } from "./fixtures.js";

const compile = (video: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9") =>
  compileFilm({ video, aspect, shortSide: 540, fps: 15, readAsset: noAssets });

const text = (id: string, role: "display" | "headline" | "body", row: number, extra = {}): Layer =>
  ({
    id,
    component: "text",
    props: { text: `Words in ${id}`, role },
    layout: { box: { col: 1, span: 12, row, rows: 2 } },
    in: { preset: "auto" },
    out: { preset: "auto" },
    ...extra,
  }) as Layer;

const sceneFilm = (layers: Layer[], pack = "swiss-minimal", extra = {}): VideoJson => ({
  schema: 1,
  meta: { id: "choreo", fps: 30, aspects: ["16:9"], seed: 1, genre: "product-launch" },
  style: { pack },
  scenes: [
    {
      id: "only",
      duration: 6,
      layers: [{ id: "bg", component: "background", props: {} } as Layer, ...layers],
      ...extra,
    },
  ],
});

const motionOf = (video: VideoJson) => buildMotion(compile(video)).scenes[0];

describe("choreographer", () => {
  const layers = [text("title", "display", 2), text("sub", "body", 5), text("note", "body", 8)];

  it("staggers entrances that were left without a time, hero first", () => {
    const scene = motionOf(sceneFilm(layers));
    const starts = ["title", "sub", "note"].map(
      (id) => scene?.layers.find((l) => l.id === id)?.animations.find((a) => a.slot === "in")?.at,
    );
    expect(starts[0]).toBeLessThan(starts[1] as number);
    expect(starts[1]).toBeLessThan(starts[2] as number);
    expect(scene?.choreography?.order).toBe("hero-first");
    expect(scene?.choreography?.hero).toBe("title");
  });

  it("builds up to the hero in an explainer's middle scenes", () => {
    const video = sceneFilm(layers);
    video.meta.genre = "explainer";
    const middle: VideoJson = {
      ...video,
      scenes: [
        { ...(video.scenes[0] as object), id: "a" },
        { ...(video.scenes[0] as object), id: "b" },
        { ...(video.scenes[0] as object), id: "c" },
      ] as VideoJson["scenes"],
    };
    const scene = buildMotion(compile(middle)).scenes[1];
    expect(scene?.choreography?.order).toBe("build-up");
    const at = (id: string) =>
      scene?.layers.find((l) => l.id === id)?.animations.find((a) => a.slot === "in")?.at ?? 0;
    expect(at("title")).toBeGreaterThan(at("sub"));
  });

  it("leaves explicit start times alone", () => {
    const fixed = layers.map((l) => ({ ...l, in: { preset: "auto", at: 0.5 } }) as Layer);
    const scene = motionOf(sceneFilm(fixed));
    for (const layer of scene?.layers.filter((l) => !l.background) ?? []) {
      expect(layer.animations.find((a) => a.slot === "in")?.at).toBe(0.5);
    }
    expect(scene?.choreography?.decisions ?? []).toEqual([]);
  });

  it("order off keeps everything at the authored default", () => {
    const scene = motionOf(sceneFilm(layers, "swiss-minimal", { choreography: { order: "off" } }));
    for (const layer of scene?.layers.filter((l) => !l.background) ?? []) {
      expect(layer.animations.find((a) => a.slot === "in")?.at).toBe(0);
    }
  });

  it("exits run in reverse order, shorter than the entrance, and end with the scene", () => {
    const scene = motionOf(sceneFilm(layers));
    const info = (id: string) => {
      const animations = scene?.layers.find((l) => l.id === id)?.animations ?? [];
      return {
        in: animations.find((a) => a.slot === "in"),
        out: animations.find((a) => a.slot === "out"),
      };
    };
    const a = info("title");
    const b = info("sub");
    const c = info("note");
    expect(c.out?.at ?? 0).toBeLessThan(b.out?.at ?? 0);
    expect(b.out?.at ?? 0).toBeLessThan(a.out?.at ?? 0);
    for (const x of [a, b, c]) {
      const ratio = (x.out?.duration ?? 0) / (x.in?.duration ?? 1);
      expect(ratio).toBeGreaterThan(0.55);
      expect(ratio).toBeLessThan(0.75);
    }
    expect(a.out?.finish ?? 0).toBeCloseTo(6, 1);
  });

  it("an exit never starts before its entrance has finished", () => {
    const scene = motionOf(sceneFilm(layers));
    for (const layer of scene?.layers.filter((l) => !l.background) ?? []) {
      const enter = layer.animations.find((a) => a.slot === "in");
      const leave = layer.animations.find((a) => a.slot === "out");
      expect(leave?.at ?? 99).toBeGreaterThanOrEqual((enter?.finish ?? 0) - 1e-6);
    }
  });

  it("children follow their parent by the pack's follow lag", () => {
    const kids = [text("title", "display", 2), text("sub", "body", 5, { parent: "title" })];
    const video = sceneFilm(kids, "cinematic-dark");
    const scene = motionOf(video);
    const at = (id: string) =>
      scene?.layers.find((l) => l.id === id)?.animations.find((a) => a.slot === "in")?.at ?? 0;
    const lag = principlesFromVector(loadStylePack("cinematic-dark").motion.vector).followLag;
    expect(at("sub") - at("title")).toBeCloseTo(lag, 2);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(motionOf(sceneFilm(layers)))).toBe(
      JSON.stringify(motionOf(sceneFilm(layers))),
    );
  });
});

describe("direction from the grid", () => {
  it("arrives from the side a layer is anchored to", () => {
    expect(anchorDirection({ col: 1, span: 4, row: 5, rows: 3 })?.direction).toBe("right");
    expect(anchorDirection({ col: 9, span: 4, row: 5, rows: 3 })?.direction).toBe("left");
    expect(anchorDirection({ col: 4, span: 6, row: 1, rows: 2 })?.direction).toBe("down");
    expect(anchorDirection({ col: 4, span: 6, row: 11, rows: 2 })?.direction).toBe("up");
    expect(anchorDirection({ col: 4, span: 6, row: 5, rows: 3 })).toBeUndefined();
  });

  it("slides take the anchor side and a cut keeps things travelling the same way", () => {
    const sliding = (id: string, col: number, row = 5): Layer =>
      ({
        id,
        component: "shape",
        props: { kind: "rect", fill: "accent" },
        layout: { box: { col, span: 3, row, rows: 3 } },
        in: { preset: "slide" },
      }) as Layer;
    const scene = motionOf(sceneFilm([sliding("left", 1), sliding("right", 10)]));
    const dir = (id: string) =>
      scene?.layers.find((l) => l.id === id)?.animations.find((a) => a.slot === "in")?.direction;
    expect(dir("left")).toBe("right");
    expect(dir("right")).toBe("left");
    expect(flowOfTransition({ type: "push", direction: "right" })).toBe("right");
    expect(flowOfTransition({ type: "dissolve" })).toBeUndefined();
  });
});

describe("pack motion vectors", () => {
  const packs = [
    "cinematic-dark",
    "editorial-serif",
    "flat-explainer",
    "neo-brutalist",
    "paper-cutout",
    "playful-cartoon",
    "retro-synthwave",
    "soft-gradient-saas",
    "swiss-minimal",
    "terminal-code",
    "whiteboard-sketch",
    "y2k-chrome",
  ];

  /** What the compiled film does, measured from motion.json of the same scene in every pack. */
  function measure(pack: string) {
    const video = sceneFilm(
      [
        text("a", "display", 1, { in: { preset: "auto", at: 0.2 } }),
        text("b", "headline", 4, { in: { preset: "auto", at: 0.2 } }),
        text("c", "body", 7, { in: { preset: "auto", at: 0.2 } }),
        {
          id: "list",
          component: "list",
          props: { items: ["One", "Two", "Three"] },
          layout: { box: { col: 1, span: 6, row: 9, rows: 3 } },
          in: { preset: "auto", at: 0.2 },
        } as Layer,
        {
          id: "dot",
          component: "shape",
          props: { kind: "ellipse", fill: "accent" },
          layout: { box: { col: 9, span: 3, row: 6, rows: 4 } },
          in: { preset: "auto", at: 0.2 },
        } as Layer,
      ],
      pack,
    );
    const motion = buildMotion(compile(video));
    const animations = (motion.scenes[0]?.layers ?? []).flatMap((l) =>
      l.animations.filter((a) => a.slot === "in"),
    );
    const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / (values.length || 1);
    return {
      duration: mean(animations.map((a) => a.duration)),
      stagger: mean(animations.filter((a) => a.stagger > 0).map((a) => a.stagger)),
      overshoot: mean(
        animations.map((a) => (a.overshoot ? springByOvershoot(a.overshoot).peak - 1 : 0)),
      ),
    };
  }

  it("every pack's mean duration, stagger and overshoot match its motion vector", () => {
    for (const pack of packs) {
      const vector = loadStylePack(pack).motion.vector;
      const expected = principlesFromVector(vector);
      const got = measure(pack);
      expect(got.duration, `${pack} duration`).toBeGreaterThan(expected.baseDuration * 0.55);
      expect(got.duration, `${pack} duration`).toBeLessThan(expected.baseDuration * 1.45);
      expect(got.stagger, `${pack} stagger`).toBeGreaterThan(expected.stagger * 0.5 - 0.01);
      expect(got.stagger, `${pack} stagger`).toBeLessThan(expected.stagger * 1.6 + 0.02);
      expect(got.overshoot, `${pack} overshoot`).toBeLessThan(expected.overshoot + 0.2);
    }
  });

  it("orders the packs the way their vectors do", () => {
    const rows = packs.map((pack) => ({
      pack,
      vector: loadStylePack(pack).motion.vector,
      got: measure(pack),
    }));
    const rank = (values: number[]) => {
      const order = [...values.keys()].sort(
        (a, b) => (values[a] as number) - (values[b] as number),
      );
      const out = new Array<number>(values.length);
      order.forEach((index, r) => {
        out[index] = r;
      });
      return out;
    };
    const spearman = (a: number[], b: number[]) => {
      const ra = rank(a);
      const rb = rank(b);
      const n = a.length;
      const d2 = ra.reduce((s, r, i) => s + (r - (rb[i] as number)) ** 2, 0);
      return 1 - (6 * d2) / (n * (n * n - 1));
    };
    expect(
      spearman(
        rows.map((r) => r.vector.energy),
        rows.map((r) => -r.got.duration),
      ),
    ).toBeGreaterThan(0.8);
    expect(
      spearman(
        rows.map((r) => r.vector.rhythm),
        rows.map((r) => r.got.stagger),
      ),
    ).toBeGreaterThan(0.8);
    expect(
      spearman(
        rows.map((r) => r.vector.bounce),
        rows.map((r) => r.got.overshoot),
      ),
    ).toBeGreaterThan(0.8);
  });

  it("no two packs share a vector, so the same scene moves twelve ways", () => {
    const keys = packs.map((p) => JSON.stringify(loadStylePack(p).motion.vector));
    expect(new Set(keys).size).toBe(packs.length);
  });

  it("only the loose, bouncy packs arc, squash and idle; the exact ones never do", () => {
    const swiss = principlesFromVector(loadStylePack("swiss-minimal").motion.vector);
    const cartoon = principlesFromVector(loadStylePack("playful-cartoon").motion.vector);
    expect([swiss.arc, swiss.secondary, swiss.squash]).toEqual([0, 0, 0]);
    expect(cartoon.arc).toBeGreaterThan(0.1);
    expect(cartoon.squash).toBeGreaterThan(0.1);
    expect(cartoon.secondary).toBeGreaterThan(3);
    expect(
      principlesFromVector(loadStylePack("cinematic-dark").motion.vector).handheld,
    ).toBeGreaterThan(0);
  });
});

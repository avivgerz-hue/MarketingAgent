import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  buildMotion,
  buildStitchedProject,
  compileFilm,
  hasErrors,
  planSegments,
  transitionRefs,
} from "../src/index.js";
import { noAssets } from "./fixtures.js";

const bg = { id: "bg", component: "background", props: {} } as Layer;

const card = (
  id: string,
  col: number,
  span: number,
  row: number,
  rows: number,
  fill: string,
  radius: number,
  key?: string,
) =>
  ({
    id,
    component: "shape",
    key,
    props: { kind: "rect", fill, radius },
    layout: { box: { col, span, row, rows } },
    in: { preset: "pop", at: 0.1 },
  }) as Layer;

const word = (id: string, text: string, key?: string) =>
  ({
    id,
    component: "title",
    key,
    props: { text, role: "headline" },
    layout: { box: { col: 2, span: 6, row: 2, rows: 2 } },
    in: { preset: "rise", at: 0.2 },
  }) as Layer;

function film(
  type: "magic-move" | "zoom-into" | "carry" = "magic-move",
  extra: Partial<Layer>[] = [],
): VideoJson {
  return {
    schema: 1,
    meta: { id: "continuity", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 4 },
    style: { pack: "soft-gradient-saas" },
    scenes: [
      {
        id: "a",
        duration: 3,
        layers: [bg, card("box", 2, 4, 5, 4, "accent", 0.5, "hero"), word("t", "Budget", "title")],
        transitionOut: { type, duration: 0.8, ...(type === "magic-move" ? {} : { key: "hero" }) },
      },
      {
        id: "b",
        duration: 3,
        layers: [
          bg,
          card("panel", 7, 5, 3, 8, "accent2", 0.1, "hero"),
          word("t2", "Budget", "title"),
          ...(extra as Layer[]),
        ],
      },
    ],
  };
}

const compile = (video: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9") =>
  compileFilm({ video, aspect, shortSide: 540, fps: 15, readAsset: noAssets });

describe("magic move", () => {
  it("compiles a carrier layer for every shared key, in every aspect", () => {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      const result = compile(film(), aspect);
      expect(hasErrors(result.diagnostics), aspect).toBe(false);
      expect(result.magic?.length).toBe(1);
      expect(result.magic?.[0]?.keys.sort()).toEqual(["hero", "title"]);
      const layers = result.magic?.[0]?.scene?.layers.map((l) => l.id).sort();
      expect(layers).toEqual(["box", "t"]);
    }
  });

  it("hides the originals while the carrier travels", () => {
    const result = compile(film());
    const a = result.scenes[0]?.plan({ id: "m", offsetSec: 0, durationSec: 3 });
    const b = result.scenes[1]?.plan({ id: "m", offsetSec: 0, durationSec: 3 });
    const hideA = a?.layers.find((l) => l.id === "box")?.during?.find((d) => d.preset === "fade");
    expect(hideA?.at).toBeCloseTo(3 - 0.8, 1);
    expect(hideA?.at).toBeLessThan(3 - 0.8);
    const hideB = b?.layers.find((l) => l.id === "panel");
    expect(hideB?.in).toBeUndefined();
    expect(hideB?.during?.find((d) => d.preset === "fade")?.at).toBeCloseTo(0.8, 1);
  });

  it("the carrier morphs from where the object is to where it is going", () => {
    const result = compile(film());
    const carrier = result.magic?.[0]?.scene;
    const plan = carrier?.plan({ id: "m", offsetSec: 0, durationSec: 0.8 });
    const morph = plan?.layers.find((l) => l.id === "box")?.during?.[0]?.morph;
    expect(morph).toBeDefined();
    const infoA = result.scenes[0]?.layers.find((l) => l.id === "box");
    const infoB = result.scenes[1]?.layers.find((l) => l.id === "panel");
    // Ends where the other scene's panel is, in size and in position.
    expect((infoA?.ink.w ?? 0) * (morph?.to.sx ?? 0)).toBeCloseTo(infoB?.ink.w ?? 0, -1);
    expect((infoA?.ink.h ?? 0) * (morph?.to.sy ?? 0)).toBeCloseTo(infoB?.ink.h ?? 0, -1);
    expect(morph?.fill?.[0]).not.toBe(morph?.fill?.[1]);
    expect(morph?.radius?.[0]).toBeGreaterThan(morph?.radius?.[1] ?? 99);
  });

  it("mounts the carrier above both scenes in the transition segment", () => {
    const result = compile(film());
    const refs = transitionRefs(result);
    expect(refs[0]?.magic?.scene).toBeDefined();
    const specs = planSegments(result).map((s) => s.spec);
    const project = buildStitchedProject(result, specs);
    const index = project.files.get("index.html") as string;
    const order = [...index.matchAll(/id="([acm]\d+)"/g)].map((m) => m[1]);
    expect(order.findIndex((id) => id?.startsWith("m"))).toBeGreaterThan(
      order.findIndex((id) => id?.startsWith("c")),
    );
  });

  it("the transition's cache key changes with the keyed layers", () => {
    const one = planSegments(compile(film())).find((s) => s.spec.kind === "transition");
    const other = planSegments(
      compile({
        ...film(),
        scenes: [
          film().scenes[0] as VideoJson["scenes"][number],
          {
            ...(film().scenes[1] as VideoJson["scenes"][number]),
            layers: [
              bg,
              card("panel", 2, 4, 4, 5, "accent2", 0.1, "hero"),
              word("t2", "Budget", "title"),
            ],
          },
        ],
      }),
    ).find((s) => s.spec.kind === "transition");
    expect(one?.key).not.toBe(other?.key);
  });

  it("refuses to morph a rectangle into an ellipse", () => {
    const video = film();
    const b = video.scenes[1] as VideoJson["scenes"][number];
    b.layers = [
      bg,
      {
        ...(card("panel", 7, 5, 3, 8, "accent2", 0.1, "hero") as Layer),
        props: { kind: "ellipse", fill: "accent2" },
      } as Layer,
      word("t2", "Budget", "title"),
    ];
    const codes = compile(video).diagnostics.map((d) => d.code);
    expect(codes).toContain("magic-shape-mismatch");
  });

  it("warns when the words differ, and when no key is shared", () => {
    const video = film();
    (video.scenes[1] as VideoJson["scenes"][number]).layers = [
      bg,
      card("panel", 7, 5, 3, 8, "accent2", 0.1, "hero"),
      word("t2", "Savings", "title"),
    ];
    expect(compile(video).diagnostics.map((d) => d.code)).toContain("magic-text-differs");
    const bare = film();
    (bare.scenes[1] as VideoJson["scenes"][number]).layers = [bg, word("t2", "Budget")];
    (bare.scenes[0] as VideoJson["scenes"][number]).layers = [bg, word("t", "Budget")];
    expect(compile(bare).diagnostics.map((d) => d.code)).toContain("magic-key-missing");
  });

  it("two layers may not share a key in one scene", () => {
    const video = film();
    (video.scenes[0] as VideoJson["scenes"][number]).layers = [
      bg,
      card("box", 2, 4, 5, 4, "accent", 0.5, "hero"),
      card("box2", 7, 3, 5, 4, "accent", 0.5, "hero"),
    ];
    expect(compile(video).diagnostics.map((d) => d.code)).toContain("key-duplicate");
  });

  it("is deterministic", () => {
    const hashes = (v: VideoJson) => planSegments(compile(v)).map((s) => s.key);
    expect(hashes(film())).toEqual(hashes(film()));
  });
});

describe("zoom into and carry", () => {
  it("zoom-into dives to the centre of the keyed layer", () => {
    const result = compile(film("zoom-into"));
    expect(hasErrors(result.diagnostics)).toBe(false);
    const magic = result.magic?.[0];
    const info = result.scenes[0]?.layers.find((l) => l.id === "box");
    expect(magic?.focus?.x).toBeGreaterThan(0);
    expect(magic?.focus?.x).toBeCloseTo((info?.ink.x ?? 0) + (info?.ink.w ?? 0) / 2, -2);
    const project = buildStitchedProject(
      result,
      planSegments(result).map((s) => s.spec),
    );
    expect(project.files.get("index.html")).toContain('"focus"');
  });

  it("zoom-into without a key is an error that says what to do", () => {
    const video = film("zoom-into");
    (video.scenes[0] as VideoJson["scenes"][number]).transitionOut = {
      type: "zoom-into",
      duration: 0.8,
    };
    const diagnostic = compile(video).diagnostics.find((d) => d.code === "zoom-key-missing");
    expect(diagnostic?.fix).toMatch(/key/);
  });

  it("carry sweeps a shape across the frame and reveals up to its centre", () => {
    const result = compile(film("carry"));
    expect(hasErrors(result.diagnostics)).toBe(false);
    const magic = result.magic?.[0];
    expect(magic?.edge?.to).toBeGreaterThan(960 / 2);
    const plan = magic?.scene?.plan({ id: "m", offsetSec: 0, durationSec: 0.8 });
    const morph = plan?.layers[0]?.during?.[0]?.morph;
    expect(morph?.from.cx).not.toBe(morph?.to.cx);
    expect(morph?.from.cy).toBe(0);
  });

  it("motion.json says which transitions are built around an object", () => {
    const motion = buildMotion(compile(film()));
    expect(motion.transitions[0]?.type).toBe("magic-move");
  });
});

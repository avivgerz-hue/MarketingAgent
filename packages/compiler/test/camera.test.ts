import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { compileFilm, hasErrors } from "../src/index.js";
import { noAssets } from "./fixtures.js";

const layer = (id: string, depth: number, row: number): Layer =>
  ({
    id,
    component: "shape",
    depth,
    props: { kind: "ellipse", fill: "accent" },
    layout: { box: { col: 2 + row, span: 3, row, rows: 3 } },
    in: { preset: "pop", at: 0.1 },
  }) as Layer;

const film = (pack: string, camera?: Record<string, unknown>): VideoJson => ({
  schema: 1,
  meta: { id: "cam", fps: 30, aspects: ["16:9"], seed: 2 },
  style: { pack },
  scenes: [
    {
      id: "a",
      duration: 4,
      layers: [
        { id: "bg", component: "background", props: {} } as Layer,
        layer("far", -0.8, 1),
        layer("mid", 0, 5),
        layer("near", 0.8, 8),
      ],
      ...(camera ? { camera: camera as never } : {}),
    },
  ],
});

const plan = (video: VideoJson) => {
  const compiled = compileFilm({
    video,
    aspect: "16:9",
    shortSide: 540,
    fps: 15,
    readAsset: noAssets,
  });
  expect(hasErrors(compiled.diagnostics)).toBe(false);
  return compiled.scenes[0]?.plan({ id: "m", offsetSec: 0, durationSec: 4 }).camera;
};

describe("camera", () => {
  it("builds a multiplane camera: each depth follows the move by its own share", () => {
    const camera = plan(
      film("soft-gradient-saas", { moves: [{ at: 0, duration: 4, to: { x: 0.1, zoom: 1.2 } }] }),
    );
    const factors = Object.fromEntries((camera?.layers ?? []).map((l) => [l.depth, l.factor]));
    expect(factors["-0.8"]).toBeLessThan(1);
    expect(factors["0.8"]).toBeGreaterThan(1);
  });

  it("the cinematic pack shakes by default and the exact packs do not", () => {
    expect(plan(film("cinematic-dark"))?.handheld?.amount).toBeGreaterThan(0);
    expect(
      plan(film("swiss-minimal", { moves: [{ at: 0, duration: 4, to: { zoom: 1.1 } }] }))?.handheld,
    ).toBeUndefined();
  });

  it("handheld can be asked for, set, or switched off per scene", () => {
    const moves = [{ at: 0, duration: 4, to: { zoom: 1.1 } }];
    expect(
      plan(film("swiss-minimal", { moves, handheld: true }))?.handheld?.amount,
    ).toBeGreaterThan(0);
    expect(plan(film("swiss-minimal", { moves, handheld: 0.01 }))?.handheld?.amount).toBe(0.01);
    expect(plan(film("cinematic-dark", { moves, handheld: false }))?.handheld).toBeUndefined();
  });

  it("the shake is seeded: the same film gives the same seed", () => {
    const a = plan(film("cinematic-dark"))?.handheld?.seed;
    expect(plan(film("cinematic-dark"))?.handheld?.seed).toBe(a);
  });

  it("a focus pull and a whip blur reach the plan, scaled to the canvas", () => {
    const camera = plan(
      film("soft-gradient-saas", {
        moves: [{ at: 1, duration: 0.5, to: { x: 0.3 } }],
        whip: 40,
        focus: { start: -0.8, maxBlur: 20, pulls: [{ at: 1, duration: 1, depth: 0.8 }] },
      }),
    );
    expect(camera?.whip).toBeCloseTo(40 * 0.5, 5);
    expect(camera?.focus?.maxBlur).toBeCloseTo(10, 5);
    expect(camera?.focus?.start).toBe(-0.8);
    expect(camera?.focus?.moves[0]?.depth).toBe(0.8);
  });

  it("a focus pull alone is a camera", () => {
    const camera = plan(
      film("swiss-minimal", { focus: { pulls: [{ at: 0.5, duration: 1, depth: -0.8 }] } }),
    );
    expect(camera?.focus).toBeDefined();
    expect(camera?.moves).toEqual([]);
  });
});

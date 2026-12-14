import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  buildStitchedProject,
  compileFilm,
  type SegmentSpec,
  transitionRefs,
} from "../src/index.js";
import { noAssets } from "./fixtures.js";

const bg = { id: "bg", component: "background", props: {} } as Layer;
const title = (id: string, text: string) =>
  ({
    id,
    component: "title",
    props: { text, role: "headline" },
    layout: { box: { col: 2, span: 8, row: 3, rows: 3 } },
    in: { preset: "rise", at: 0.2 },
  }) as Layer;

function film(type: "light-sweep" | "flash"): VideoJson {
  return {
    schema: 1,
    meta: { id: "overlay", fps: 30, aspects: ["16:9"], seed: 3 },
    style: { pack: "soft-gradient-saas" },
    scenes: [
      {
        id: "a",
        duration: 3,
        layers: [bg, title("t", "First")],
        transitionOut: { type, duration: 0.8 },
      },
      { id: "b", duration: 3, layers: [bg, title("u", "Second")] },
    ],
  };
}

describe("a one frame slice of an overlay transition", () => {
  for (const type of ["light-sweep", "flash"] as const) {
    it(`${type}: the overlay is on screen only for its own segment`, () => {
      const result = compileFilm({
        video: film(type),
        aspect: "16:9",
        shortSide: 540,
        fps: 15,
        readAsset: noAssets,
      });
      const ref = transitionRefs(result)[0];
      expect(ref).toBeDefined();
      const mid = Math.floor((ref?.frames ?? 2) / 2);
      const specs: SegmentSpec[] = [
        {
          kind: "transition",
          index: 0,
          fromFrame: mid,
          frames: 1,
          filmStart: (ref?.filmStart ?? 0) + mid,
          subframes: 1,
          window: 1,
        },
        {
          kind: "body",
          scene: 1,
          fromFrame: 10,
          frames: 1,
          filmStart: (result.scenes[1]?.timing.startFrame ?? 0) + 10,
          subframes: 1,
          window: 1,
        },
      ];
      const index = buildStitchedProject(result, specs).files.get("index.html") as string;
      const overlay = index.match(/<div id="o0"[^>]*>/)?.[0] ?? "";
      expect(overlay).toContain("data-start=");
      expect(overlay).toContain("data-duration=");
      expect(overlay).toContain('data-start="0"');
    });
  }
});

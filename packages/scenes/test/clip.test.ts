import type { Layer } from "@marketingagent/schema";
import { LayerSchema } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  type BuildContext,
  buildLayer,
  canvasFor,
  resolveLayout,
  resolveStyle,
} from "../src/index.js";

const style = resolveStyle("swiss-minimal");

const clip = (props: Record<string, unknown>): Layer =>
  LayerSchema.parse({
    id: "c",
    component: "clip",
    props: { dir: "assets/clips/a/", count: 3, fps: 10, ...props },
  });

function ctxFor(layer: Layer): BuildContext {
  const canvas = canvasFor("16:9", 1080);
  return {
    canvas,
    style,
    sceneId: "s",
    layerId: layer.id,
    ns: "s",
    layout: resolveLayout(layer.layout, canvas, style),
    needs: { words: false, chars: false, fixed: false },
    asset: (src) => `/p/${src}`,
  };
}

describe("clip", () => {
  it("is a strict layer: an unknown prop, too few frames or a bad fps is refused", () => {
    expect(
      LayerSchema.safeParse({
        id: "c",
        component: "clip",
        props: { dir: "a", count: 3, fps: 10, x: 1 },
      }).success,
    ).toBe(false);
    expect(
      LayerSchema.safeParse({ id: "c", component: "clip", props: { dir: "a", count: 1, fps: 10 } })
        .success,
    ).toBe(false);
    expect(
      LayerSchema.safeParse({ id: "c", component: "clip", props: { dir: "a", count: 3, fps: 0 } })
        .success,
    ).toBe(false);
  });

  it("makes one element per frame, numbered from 0001, each shown for one frame step", () => {
    const layer = clip({});
    const built = buildLayer(layer, ctxFor(layer));
    const html = built.html;
    expect(html.match(/background-image/g)).toHaveLength(3);
    for (const n of ["0001", "0002", "0003"]) expect(html).toContain(`/p/assets/clips/a/${n}.jpg`);
    expect(html).not.toContain("clips/a//");
    expect(html).toContain("overflow:hidden");
    expect(built.readWords).toBe(0);
  });

  it("is a pure function of its props", () => {
    const layer = clip({ fit: "contain", radius: 0.1 });
    expect(buildLayer(layer, ctxFor(layer)).html).toBe(buildLayer(layer, ctxFor(layer)).html);
  });
});

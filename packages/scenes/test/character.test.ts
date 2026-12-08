import { EXPRESSIONS, GESTURE_NAMES, POSE_NAMES } from "@marketingagent/motion";
import {
  CHARACTER_EXPRESSIONS,
  CHARACTER_GESTURES,
  CHARACTER_IDS,
  CHARACTER_POSES,
  type Layer,
} from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  type BuildContext,
  buildLayer,
  CHARACTER_ORDER,
  CHARACTERS,
  canvasFor,
  resolveLayout,
  resolveStyle,
  speechVisemes,
} from "../src/index.js";

const layer = (props: Record<string, unknown>): Layer =>
  ({
    id: "who",
    component: "character",
    props: { character: "mo", ...props },
    layout: { box: { col: 1, span: 6, row: 1, rows: 12 } },
  }) as Layer;

function ctxFor(
  l: Layer,
  pack = "flat-explainer",
  extra: Partial<BuildContext> = {},
): BuildContext {
  const style = resolveStyle(pack);
  const canvas = canvasFor("16:9", 1080);
  return {
    canvas,
    style,
    sceneId: "s",
    layerId: l.id,
    ns: "s",
    layout: resolveLayout(l.layout, canvas, style),
    needs: { words: false, chars: false, fixed: false },
    asset: (src) => `assets/${src}`,
    ...extra,
  };
}

describe("character vocabulary", () => {
  it("matches the rig", () => {
    expect([...CHARACTER_POSES].sort()).toEqual([...POSE_NAMES].sort());
    expect([...CHARACTER_GESTURES].sort()).toEqual([...GESTURE_NAMES].sort());
    expect([...CHARACTER_EXPRESSIONS].sort()).toEqual([...EXPRESSIONS].sort());
    expect([...CHARACTER_IDS].sort()).toEqual([...CHARACTER_ORDER].sort());
  });

  it("has six original characters with their own look", () => {
    expect(CHARACTER_ORDER.length).toBeGreaterThanOrEqual(6);
    const looks = new Set(
      Object.values(CHARACTERS).map((c) => `${c.hairStyle}|${c.skin}|${c.build.w}|${c.glasses}`),
    );
    expect(looks.size).toBe(CHARACTER_ORDER.length);
  });
});

describe("character component", () => {
  it("draws every bone the rig moves", () => {
    for (const id of CHARACTER_IDS) {
      const l = layer({ character: id });
      const built = buildLayer(l, ctxFor(l));
      expect(built.diagnostics).toEqual([]);
      for (const bone of [
        "lean",
        "head",
        "armL",
        "armR",
        "elbowL",
        "elbowR",
        "thighL",
        "thighR",
        "kneeL",
        "kneeR",
      ]) {
        expect(built.html, `${id} ${bone}`).toContain(`data-bone="${bone}"`);
      }
      expect(built.html).toContain('data-face="mouth"');
      expect(built.html).toContain("data-rig=");
    }
  });

  it("is restyled by the pack: the clothes take the pack's colors", () => {
    const l = layer({});
    const a = buildLayer(l, ctxFor(l, "flat-explainer")).html;
    const b = buildLayer(l, ctxFor(l, "cinematic-dark")).html;
    expect(a).not.toEqual(b);
    expect(a).toContain(resolveStyle("flat-explainer").colors.accent);
    expect(b).toContain(resolveStyle("cinematic-dark").colors.accent);
  });

  it("stores the performance, so the same scene is the same frames", () => {
    const l = layer({ actions: [{ at: 1, gesture: "wave" }], expression: "happy", seed: 9 });
    const one = buildLayer(l, ctxFor(l)).html;
    const two = buildLayer(l, ctxFor(l)).html;
    expect(one).toEqual(two);
    expect(one).toContain("&quot;seed&quot;:9");
    expect(one).toContain("wave");
  });

  it("warns when the speaker has no voice line", () => {
    const l = layer({ speaks: "nobody" });
    expect(buildLayer(l, ctxFor(l)).diagnostics.map((d) => d.code)).toContain("no-speech");
  });

  it("makes scene local mouth keys from film phonemes", () => {
    const keys = speechVisemes(
      {
        filmStart: 10,
        fps: 30,
        speech: {
          ann: [
            ["h", 10.5, 10.58],
            ["a", 10.58, 10.8],
            ["m", 10.8, 10.9],
          ],
          bob: [["o", 10.2, 10.4]],
        },
      },
      "ann",
      4,
    );
    expect(keys.length).toBeGreaterThan(0);
    expect(keys[0]?.[0]).toBeGreaterThanOrEqual(0);
    expect(keys[0]?.[0]).toBeLessThan(0.5);
    expect(keys.some(([, v]) => v === "mbp")).toBe(true);
    expect(speechVisemes({ filmStart: 0, fps: 30, speech: {} }, "ann", 4)).toEqual([]);
  });
});

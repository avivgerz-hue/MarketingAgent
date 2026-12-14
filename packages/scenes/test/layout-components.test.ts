import type { Layer } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  type BuildContext,
  buildLayer,
  canvasFor,
  contains,
  frameRect,
  gridRect,
  iconNames,
  intersection,
  resolveLayout,
  resolveStyle,
} from "../src/index.js";

const style = resolveStyle("swiss-minimal");

function ctxFor(
  aspect: "16:9" | "9:16" | "1:1",
  layer: Layer,
  needs: Partial<BuildContext["needs"]> = {},
  short = 1080,
): BuildContext {
  const canvas = canvasFor(aspect, short);
  return {
    canvas,
    style,
    sceneId: "s",
    layerId: layer.id,
    ns: "s",
    layout: resolveLayout(layer.layout, canvas, style),
    needs: { words: false, chars: false, fixed: false, ...needs },
    asset: (src) => `assets/${src}`,
  };
}

const text = (props: Record<string, unknown>, layout?: Layer["layout"]): Layer =>
  ({
    id: "t",
    component: "text",
    props: { text: "x", ...props },
    ...(layout ? { layout } : {}),
  }) as Layer;

describe("canvas and grid", () => {
  it("makes the three shapes at any short side, with even sizes", () => {
    expect(canvasFor("16:9", 1080)).toMatchObject({ width: 1920, height: 1080, unit: 1 });
    expect(canvasFor("9:16", 1080)).toMatchObject({ width: 1080, height: 1920 });
    expect(canvasFor("1:1", 540)).toMatchObject({ width: 540, height: 540, unit: 0.5 });
    expect(canvasFor("16:9", 540)).toMatchObject({ width: 960, height: 540 });
    expect(canvasFor("16:9", 2160)).toMatchObject({ width: 3840, height: 2160, unit: 2 });
    expect(canvasFor("9:16", 540)).toMatchObject({ width: 540, height: 960 });
  });

  it("insets the safe frames symmetrically", () => {
    const canvas = canvasFor("16:9", 1080);
    const full = frameRect(canvas, "full", style);
    expect(full).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    const action = frameRect(canvas, "action", style);
    const title = frameRect(canvas, "title", style);
    expect(contains(full, action)).toBe(true);
    expect(contains(action, title)).toBe(true);
    expect(title.x).toBeCloseTo(canvas.width - (title.x + title.w), 5);
    expect(title.y).toBeCloseTo(canvas.height - (title.y + title.h), 5);
    expect(title.w).toBeLessThan(1920 * 0.8);
  });

  it("the social frame is the area clear of TikTok, Reels and Shorts overlays in 9:16", () => {
    const canvas = canvasFor("9:16", 1080);
    const social = frameRect(canvas, "social", style);
    // Clear areas as shares of the frame: TikTok, Reels, Shorts. The social frame is their intersection.
    const zones = [
      { top: 160 / 1280, bottom: 840 / 1280, left: 80 / 720, right: 520 / 720 },
      { top: 0.14, bottom: 0.65, left: 0.06, right: 0.94 },
      { top: 288 / 1920, bottom: 1248 / 1920, left: 48 / 1080, right: 888 / 1080 },
    ];
    const top = Math.max(...zones.map((z) => z.top)) * canvas.height;
    const bottom = Math.min(...zones.map((z) => z.bottom)) * canvas.height;
    expect(social.y).toBeGreaterThanOrEqual(top);
    expect(social.y - top).toBeLessThan(20);
    expect(social.y + social.h).toBeLessThanOrEqual(bottom + 20);
    expect(social.x).toBeGreaterThanOrEqual(zones[2]!.left * canvas.width);
    expect(social.x + social.w).toBeLessThanOrEqual(zones[0]!.right * canvas.width + 0.5);
    expect(contains(frameRect(canvas, "title", style), social)).toBe(true);
    // On other shapes it falls back to the title frame.
    expect(frameRect(canvasFor("16:9", 1080), "social", style)).toEqual(
      frameRect(canvasFor("16:9", 1080), "title", style),
    );
  });

  it("tiles the grid with exact gutters and spans", () => {
    const frame = { x: 100, y: 50, w: 1200, h: 600 };
    const whole = gridRect(frame, { col: 1, span: 12, row: 1, rows: 12 }, 20);
    expect(whole).toEqual(frame);
    const left = gridRect(frame, { col: 1, span: 6, row: 1, rows: 12 }, 20);
    const right = gridRect(frame, { col: 7, span: 6, row: 1, rows: 12 }, 20);
    expect(left.w).toBeCloseTo(right.w, 5);
    expect(right.x - (left.x + left.w)).toBeCloseTo(20, 5);
    expect(right.x + right.w).toBeCloseTo(frame.x + frame.w, 5);
    const clipped = gridRect(frame, { col: 11, span: 6, row: 1, rows: 1 }, 20);
    expect(clipped.x + clipped.w).toBeCloseTo(frame.x + frame.w, 5);
  });

  it("applies per aspect overrides on top of the base layout", () => {
    const canvas = canvasFor("9:16", 1080);
    const layout = {
      box: { col: 1, span: 6, row: 2, rows: 4 },
      at: { "9:16": { box: { span: 12, rows: 6 }, valign: "end" as const } },
    };
    const resolved = resolveLayout(layout, canvas, style);
    expect(resolved.box).toEqual({ col: 1, span: 12, row: 2, rows: 6 });
    expect(resolved.valign).toBe("end");
    const landscape = resolveLayout(layout, canvasFor("16:9", 1080), style);
    expect(landscape.box).toEqual({ col: 1, span: 6, row: 2, rows: 4 });
  });

  it("scales every length with the canvas so draft and master match proportionally", () => {
    const small = resolveLayout(undefined, canvasFor("16:9", 540), style).rect;
    const big = resolveLayout(undefined, canvasFor("16:9", 1080), style).rect;
    expect(big.w / small.w).toBeCloseTo(2, 5);
    expect(big.x / small.x).toBeCloseTo(2, 5);
  });

  it("finds intersections", () => {
    expect(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toEqual({
      x: 5,
      y: 5,
      w: 5,
      h: 5,
    });
    expect(
      intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }),
    ).toBeUndefined();
  });
});

describe("text component", () => {
  it("keeps its ink inside its box and inside the safe frame", () => {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      const layer = text(
        { text: "Say it.", role: "display" },
        { box: { col: 1, span: 12, row: 4, rows: 4 }, valign: "center" },
      );
      const ctx = ctxFor(aspect, layer);
      const built = buildLayer(layer, ctx);
      expect(built.diagnostics).toEqual([]);
      expect(contains(ctx.layout.rect, built.ink, 1)).toBe(true);
      expect(contains(frameRect(ctx.canvas, "title", style), built.ink, 1)).toBe(true);
    }
  });

  it("anchors the optical edges: cap top at the top of the box, baseline at the bottom", () => {
    const box = { col: 1, span: 12, row: 3, rows: 6 };
    const top = buildLayer(
      text({ text: "Hxg" }, { box, valign: "start" }),
      ctxFor("16:9", text({ text: "Hxg" }, { box, valign: "start" })),
    );
    const rect = resolveLayout({ box }, canvasFor("16:9", 1080), style).rect;
    expect(top.ink.y).toBeCloseTo(rect.y, 1);
    const endLayer = text({ text: "Hxg" }, { box, valign: "end" });
    const end = buildLayer(endLayer, ctxFor("16:9", endLayer));
    const baseline = end.ink.y + end.ink.h - 0.22 * 40 * 1; // ink bottom minus descender allowance at body size
    expect(Math.abs(baseline - (rect.y + rect.h))).toBeLessThan(2);
    const centerLayer = text({ text: "Hxg" }, { box, valign: "center" });
    const centered = buildLayer(centerLayer, ctxFor("16:9", centerLayer));
    expect(centered.ink.y).toBeGreaterThan(top.ink.y);
    expect(centered.ink.y).toBeLessThan(end.ink.y);
  });

  it("anchors horizontally by align and keeps text alignment consistent", () => {
    const base = { box: { col: 1, span: 12, row: 1, rows: 3 } };
    const start = buildLayer(
      text({ text: "Hi" }, { ...base, align: "start" }),
      ctxFor("16:9", text({ text: "Hi" }, { ...base, align: "start" })),
    );
    const end = buildLayer(
      text({ text: "Hi" }, { ...base, align: "end" }),
      ctxFor("16:9", text({ text: "Hi" }, { ...base, align: "end" })),
    );
    const rect = resolveLayout(base, canvasFor("16:9", 1080), style).rect;
    expect(start.ink.x).toBeCloseTo(rect.x, 1);
    expect(end.ink.x + end.ink.w).toBeCloseTo(rect.x + rect.w, 1);
  });

  it("reports an overflow with the aspect and a fix", () => {
    const layer = text(
      { text: "Extraordinarily", role: "display" },
      { box: { col: 1, span: 3, row: 1, rows: 3 } },
    );
    const built = buildLayer(layer, ctxFor("9:16", layer));
    const error = built.diagnostics.find((d) => d.code === "text-overflow");
    expect(error?.severity).toBe("error");
    expect(error?.message).toContain("9:16");
    expect(error?.fix).toContain("layout.at");
  });

  it("shrinks when asked and leaves a warning", () => {
    const layer = text(
      { text: "Everything fits", role: "display", fit: "shrink" },
      { box: { col: 1, span: 4, row: 1, rows: 9 } },
    );
    const built = buildLayer(layer, ctxFor("16:9", layer));
    expect(built.diagnostics.map((d) => d.code)).toEqual(["text-shrunk"]);
  });

  it("emits lines always, words and chars on request, and wrappers only for the masked unit", () => {
    const layer = text({ text: "Say it." });
    const plain = buildLayer(layer, ctxFor("16:9", layer));
    expect(plain.html).toContain("data-l");
    expect(plain.html).toContain("data-w");
    expect(plain.html).not.toContain("data-c");
    expect(plain.html).not.toContain('class="mk"');
    const words = buildLayer(layer, ctxFor("16:9", layer, { words: true, maskUnit: "words" }));
    expect(words.html).toContain("data-w");
    expect((words.html.match(/class="mk"/g) ?? []).length).toBe(2);
    const chars = buildLayer(
      layer,
      ctxFor("16:9", layer, { words: true, chars: true, maskUnit: "chars" }),
    );
    expect((chars.html.match(/data-c/g) ?? []).length).toBe(6);
    expect((chars.html.match(/class="mk"/g) ?? []).length).toBe(6);
    const lines = buildLayer(layer, ctxFor("16:9", layer, { maskUnit: "lines" }));
    expect((lines.html.match(/class="mk"/g) ?? []).length).toBe(1);
  });

  it("uses emphasis color for **marked** words and token colors elsewhere", () => {
    const layer = text({ text: "Make it **move**", color: "ink" });
    const built = buildLayer(layer, ctxFor("16:9", layer, { words: true }));
    expect(built.html).toContain(`color:${style.colors.accent}`);
    expect(built.html).toContain(`color:${style.colors.ink}`);
  });

  it("colors a single character without animating it separately", () => {
    const layer = text({ text: "it**.**", color: "ink" });
    const built = buildLayer(layer, ctxFor("16:9", layer));
    expect(built.html).toContain(`color:${style.colors.accent}`);
    expect(built.html).not.toContain("data-c");
    expect((built.html.match(/class="ch"/g) ?? []).length).toBe(3);
  });

  it("is deterministic and escapes markup", () => {
    const layer = text({ text: "<b>&</b>" });
    const a = buildLayer(layer, ctxFor("16:9", layer));
    const b = buildLayer(layer, ctxFor("16:9", layer));
    expect(a.html).toBe(b.html);
    expect(a.html).not.toContain("<b>");
    expect(a.html).toContain("&lt;b&gt;");
  });

  it("requires a count animation when the text has {n}", () => {
    const layer = text({ text: "{n}%" });
    expect(buildLayer(layer, ctxFor("16:9", layer)).diagnostics[0]?.code).toBe(
      "counter-without-count",
    );
    const withCount = buildLayer(layer, { ...ctxFor("16:9", layer), counterText: "92" });
    expect(withCount.diagnostics).toEqual([]);
    expect(withCount.html).toContain("data-n");
  });

  it("title defaults to display, text to body", () => {
    const t = buildLayer(
      { id: "t", component: "title", props: { text: "Big" } } as Layer,
      ctxFor("16:9", { id: "t", component: "title", props: { text: "Big" } } as Layer),
    );
    const b = buildLayer(text({ text: "Big" }), ctxFor("16:9", text({ text: "Big" })));
    expect(t.ink.h).toBeGreaterThan(b.ink.h * 2);
  });
});

describe("other components", () => {
  it("lists stack their items inside the box and report overflow", () => {
    const layer = {
      id: "l",
      component: "list",
      props: { items: ["One", "Two", "Three"], marker: "number" },
      layout: { box: { col: 1, span: 8, row: 3, rows: 6 } },
    } as Layer;
    const ctx = ctxFor("16:9", layer, { maskUnit: "items" });
    const built = buildLayer(layer, ctx);
    expect(built.diagnostics).toEqual([]);
    expect((built.html.match(/data-i/g) ?? []).length).toBe(3);
    expect((built.html.match(/class="mk"/g) ?? []).length).toBe(3);
    expect(contains(ctx.layout.rect, built.ink, 1)).toBe(true);
    const tight = { ...layer, layout: { box: { col: 1, span: 8, row: 3, rows: 1 } } } as Layer;
    expect(buildLayer(tight, ctxFor("16:9", tight)).diagnostics.map((d) => d.code)).toContain(
      "text-overflow",
    );
  });

  it("shapes fill their box, lines sit on the chosen edge, paths keep their proportions", () => {
    const rect = {
      id: "r",
      component: "shape",
      props: { kind: "rect", fill: "accent", radius: 1 },
      layout: { box: { col: 1, span: 4, row: 1, rows: 2 } },
    } as Layer;
    const built = buildLayer(rect, ctxFor("16:9", rect));
    expect(built.html).toContain("<rect");
    expect(built.html).toContain('pathLength="1"');
    expect(built.units.paths).toBe("#s-r [data-p]");
    const rule = {
      id: "rule",
      component: "shape",
      props: { kind: "line", stroke: "ink", strokeWidth: 8 },
      layout: { box: { col: 1, span: 12, row: 6, rows: 1 }, valign: "end" },
    } as Layer;
    const line = buildLayer(rule, ctxFor("16:9", rule));
    expect(line.ink.h).toBe(8);
    expect(line.ink.y + line.ink.h).toBeCloseTo(line.box.y + line.box.h, 1);
    const invisible = { id: "n", component: "shape", props: { kind: "rect" } } as Layer;
    expect(buildLayer(invisible, ctxFor("16:9", invisible)).diagnostics[0]?.code).toBe(
      "invisible-shape",
    );
  });

  it("icons come from the bundled set and report unknown names with the list", () => {
    expect(iconNames()).toContain("arrow-right");
    const ok = {
      id: "i",
      component: "icon",
      props: { name: "arrow-right" },
      layout: { box: { col: 1, span: 2, row: 1, rows: 2 } },
    } as Layer;
    const built = buildLayer(ok, ctxFor("16:9", ok));
    expect(built.html).toContain("<path");
    expect(built.diagnostics).toEqual([]);
    expect(built.ink.w).toBe(built.ink.h);
    const bad = { id: "i", component: "icon", props: { name: "nope" } } as Layer;
    const error = buildLayer(bad, ctxFor("16:9", bad)).diagnostics[0];
    expect(error?.code).toBe("unknown-icon");
    expect(error?.fix).toContain("arrow-right");
  });

  it("images use the project asset path and background covers the canvas", () => {
    const img = { id: "p", component: "image", props: { src: "photo.png", radius: 0.1 } } as Layer;
    expect(buildLayer(img, ctxFor("16:9", img)).html).toContain("url('assets/photo.png')");
    const bg = { id: "bg", component: "background", props: {} } as Layer;
    const built = buildLayer(bg, ctxFor("9:16", bg));
    expect(built.ink).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(built.html).toContain(style.colors.ground);
    const duo = buildLayer(
      { id: "bg", component: "background", props: { kind: "duotone", to: "surface" } } as Layer,
      ctxFor("16:9", bg),
    );
    expect(duo.html).toContain("radial-gradient");
  });
});

describe("the horizon floor", () => {
  const synth = resolveStyle("retro-synthwave");
  const bg = { id: "bg", component: "background", props: {} } as Layer;
  const build = (aspect: "16:9" | "9:16") => {
    const base = ctxFor(aspect, bg);
    return buildLayer(bg, { ...base, style: synth }).html;
  };

  it("fades out before the platform's bottom band in a tall frame only", () => {
    expect(build("9:16")).toContain("mask-image:linear-gradient(180deg");
    expect(build("16:9")).not.toContain("mask-image:linear-gradient(180deg");
  });
});

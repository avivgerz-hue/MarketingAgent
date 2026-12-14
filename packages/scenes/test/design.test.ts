import type { Layer } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  adaptToBrand,
  type BuildContext,
  buildLayer,
  canvasFor,
  classifyColors,
  colorsFromPixels,
  colorsFromSvg,
  contrastRatio,
  ensureContrast,
  findFont,
  flattenPath,
  fontCss,
  fontFaceRule,
  hexToOklch,
  layoutText,
  listStylePacks,
  loadStylePack,
  mixStylePacks,
  normalizeColor,
  oklchToHex,
  opticalTracking,
  PathError,
  parseMix,
  pointAt,
  resolveLayout,
  resolveStyle,
  roleType,
  StyleError,
  variationSettings,
} from "../src/index.js";

const inter = findFont("Inter", 500);

const base = {
  font: inter,
  sizePx: 100,
  trackingEm: 0,
  leading: 1,
  upper: false,
  balance: false,
  fit: "none" as const,
  align: "left" as const,
};

describe("type engine", () => {
  it("shrinks a little rather than leave one short word alone on the last line", () => {
    const wide = layoutText({
      ...base,
      upper: true,
      text: "You are overwatering it",
      maxWidth: 4000,
    }).width;
    const word = layoutText({ ...base, upper: true, text: "OVERWATERING", maxWidth: 4000 }).width;
    expect(wide).toBeGreaterThan(word);
    const maxWidth = word * 1.02;
    const kept = layoutText({ ...base, upper: true, text: "You are overwatering it", maxWidth });
    expect(kept.lines.map((l) => l.words.length)).toEqual([2, 1, 1]);
    const fitted = layoutText({
      ...base,
      upper: true,
      fit: "shrink",
      text: "You are overwatering it",
      maxWidth,
    });
    expect(fitted.lines.map((l) => l.words.length)).toEqual([2, 2]);
    expect(fitted.scale).toBeGreaterThanOrEqual(0.8);
    expect(fitted.fits).toBe(true);
  });

  it("tightens tracking only at display sizes, smoothly, and never loosens it", () => {
    expect(opticalTracking(60, 0.03)).toBe(0);
    expect(opticalTracking(96, 0.03)).toBeCloseTo(0, 6);
    expect(opticalTracking(240, 0.03)).toBeCloseTo(-0.03, 6);
    expect(opticalTracking(400, 0.03)).toBeCloseTo(-0.03, 6);
    let previous = 1;
    for (let size = 60; size <= 300; size += 10) {
      const t = opticalTracking(size, 0.03);
      expect(t).toBeLessThanOrEqual(previous);
      previous = t;
    }
  });

  it("sets a role's size from the pack, the aspect scale and the canvas", () => {
    const style = loadStylePack("swiss-minimal");
    const wide = roleType(style, "display", { aspect: "16:9", unit: 1 });
    const tall = roleType(style, "display", { aspect: "9:16", unit: 1 });
    expect(wide.sizePx).toBe(style.type.display.size);
    expect(tall.sizePx).toBeCloseTo(style.type.display.size * style.scale["9:16"], 6);
    expect(roleType(style, "display", { aspect: "16:9", unit: 0.5 }).sizePx).toBe(wide.sizePx / 2);
    // Display is tracked tighter than its token because it is large.
    expect(wide.trackingEm).toBeLessThan(style.type.display.tracking);
    expect(roleType(style, "body", { aspect: "16:9", unit: 1 }).trackingEm).toBe(
      style.type.body.tracking,
    );
  });

  it("applies a variable font's axes and measures them", () => {
    const narrow = findFont("Archivo", 700, { wdth: 62 });
    const wide = findFont("Archivo", 700, { wdth: 125 });
    const width = (font: typeof narrow) =>
      layoutText({ ...base, font, text: "Hello world", maxWidth: 4000 }).width;
    expect(width(wide)).toBeGreaterThan(width(narrow) * 1.3);
    const light = findFont("Unbounded", 200);
    const heavy = findFont("Unbounded", 900);
    expect(width(heavy as never)).toBeGreaterThan(width(light as never));
  });

  it("writes variation settings with single quotes so they survive a double quoted style attribute", () => {
    const font = findFont("Archivo", 800, { wdth: 125 });
    expect(variationSettings(font)).toBe("'wght' 800, 'wdth' 125");
    expect(fontCss(font, 100, 0, 100)).not.toMatch(/"/);
    expect(fontCss(font, 100, 0, 100)).toContain("font-stretch:125%");
    expect(fontFaceRule(font)).toContain("font-stretch: 62% 125%");
    expect(variationSettings(findFont("Inter", 500))).toBeUndefined();
  });

  it("never closes the space between words, however tight the tracking", () => {
    const layout = layoutText({ ...base, text: "Make it", trackingEm: -0.08, maxWidth: 4000 });
    const [a, b] = layout.lines[0]?.words ?? [];
    expect(b && a ? b.x - (a.x + a.width) : 0).toBeGreaterThanOrEqual(0.2 * 100 - 0.01);
  });

  it("hangs an opening quote outside the left edge of left aligned text", () => {
    const hung = layoutText({ ...base, text: "“Quoted words”", maxWidth: 4000, hanging: true });
    const plain = layoutText({ ...base, text: "“Quoted words”", maxWidth: 4000 });
    expect(hung.lines[0]?.x).toBeLessThan(0);
    expect(plain.lines[0]?.x).toBe(0);
    const centered = layoutText({
      ...base,
      text: "“Quoted”",
      maxWidth: 4000,
      hanging: true,
      align: "center",
    });
    expect(centered.lines[0]?.x).toBeGreaterThanOrEqual(0);
  });

  it("evens out a lone last word", () => {
    const text = "one two three four five six seven eight nine tenxx";
    const wide = layoutText({ ...base, text, maxWidth: 1700 });
    const last = wide.lines[wide.lines.length - 1];
    expect(last?.words.length).toBeGreaterThan(1);
  });

  it("fill takes the largest size that fits and keeps shrinking below the shrink floor", () => {
    const text = "Make it move";
    const box = { maxWidth: 600, maxHeight: 200, text, sizePx: 400, balance: true };
    const fill = layoutText({ ...base, ...box, fit: "fill" });
    const none = layoutText({ ...base, ...box, fit: "none" });
    expect(none.fits).toBe(false);
    expect(fill.fits).toBe(true);
    expect(fill.scale).toBeLessThan(0.45);
  });
});

describe("style mixing", () => {
  it("takes each part from the pack asked for and the colors' id for the grade", () => {
    const mixed = mixStylePacks("swiss-minimal", {
      type: "editorial-serif",
      color: "neo-brutalist",
      motion: "cinematic-dark",
    });
    expect(mixed.fonts.display.family).toBe(loadStylePack("editorial-serif").fonts.display.family);
    expect(mixed.colors.accent).toBe(loadStylePack("neo-brutalist").colors.accent);
    expect(mixed.motion.transitions).toEqual(loadStylePack("cinematic-dark").motion.transitions);
    expect(mixed.shape).toEqual(loadStylePack("swiss-minimal").shape);
    expect(mixed.id).toBe("neo-brutalist");
    expect(mixed.finish.look).toEqual(loadStylePack("neo-brutalist").finish.look);
  });

  it("works through resolveStyle and parses the command line form", () => {
    const style = resolveStyle("swiss-minimal", undefined, { type: "terminal-code" });
    expect(style.fonts.display.family).toBe("JetBrains Mono");
    expect(parseMix("type:editorial-serif, color:neo-brutalist")).toEqual({
      type: "editorial-serif",
      color: "neo-brutalist",
    });
    expect(() => parseMix("fonts:swiss-minimal")).toThrow(StyleError);
    expect(() => parseMix("type:nope")).toThrow(/no style pack/);
  });
});

describe("brand adaptation", () => {
  const svg = `<svg><rect fill="#ff5a2c" width="10"/><circle fill="#ff5a2c"/><path fill="#1f6feb"/><path fill="#111111"/><path fill="#ffffff"/><path stroke="none" fill="none"/></svg>`;

  it("reads colors from an svg and from pixels", () => {
    const colors = colorsFromSvg(svg);
    expect(colors[0]).toEqual({ hex: "#ff5a2c", weight: 2 });
    expect(colors.map((c) => c.hex)).toEqual(
      expect.arrayContaining(["#1f6feb", "#111111", "#ffffff"]),
    );
    expect(normalizeColor("rgb(255, 90, 44)")).toBe("#ff5a2c");
    expect(normalizeColor("#f00")).toBe("#ff0000");
    const px = new Uint8Array([255, 90, 44, 255, 255, 90, 44, 255, 0, 0, 0, 0, 20, 20, 20, 255]);
    expect(colorsFromPixels(px)[0]?.hex).toMatch(/^#f[0-9a-f]5[0-9a-f]2[0-9a-f]$/);
  });

  it("sorts logo colors into brand colors and neutrals", () => {
    const brand = classifyColors(colorsFromSvg(svg));
    expect(brand.accents).toEqual(["#ff5a2c", "#1f6feb"]);
    expect(brand.dark).toBe("#111111");
    expect(brand.light).toBe("#ffffff");
  });

  it("round trips colors through OKLCH and fits out of gamut colors", () => {
    for (const hex of ["#ff5a2c", "#1f6feb", "#808080"]) {
      expect(oklchToHex(hexToOklch(hex)).toLowerCase()).toBe(hex);
    }
    expect(oklchToHex({ l: 0.7, c: 0.4, h: 140 })).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("moves a color's lightness until it reaches the contrast it needs, keeping its hue", () => {
    const fixed = ensureContrast("#ffe14d", "#ffffff", 3);
    expect(contrastRatio(fixed, "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(Math.abs(hexToOklch(fixed).h - hexToOklch("#ffe14d").h)).toBeLessThan(12);
    expect(ensureContrast("#000000", "#ffffff", 3)).toBe("#000000");
  });

  it("adapts every pack to a brand and still passes the pack's own contrast floors", () => {
    const brand = classifyColors(colorsFromSvg(svg));
    for (const id of listStylePacks()) {
      const pack = loadStylePack(id);
      const result = adaptToBrand(pack, brand);
      expect(
        result.contrast.filter((c) => !c.ok),
        id,
      ).toEqual([]);
      const adapted = resolveStyle(id, result.overrides);
      // Dark stays dark and light stays light.
      expect(hexToOklch(adapted.colors.ground).l > 0.5).toBe(
        hexToOklch(pack.colors.ground).l > 0.5,
      );
      // The accent is the brand's hue.
      expect(Math.abs(hexToOklch(adapted.colors.accent).h - hexToOklch("#ff5a2c").h)).toBeLessThan(
        25,
      );
      // The pack keeps its character: fonts and motion untouched.
      expect(adapted.fonts).toEqual(pack.fonts);
      expect(adapted.motion).toEqual(pack.motion);
    }
  });

  it("leaves a pack alone when the logo has no brand color", () => {
    const result = adaptToBrand(
      loadStylePack("swiss-minimal"),
      classifyColors(colorsFromSvg('<svg><path fill="#000000"/></svg>')),
    );
    expect(result.overrides).toEqual({});
    expect(result.notes[0]).toMatch(/no color/);
  });
});

describe("text along a path", () => {
  const style = resolveStyle("playful-cartoon");
  const ctx = (layer: Layer, aspect: "16:9" | "9:16" | "1:1" = "16:9") => {
    const canvas = canvasFor(aspect, 1080);
    return {
      canvas,
      style,
      sceneId: "s",
      layerId: layer.id,
      ns: "s",
      layout: resolveLayout(layer.layout, canvas, style),
      needs: { words: true, chars: true, fixed: false },
      asset: (src: string) => src,
    } satisfies BuildContext;
  };
  const arc = (extra: Record<string, unknown> = {}): Layer =>
    ({
      id: "arc",
      component: "text",
      props: {
        text: "Round and round",
        role: "headline",
        align: "center",
        path: "M 0 80 Q 50 -20 100 80",
        ...extra,
      },
      layout: { box: { col: 1, span: 12, row: 3, rows: 8 } },
    }) as Layer;

  it("flattens curves and measures their length", () => {
    const flat = flattenPath("M 0 0 L 100 0", 1000, 500);
    expect(flat.length).toBeCloseTo(1000, 3);
    expect(pointAt(flat, 250)).toMatchObject({ x: 250, y: 0, angle: 0 });
    const curve = flattenPath("M 0 100 Q 50 0 100 100", 1000, 1000);
    expect(curve.length).toBeGreaterThan(1000);
    const mid = pointAt(curve, curve.length / 2);
    expect(mid.x).toBeCloseTo(500, 0);
    expect(mid.y).toBeLessThan(600);
    expect(() => flattenPath("m 0 0 l 10 10", 100, 100)).toThrow(/capital/);
    expect(() => flattenPath("L 1 1", 100, 100)).toThrow(PathError);
  });

  it("sets each character on the curve, rotated to the path, as real text units", () => {
    const built = buildLayer(arc(), ctx(arc()));
    expect(built.diagnostics).toEqual([]);
    expect(built.counts).toMatchObject({ lines: 1, words: 3, chars: 13 });
    const html = built.html;
    expect(html.match(/data-c/g)).toHaveLength(13);
    const angles = [...html.matchAll(/rotate:(-?[\d.]+)deg/g)].map((m) => Number(m[1]));
    // An arch: the characters tilt up on the way in and down on the way out.
    expect(angles[0]).toBeLessThan(-10);
    expect(angles[angles.length - 1]).toBeGreaterThan(10);
    expect(built.units.chars).toContain("[data-c]");
  });

  it("says so when the text is longer than its path, and fit shrink fixes it", () => {
    const long = arc({
      text: "A line that is much too long for a short arc to hold",
      role: "display",
    });
    expect(buildLayer(long, ctx(long)).diagnostics.map((d) => d.code)).toContain("text-overflow");
    const fitted = arc({
      text: "A line that is much too long for a short arc to hold",
      role: "display",
      fit: "shrink",
    });
    expect(buildLayer(fitted, ctx(fitted)).diagnostics).toEqual([]);
  });

  it("reports a broken path instead of throwing", () => {
    const bad = arc({ path: "Z nonsense" });
    expect(buildLayer(bad, ctx(bad)).diagnostics.map((d) => d.code)).toContain("bad-path");
  });
});

describe("legibleOnGrounds", () => {
  it("leaves a color that passes alone and darkens one that does not", async () => {
    const { legibleOnGrounds, contrastRatio } = await import("../src/util.js");
    expect(legibleOnGrounds("#2a1f1d", "#2a1f1d", ["#fbf6f0"])).toBe("#2a1f1d");
    const out = legibleOnGrounds("#e0755c", "#2a1f1d", ["#fbf6f0", "#fff1e6"]);
    expect(out).not.toBe("#e0755c");
    expect(contrastRatio(out, "#fff1e6")).toBeGreaterThanOrEqual(4.8);
  });
});

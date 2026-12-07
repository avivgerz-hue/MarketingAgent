import type { StyleOverrides, StylePack } from "@marketingagent/schema";
import { contrastRatio } from "./util.js";

/**
 * Brand adaptation: from the colors of a logo (or colors the user gives), make a brand-tinted
 * variant of any style pack. The brand supplies the accents and a hint of hue for the neutrals;
 * the pack keeps its lightness structure, type and motion, so it still looks like itself.
 * Everything is re-checked against the same contrast floors the packs themselves pass.
 */

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function hexToOklch(hex: string): Oklch {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = srgbToLinear(r8 / 255);
  const g = srgbToLinear(g8 / 255);
  const b = srgbToLinear(b8 / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

export function oklchToHex({ l, c, h }: Oklch): string {
  // Pull chroma in until the color fits in sRGB, so a request never clips to a different hue.
  for (let chroma = c; chroma >= 0; chroma -= 0.004) {
    const a = chroma * Math.cos((h * Math.PI) / 180);
    const b = chroma * Math.sin((h * Math.PI) / 180);
    const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const r = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
    const g = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
    const bl = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;
    if ([r, g, bl].every((v) => v >= -0.0005 && v <= 1.0005)) {
      return rgbToHex(
        linearToSrgb(Math.min(1, Math.max(0, r))) * 255,
        linearToSrgb(Math.min(1, Math.max(0, g))) * 255,
        linearToSrgb(Math.min(1, Math.max(0, bl))) * 255,
      );
    }
  }
  const v = Math.round(Math.min(1, Math.max(0, l)) * 255);
  return rgbToHex(v, v, v);
}

// ---- reading colors out of a logo -----------------------------------------------------------------

const NAMED: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  pink: "#ffc0cb",
  gray: "#808080",
  grey: "#808080",
  navy: "#000080",
  teal: "#008080",
};

export function normalizeColor(text: string): string | undefined {
  const t = text.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(t);
  if (rgb) return rgbToHex(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
  return NAMED[t];
}

/** The colors an SVG draws with, most used first. `none`, `currentColor` and gradients' refs are skipped. */
export function colorsFromSvg(svg: string): { hex: string; weight: number }[] {
  const counts = new Map<string, number>();
  const add = (value: string, weight = 1) => {
    const hex = normalizeColor(value);
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + weight);
  };
  for (const m of svg.matchAll(
    /\b(?:fill|stroke|stop-color|flood-color|color)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,6}|rgba?\([^)]*\)|[a-zA-Z]+)/g,
  )) {
    add(m[1] ?? "");
  }
  return [...counts.entries()]
    .map(([hex, weight]) => ({ hex, weight }))
    .sort((a, b) => b.weight - a.weight);
}

/** Cluster raw RGBA pixels into the colors an image is made of. Transparent and near-white backgrounds are ignored. */
export function colorsFromPixels(rgba: Uint8Array): { hex: string; weight: number }[] {
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < 128) continue;
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.n += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.values()]
    .map((b) => ({ hex: rgbToHex(b.r / b.n, b.g / b.n, b.b / b.n), weight: b.n }))
    .sort((a, b) => b.weight - a.weight);
}

export interface BrandColors {
  /** Most characteristic first. */
  accents: string[];
  /** A dark neutral from the logo, if it has one. */
  dark?: string | undefined;
  /** A light neutral from the logo, if it has one. */
  light?: string | undefined;
}

/**
 * Sorts a logo's colors into brand colors and neutrals. A brand color has real chroma and is not
 * too dark or too light to be an accent. Nearby hues are merged so a gradient counts once.
 */
export function classifyColors(colors: { hex: string; weight: number }[]): BrandColors {
  const accents: { hex: string; weight: number; oklch: Oklch }[] = [];
  let dark: { hex: string; weight: number } | undefined;
  let light: { hex: string; weight: number } | undefined;
  for (const color of colors) {
    const o = hexToOklch(color.hex);
    if (o.c >= 0.06 && o.l > 0.25 && o.l < 0.92) {
      const near = accents.find((a) => Math.abs(((a.oklch.h - o.h + 540) % 360) - 180) < 22);
      if (near) near.weight += color.weight;
      else accents.push({ ...color, oklch: o });
    } else if (o.l <= 0.3) {
      if (!dark || color.weight > dark.weight) dark = color;
    } else if (o.l >= 0.9) {
      if (!light || color.weight > light.weight) light = color;
    }
  }
  accents.sort((a, b) => b.weight - a.weight);
  return {
    accents: accents.map((a) => a.hex),
    dark: dark?.hex,
    light: light?.hex,
  };
}

// ---- mapping onto a pack ----------------------------------------------------------------------------

export interface BrandAdaptation {
  /** What to put in video.json under style.overrides. */
  overrides: StyleOverrides;
  /** Which brand color went where, and what had to change to keep contrast. */
  notes: string[];
  /** Contrast results for the adapted palette. */
  contrast: { name: string; ratio: number; min: number; ok: boolean }[];
}

/**
 * Moves a color's lightness (never its hue or much of its chroma) until it has `min` contrast
 * against `against`. Returns the original when it already passes, or the closest it could get.
 */
export function ensureContrast(hex: string, against: string, min: number): string {
  if (contrastRatio(hex, against) >= min) return hex;
  const o = hexToOklch(hex);
  const againstL = hexToOklch(against).l;
  const direction = againstL > 0.55 ? -1 : 1;
  let best = hex;
  for (let step = 1; step <= 60; step += 1) {
    const candidate = oklchToHex({
      ...o,
      l: Math.min(1, Math.max(0, o.l + direction * step * 0.01)),
    });
    best = candidate;
    if (contrastRatio(candidate, against) >= min) return candidate;
  }
  return best;
}

/**
 * A brand-tinted variant of a pack. The brand's strongest color becomes the accent, the second
 * becomes accent2 (or a hue-shifted partner if the logo has only one), and the pack's neutrals
 * lean a few percent toward the brand hue. Lightness structure is kept, so a dark pack stays dark.
 */
export function adaptToBrand(pack: StylePack, brand: BrandColors): BrandAdaptation {
  const notes: string[] = [];
  const c = pack.colors;
  const primary = brand.accents[0];
  if (!primary) {
    return {
      overrides: {},
      notes: [
        "The logo has no color with enough chroma to use as an accent, so the pack was left as it is.",
      ],
      contrast: [],
    };
  }
  const p = hexToOklch(primary);
  const secondaryHex = brand.accents.find((hex) => {
    const o = hexToOklch(hex);
    return Math.abs(((o.h - p.h + 540) % 360) - 180) > 40;
  });
  const secondary = secondaryHex ?? oklchToHex({ l: p.l, c: p.c * 0.9, h: (p.h + 150) % 360 });
  notes.push(`Primary brand color ${primary} becomes the accent.`);
  notes.push(
    secondaryHex
      ? `Second brand color ${secondaryHex} becomes accent2.`
      : `The logo has one brand color, so accent2 is a partner 150 degrees around the hue wheel (${secondary}).`,
  );

  // Neutrals take a sliver of the brand hue, keeping their own lightness.
  const tint = (hex: string, chroma: number) => {
    const o = hexToOklch(hex);
    return oklchToHex({ l: o.l, c: Math.min(0.045, Math.max(o.c, chroma)), h: p.h });
  };
  const ground = tint(c.ground, 0.012);
  const groundLift = tint(c.groundLift, 0.014);
  const surface = tint(c.surface, 0.008);
  const line = tint(c.line, 0.016);
  const ink = ensureContrast(tint(c.ink, 0.012), ground, 7);
  const muted = ensureContrast(tint(c.muted, 0.02), ground, 4.5);
  notes.push(
    `Neutrals lean toward the brand hue (${Math.round(p.h)} degrees) by a few percent of chroma.`,
  );

  const accent = ensureContrast(primary, ground, 3);
  const accent2 = ensureContrast(secondary, ground, 3);
  if (accent !== primary)
    notes.push(`The accent was moved from ${primary} to ${accent} to reach 3:1 on the ground.`);
  if (accent2 !== secondary)
    notes.push(`accent2 was moved from ${secondary} to ${accent2} to reach 3:1 on the ground.`);

  const overrides: StyleOverrides = {
    colors: { ground, groundLift, surface, line, ink, muted, accent, accent2 },
  };
  const rows: [string, string, string, number][] = [
    ["ink on ground", ink, ground, 7],
    ["muted on ground", muted, ground, 4.5],
    ["accent on ground", accent, ground, 3],
    ["accent2 on ground", accent2, ground, 3],
    ["ink on surface", ink, surface, 4.5],
  ];
  return {
    overrides,
    notes,
    contrast: rows.map(([name, a, b, min]) => {
      const ratio = Math.round(contrastRatio(a, b) * 100) / 100;
      return { name, ratio, min, ok: ratio >= min };
    }),
  };
}

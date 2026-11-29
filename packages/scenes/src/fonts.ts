import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** One bundled font file. A variable file covers a range of weights and any axes it lists. */
export interface FontFile {
  family: string;
  /** The weight to render at. For a static file this is its only weight. */
  weight: number;
  /** Path relative to the repository's styles/fonts folder. */
  source: string;
  /** Variable axis values to render at, on top of the weight, for example { SOFT: 50 }. */
  axes?: Record<string, number> | undefined;
  /** Set for variable files: the range of every axis the file offers, as [min, max, default]. */
  variable?: Record<string, [number, number, number]> | undefined;
}

export type FontCategory = "display" | "text" | "serif" | "mono" | "hand";

export interface FontFamily {
  id: string;
  family: string;
  category: FontCategory;
  package: string;
  version: string;
  license: string;
  files: {
    file: string;
    weights: number[];
    axes?: Record<string, [number, number, number]> | undefined;
  }[];
}

export class FontError extends Error {
  override name = "FontError";
}

function fontsRoot(): URL {
  // packages/scenes/{src,dist}/fonts.* -> repository root -> styles/fonts
  return new URL("../../../styles/fonts/", import.meta.url);
}

let manifest: FontFamily[] | undefined;

/** Every bundled family, from styles/fonts/fonts.json (written by scripts/vendor-fonts.mjs). */
export function fontFamilies(): readonly FontFamily[] {
  if (!manifest) {
    const raw = readFileSync(fileURLToPath(new URL("fonts.json", fontsRoot())), "utf8");
    manifest = (JSON.parse(raw) as { families: FontFamily[] }).families;
  }
  return manifest;
}

export function listFontFamilies(): string[] {
  return fontFamilies().map((f) => f.family);
}

/** Axis values to hand to the renderer: the file's defaults, then the requested ones, clamped. */
export function resolveAxes(
  font: FontFile,
  weight: number,
  axes: Record<string, number> | undefined,
): Record<string, number> {
  if (!font.variable) return {};
  const out: Record<string, number> = {};
  for (const [tag, [min, max, def]] of Object.entries(font.variable)) {
    const wanted = tag === "wght" ? weight : (axes?.[tag] ?? def);
    out[tag] = Math.min(max, Math.max(min, wanted));
  }
  return out;
}

export function findFont(
  family: string,
  weight: number,
  axes?: Record<string, number> | undefined,
): FontFile {
  const entry = fontFamilies().find((f) => f.family === family);
  if (!entry) {
    throw new FontError(
      `The font "${family}" is not bundled. Available families: ${listFontFamilies().join(", ")}.`,
    );
  }
  const variable = entry.files.find((f) => f.axes && (f.axes.wght ?? f.weights.length === 2));
  if (variable?.axes) {
    const [lo, hi] = variable.weights as [number, number];
    if (weight < lo || weight > hi) {
      throw new FontError(
        `"${family}" is a variable font for weights ${lo} to ${hi}, not ${weight}.`,
      );
    }
    const unknown = Object.keys(axes ?? {}).filter((tag) => !(tag in (variable.axes ?? {})));
    if (unknown.length > 0) {
      throw new FontError(
        `"${family}" has no axis ${unknown.join(", ")}. Its axes: ${Object.keys(variable.axes).join(", ")}.`,
      );
    }
    return { family, weight, source: variable.file, axes, variable: variable.axes };
  }
  const exact = entry.files.find((f) => f.weights.includes(weight));
  if (exact) return { family, weight, source: exact.file };
  const have = entry.files.flatMap((f) => f.weights).join(", ");
  throw new FontError(`"${family}" is bundled in weights ${have}, not ${weight}.`);
}

/**
 * Like findFont, but a weight the family does not have becomes the closest one it does have.
 * For weights a component asks for in passing (a bold value label), where a missing 700 should
 * give 800 rather than an error.
 */
export function findNearestFont(
  family: string,
  weight: number,
  axes?: Record<string, number> | undefined,
): FontFile {
  const entry = fontFamilies().find((f) => f.family === family);
  if (!entry) return findFont(family, weight, axes);
  const variable = entry.files.find((f) => f.axes && (f.axes.wght ?? f.weights.length === 2));
  if (variable) {
    const [lo, hi] = variable.weights as [number, number];
    return findFont(family, Math.min(hi, Math.max(lo, weight)), axes);
  }
  const all = entry.files.flatMap((f) => f.weights);
  const best = all.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  return findFont(family, best, axes);
}

/** The font file itself, one per source whatever the weight. */
export function fontProjectPath(font: FontFile): string {
  return `assets/fonts/${font.source.split("/").pop() ?? font.family}`;
}

/** Identifies a font for caching and measuring: the file plus the exact weight and axes. */
export function fontKey(font: FontFile): string {
  const axes = font.axes
    ? Object.entries(font.axes)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}${v}`)
        .join(",")
    : "";
  return `${font.source}@${font.weight}${axes ? `:${axes}` : ""}`;
}

export function fontFileUrl(font: FontFile): URL {
  return new URL(font.source, fontsRoot());
}

export function readFontBytes(font: FontFile): Uint8Array {
  return readFileSync(fileURLToPath(fontFileUrl(font)));
}

/**
 * The @font-face rule for the file. A variable file declares its whole weight range, so one rule
 * serves every use, and the layer asks for its weight and axes with font-variation-settings.
 */
export function fontFaceRule(font: FontFile): string {
  const range = font.variable?.wght
    ? `${font.variable.wght[0]} ${font.variable.wght[1]}`
    : `${font.weight}`;
  // A width axis needs its range declared too, or the browser clamps font-variation-settings to normal.
  const width = font.variable?.wdth
    ? ` font-stretch: ${font.variable.wdth[0]}% ${font.variable.wdth[1]}%;`
    : "";
  return `@font-face { font-family: "${font.family}"; src: url("${fontProjectPath(font)}") format("${font.source.endsWith(".ttf") ? "truetype" : "woff2"}"); font-weight: ${range};${width} font-style: normal; font-display: block; }`;
}

/**
 * The font-variation-settings value for a font at its weight and axes, or undefined when static.
 * Single quotes, because the value is written into a double quoted style attribute.
 */
export function variationSettings(font: FontFile): string | undefined {
  if (!font.variable) return undefined;
  const axes = resolveAxes(font, font.weight, font.axes);
  return Object.entries(axes)
    .map(([tag, value]) => `'${tag}' ${value}`)
    .join(", ");
}

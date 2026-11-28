import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface FontFile {
  family: string;
  weight: number;
  /** Path relative to the repository's styles/fonts folder. */
  source: string;
}

/**
 * Every font this release bundles, all SIL OFL 1.1 (see LICENSES.md). Latin subset only.
 * Adding a font means adding the file, its OFL text and a row in LICENSES.md.
 */
export const FONT_FILES: readonly FontFile[] = [
  {
    family: "Bricolage Grotesque",
    weight: 700,
    source: "bricolage-grotesque/bricolage-grotesque-latin-700-normal.woff2",
  },
  {
    family: "Bricolage Grotesque",
    weight: 800,
    source: "bricolage-grotesque/bricolage-grotesque-latin-800-normal.woff2",
  },
  { family: "Inter", weight: 500, source: "inter/inter-latin-500-normal.woff2" },
  { family: "Inter", weight: 600, source: "inter/inter-latin-600-normal.woff2" },
];

export class FontError extends Error {
  override name = "FontError";
}

export function findFont(family: string, weight: number): FontFile {
  const exact = FONT_FILES.find((f) => f.family === family && f.weight === weight);
  if (exact) return exact;
  const ofFamily = FONT_FILES.filter((f) => f.family === family);
  if (ofFamily.length === 0) {
    const families = [...new Set(FONT_FILES.map((f) => f.family))].join(", ");
    throw new FontError(`The font "${family}" is not bundled. Available families: ${families}.`);
  }
  const weights = ofFamily.map((f) => f.weight).join(", ");
  throw new FontError(`"${family}" is bundled in weights ${weights}, not ${weight}.`);
}

/** Where the font lives inside a render project. */
export function fontProjectPath(font: FontFile): string {
  return `assets/fonts/${font.family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${font.weight}.woff2`;
}

export function fontKey(font: FontFile): string {
  return `${font.family}@${font.weight}`;
}

export function fontFileUrl(font: FontFile): URL {
  // packages/scenes/{src,dist}/fonts.* -> repository root -> styles/fonts
  return new URL(font.source, new URL("../../../styles/fonts/", import.meta.url));
}

export function readFontBytes(font: FontFile): Uint8Array {
  return readFileSync(fileURLToPath(fontFileUrl(font)));
}

export function fontFaceRule(font: FontFile): string {
  return `@font-face { font-family: "${font.family}"; src: url("${fontProjectPath(font)}") format("woff2"); font-weight: ${font.weight}; font-style: normal; font-display: block; }`;
}

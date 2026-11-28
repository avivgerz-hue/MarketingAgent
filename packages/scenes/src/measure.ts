import { fileURLToPath } from "node:url";
import { type Font, openSync } from "fontkit";
import { type FontFile, fontFileUrl, fontKey, resolveAxes } from "./fonts.js";

/**
 * Text measurement with the real font files, so layout is decided at compile time and does
 * not depend on the browser's line breaking. Ligatures and contextual alternates are off, in
 * both this code and the generated CSS, so glyph by glyph positions are exact.
 */

const FEATURES = { liga: false, clig: false, dlig: false, calt: false, kern: true } as const;
const TABULAR = { ...FEATURES, tnum: true } as const;

export interface FontMetrics {
  unitsPerEm: number;
  /** Positive distance above the baseline, in em. */
  ascent: number;
  /** Positive distance below the baseline, in em. */
  descent: number;
  capHeight: number;
  hasTabularNumbers: boolean;
}

const cache = new Map<string, MeasuredFont>();

export class MeasuredFont {
  readonly metrics: FontMetrics;
  private readonly font: Font;

  private constructor(file: FontFile) {
    const base = openSync(fileURLToPath(fontFileUrl(file))) as Font;
    // A variable font is measured at the exact weight and axes it will be drawn at.
    this.font = file.variable
      ? (base.getVariation(resolveAxes(file, file.weight, file.axes)) as Font)
      : base;
    const upm = this.font.unitsPerEm;
    this.metrics = {
      unitsPerEm: upm,
      ascent: this.font.ascent / upm,
      descent: Math.abs(this.font.descent) / upm,
      capHeight: this.font.capHeight / upm,
      hasTabularNumbers: this.font.availableFeatures.includes("tnum"),
    };
  }

  static of(file: FontFile): MeasuredFont {
    const key = fontKey(file);
    let measured = cache.get(key);
    if (!measured) {
      measured = new MeasuredFont(file);
      cache.set(key, measured);
    }
    return measured;
  }

  /**
   * Advance of each character in em, with kerning folded into the character that precedes
   * the pair. Falls back to per character advances for text whose glyphs do not map one to one.
   */
  advances(text: string, tabular = false): number[] {
    const chars = Array.from(text);
    if (chars.length === 0) return [];
    const run = this.font.layout(text, tabular ? TABULAR : FEATURES);
    const upm = this.font.unitsPerEm;
    if (run.glyphs.length === chars.length) {
      return run.positions.map((p) => p.xAdvance / upm);
    }
    return chars.map((char) => {
      const single = this.font.layout(char, FEATURES);
      return (
        single.glyphs.reduce((sum, _glyph, i) => sum + (single.positions[i]?.xAdvance ?? 0), 0) /
        upm
      );
    });
  }

  /** Whether the font has a glyph for every character. */
  covers(text: string): string[] {
    return Array.from(text).filter(
      (char) => !this.font.hasGlyphForCodePoint(char.codePointAt(0) ?? 0),
    );
  }
}

export interface RunMeasure {
  /** Left edge of each character, in pixels, relative to the start of the run. */
  xs: number[];
  /** Advance of each character including tracking. */
  advances: number[];
  /** Visible width: the sum of advances without the tracking after the last character. */
  width: number;
}

/** Measures a run of text at a size, with letter spacing (tracking) in em. */
export function measureRun(
  font: MeasuredFont,
  text: string,
  sizePx: number,
  trackingEm: number,
  tabular = false,
): RunMeasure {
  const raw = font.advances(text, tabular);
  const tracking = trackingEm * sizePx;
  const advances = raw.map((a) => a * sizePx + tracking);
  const xs: number[] = [];
  let x = 0;
  for (const advance of advances) {
    xs.push(x);
    x += advance;
  }
  const width = advances.length === 0 ? 0 : x - tracking;
  return { xs, advances, width };
}

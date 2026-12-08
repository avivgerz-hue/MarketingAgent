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

  /**
   * The outlines of a line of text as polylines in pixels, from the left of the first glyph and
   * the baseline (y grows downward). Curves are flattened into short pieces. Used to build
   * particles that form a wordmark.
   */
  outline(text: string, sizePx: number, trackingEm: number): { x: number; y: number }[][] {
    const run = this.font.layout(text, FEATURES);
    const scale = sizePx / this.font.unitsPerEm;
    const lines: { x: number; y: number }[][] = [];
    let pen = 0;
    run.glyphs.forEach((glyph, i) => {
      let current: { x: number; y: number }[] = [];
      let last = { x: 0, y: 0 };
      const to = (x: number, y: number) => ({ x: pen + x * scale, y: -y * scale });
      const flush = () => {
        if (current.length > 1) lines.push(current);
        current = [];
      };
      for (const command of glyph.path.commands) {
        const a = command.args;
        if (command.command === "moveTo") {
          flush();
          last = to(a[0] as number, a[1] as number);
          current.push(last);
        } else if (command.command === "lineTo") {
          last = to(a[0] as number, a[1] as number);
          current.push(last);
        } else if (command.command === "quadraticCurveTo") {
          const c = to(a[0] as number, a[1] as number);
          const e = to(a[2] as number, a[3] as number);
          for (let k = 1; k <= 8; k += 1) {
            const t = k / 8;
            const v = 1 - t;
            current.push({
              x: v * v * last.x + 2 * v * t * c.x + t * t * e.x,
              y: v * v * last.y + 2 * v * t * c.y + t * t * e.y,
            });
          }
          last = e;
        } else if (command.command === "bezierCurveTo") {
          const c1 = to(a[0] as number, a[1] as number);
          const c2 = to(a[2] as number, a[3] as number);
          const e = to(a[4] as number, a[5] as number);
          for (let k = 1; k <= 10; k += 1) {
            const t = k / 10;
            const v = 1 - t;
            current.push({
              x: v ** 3 * last.x + 3 * v * v * t * c1.x + 3 * v * t * t * c2.x + t ** 3 * e.x,
              y: v ** 3 * last.y + 3 * v * v * t * c1.y + 3 * v * t * t * c2.y + t ** 3 * e.y,
            });
          }
          last = e;
        } else if (command.command === "closePath") {
          if (current[0]) current.push(current[0]);
          flush();
        }
      }
      flush();
      pen += (run.positions[i]?.xAdvance ?? 0) * scale + trackingEm * sizePx;
    });
    return lines;
  }

  /**
   * One SVG path for a line of text, y up, x from the left of the first glyph, with the baseline at
   * zero and every length multiplied by `size` (so size 1 is one em). Curves stay curves. Used to
   * extrude letters into 3D. Also returns the line's width, and the height of its capitals.
   */
  pathData(
    text: string,
    size: number,
    trackingEm = 0,
  ): { d: string; width: number; capHeight: number; ascent: number; descent: number } {
    const run = this.font.layout(text, FEATURES);
    const scale = size / this.font.unitsPerEm;
    const n = (v: number) => Number(v.toFixed(4));
    const parts: string[] = [];
    let pen = 0;
    run.glyphs.forEach((glyph, i) => {
      const x = (v: number) => n(pen + v * scale);
      const y = (v: number) => n(v * scale);
      for (const command of glyph.path.commands) {
        const a = command.args as number[];
        if (command.command === "moveTo") parts.push(`M${x(a[0] as number)} ${y(a[1] as number)}`);
        else if (command.command === "lineTo")
          parts.push(`L${x(a[0] as number)} ${y(a[1] as number)}`);
        else if (command.command === "quadraticCurveTo")
          parts.push(
            `Q${x(a[0] as number)} ${y(a[1] as number)} ${x(a[2] as number)} ${y(a[3] as number)}`,
          );
        else if (command.command === "bezierCurveTo")
          parts.push(
            `C${x(a[0] as number)} ${y(a[1] as number)} ${x(a[2] as number)} ${y(a[3] as number)} ${x(a[4] as number)} ${y(a[5] as number)}`,
          );
        else if (command.command === "closePath") parts.push("Z");
      }
      pen += (run.positions[i]?.xAdvance ?? 0) * scale + trackingEm * size;
    });
    return {
      d: parts.join(""),
      width: Math.max(0, pen - trackingEm * size),
      capHeight: this.metrics.capHeight * size,
      ascent: this.metrics.ascent * size,
      descent: this.metrics.descent * size,
    };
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

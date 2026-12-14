import type { Aspect, ColorRef, StylePack } from "@marketingagent/schema";
import type { FontFile } from "./fonts.js";
import type { ResolvedLayout } from "./layout.js";
import { escapeHtml } from "./project.js";
import type { Canvas, Diagnostic } from "./types.js";

export { escapeHtml };

export function resolveColor(
  ref: ColorRef | undefined,
  style: StylePack,
  fallback: keyof StylePack["colors"],
): string {
  if (ref === undefined) return style.colors[fallback];
  return ref.startsWith("#") ? ref : style.colors[ref as keyof StylePack["colors"]];
}

/** What the compiler tells a component about the animations that touch its markup. */
export interface MarkupNeeds {
  /** Text units that some animation moves. Lines always exist; words and chars only if used. */
  words: boolean;
  chars: boolean;
  /** The unit that gets a clipping wrapper, if any. */
  maskUnit?: "lines" | "words" | "chars" | "items" | undefined;
  /** Whether the layer is an overlay that the camera must not move. */
  fixed: boolean;
}

export interface BuildContext {
  canvas: Canvas;
  style: StylePack;
  sceneId: string;
  layerId: string;
  /** Prefix that keeps element ids unique across scenes mounted on one page. */
  ns: string;
  layout: ResolvedLayout;
  needs: MarkupNeeds;
  /** The final text of a count animation, for measuring. */
  counterText?: string | undefined;
  /** Maps a project relative asset path to the path used in the render project. */
  asset: (src: string) => string;
  /** Reads a project file (data, code), refusing paths outside the project. */
  read?: ((src: string) => Uint8Array) | undefined;
  /** The layers of this scene that a pen draws, with the selector of their strokes and when. */
  pen?: { id: string; sel: string; at: number; duration: number }[] | undefined;
  /** Where the scene starts in the film, in seconds, and the film's frame rate. */
  filmStart?: number | undefined;
  fps?: number | undefined;
  /** Phonemes per speaker in film seconds, from the voice step. */
  speech?: Record<string, [string, number, number][]> | undefined;
  /** Fonts used by text a component sets itself; filled in by buildLayer. */
  usedFonts?: FontFile[] | undefined;
}

export function elementId(ctx: BuildContext): string {
  return `${ctx.ns}-${ctx.layerId}`;
}

export function diagnostic(
  ctx: BuildContext,
  severity: Diagnostic["severity"],
  code: string,
  message: string,
  fix?: string,
): Diagnostic {
  return {
    severity,
    code,
    scene: ctx.sceneId,
    layer: ctx.layerId,
    message,
    ...(fix ? { fix } : {}),
  };
}

export function alignToText(align: "start" | "center" | "end"): "left" | "center" | "right" {
  return align === "start" ? "left" : align === "center" ? "center" : "right";
}

export function textToAlign(align: "left" | "center" | "right"): "start" | "center" | "end" {
  return align === "left" ? "start" : align === "center" ? "center" : "end";
}

export function uniqueFonts(fonts: FontFile[]): FontFile[] {
  const seen = new Set<string>();
  return fonts.filter((f) => {
    // One @font-face per file: a variable file serves every weight and axis setting.
    const key = f.source;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type { Aspect };

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const channel = (shift: number) => {
    const c = ((n >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

/**
 * Text protection (R1): a soft glow behind text in the pack color that contrasts with the text,
 * so a line stays readable over a busy ground (chrome, a grid, a gradient). Empty when the pack
 * does not protect text or a color is not a plain hex.
 */
export function protectionCss(
  textColor: string,
  candidates: readonly string[],
  strength: number,
): string {
  const hex = /^#[0-9a-f]{6}$/i;
  if (strength <= 0 || !hex.test(textColor)) return "";
  const halo = candidates
    .filter((c) => hex.test(c))
    .sort((a, b) => contrastRatio(b, textColor) - contrastRatio(a, textColor))[0];
  if (!halo || contrastRatio(halo, textColor) < 3) return "";
  const n = Number.parseInt(halo.slice(1, 7), 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  const a = (k: number) => Math.round(Math.min(1, strength * k) * 1000) / 1000;
  return `text-shadow:0 0 0.12em rgba(${rgb},${a(0.9)}),0 0 0.4em rgba(${rgb},${a(0.7)}),0 0 0.9em rgba(${rgb},${a(0.45)})`;
}

/** WCAG contrast ratio between two 6 digit hex colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Small text in a pack color (an eyebrow in the accent, a source line in the muted ink) must stay
 * readable on the pack's grounds, which may be gradients. Mixes the color toward the pack ink in
 * small steps until it reaches `min` against the worst of the grounds. Colors that already pass
 * are returned unchanged, so packs with strong accents keep their look.
 */
export function legibleOnGrounds(
  color: string,
  ink: string,
  grounds: readonly string[],
  min = 4.8,
): string {
  const hex = /^#[0-9a-f]{6}$/i;
  if (!hex.test(color) || !hex.test(ink)) return color;
  const ok = grounds.filter((g) => hex.test(g));
  const worst = (c: string) => Math.min(...ok.map((g) => contrastRatio(c, g)));
  if (ok.length === 0 || worst(color) >= min) return color;
  const channels = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const a = channels(color);
  const b = channels(ink);
  for (let step = 1; step <= 20; step++) {
    const k = step / 20;
    const mixed = `#${a
      .map((v, i) =>
        Math.round(v + ((b[i] as number) - v) * k)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
    if (worst(mixed) >= min) return mixed;
  }
  return ink;
}

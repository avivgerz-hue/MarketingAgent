import type { StyleOverrides, VideoJson } from "@marketingagent/schema";
import { EditRefusal } from "./types.js";

export const clone = <T>(value: T): T => structuredClone(value);
export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
export const round = (n: number, places = 3): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** The video's style overrides, created when missing. Mutates the video you pass. */
export function overrides(video: VideoJson): StyleOverrides {
  video.style.overrides ??= {};
  return video.style.overrides;
}

/** A quoted piece of the request, in the case it was typed. */
export function quoted(raw: string): string | undefined {
  const m = raw.match(/["“”‘’']([^"“”‘’]+?)["“”‘’'](?=\s|$|[.,;!?])/);
  return m?.[1]?.trim();
}

/** The part of the request after a word, in the case typed: `textAfter(raw, "to")`. */
export function textAfter(raw: string, word: string): string | undefined {
  const m = raw.match(new RegExp(`\\b${word}\\b\\s+(.+)$`, "i"));
  return m?.[1]?.trim().replace(/^["“‘']|["”’'.]$/g, "");
}

// ---- colors -----------------------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const part = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** `amount` of the way from a to b. */
export function mixHex(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex([ar + (br - ar) * amount, ag + (bg - ag) * amount, ab + (bb - ab) * amount]);
}

export function luminance(hex: string): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const COLOR_NAMES: Record<string, string> = {
  red: "#e5322d",
  orange: "#f58220",
  amber: "#ffb000",
  yellow: "#ffd400",
  lime: "#9be21f",
  green: "#22b573",
  teal: "#0fb5ae",
  cyan: "#1ec8f0",
  blue: "#2f6bff",
  indigo: "#4b3fd6",
  purple: "#8a4fff",
  violet: "#8a4fff",
  magenta: "#e0239f",
  pink: "#ff5fa2",
  coral: "#ff6b57",
  gold: "#d9a520",
  white: "#ffffff",
  black: "#0a0a0a",
};

export function colorFromWords(text: string): string | undefined {
  const hex = text.match(/#[0-9a-f]{6}\b/i);
  if (hex) return hex[0].toLowerCase();
  for (const [name, value] of Object.entries(COLOR_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return value;
  }
  return undefined;
}

// ---- steps ------------------------------------------------------------------------------------

export function stepUp<T>(list: readonly T[], value: T, by = 1): T {
  const i = list.indexOf(value);
  return list[clamp(Math.max(i, 0) + by, 0, list.length - 1)] as T;
}

export function refuse(message: string, fix?: string): never {
  throw new EditRefusal(message, fix);
}

/** Takes the first number in the words: "by 5 seconds" gives 5. */
export function numberIn(text: string): number | undefined {
  const m = text.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : undefined;
}

/** Plain words for a few numbers people say. */
const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
};
export function amountIn(text: string): number | undefined {
  const n = numberIn(text);
  if (n !== undefined) return n;
  for (const [word, value] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`).test(text)) return value;
  }
  return undefined;
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

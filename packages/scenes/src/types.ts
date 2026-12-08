import type { Aspect } from "@marketingagent/schema";
import type { FontFile } from "./fonts.js";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Canvas {
  width: number;
  height: number;
  aspect: Aspect;
  /** Pixels per design pixel. Design sizes are written for a 1080 pixel short side. */
  unit: number;
  /** Ratio of the letterbox window (for example 2.39), when the film has one. */
  letterbox?: number | undefined;
}

export interface Diagnostic {
  severity: "error" | "warning";
  /** Stable machine readable code, for example text-overflow. */
  code: string;
  scene?: string | undefined;
  layer?: string | undefined;
  message: string;
  fix?: string | undefined;
}

/** What a component hands back: markup, where it sits, and what animations can grab. */
export interface Built {
  /** The layer's root element. Absolutely positioned in canvas pixels. */
  html: string;
  /** The rectangle the layer was given on the grid. */
  box: Rect;
  /** The rectangle its visible content actually covers. Used for overlap and clip checks. */
  ink: Rect;
  /** Size of the layer element in pixels. */
  size: { width: number; height: number };
  units: {
    lines?: string;
    words?: string;
    chars?: string;
    items?: string;
    /** Value labels and the like: text that arrives after the thing it labels. */
    labels?: string;
    /** Callouts and annotations, which arrive on their own cues. */
    notes?: string;
    paths?: string;
    counter?: string;
  };
  /** How many of each unit exist, so stagger timing can be checked before rendering. */
  counts?: Partial<
    Record<"lines" | "words" | "chars" | "items" | "labels" | "notes" | "paths", number>
  >;
  fonts: FontFile[];
  /** CSS this component needs on the page, for example the math typesetter's. Added once. */
  css?: string | undefined;
  /** Extra files the markup refers to (fonts, images), keyed by project path. */
  files?: Record<string, Uint8Array> | undefined;
  /** Geometry a component reports for others (a device's screen rectangle, for example). */
  meta?: Record<string, unknown> | undefined;
  /** Words a viewer has to read, for the hold time rule. */
  readWords: number;
  /** What a text layer says and how it is set, for the contrast and narration checks. */
  text?:
    | {
        value: string;
        color: string;
        sizePx: number;
        role: string;
        lines: { text: string; width: number }[];
      }
    | undefined;
  diagnostics: Diagnostic[];
}

export function round(value: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

export function px(value: number): string {
  return `${round(value)}px`;
}

import {
  type Animation,
  type Box,
  type ColorRef,
  type Layer,
  type Layout,
  type LocalTime,
  LocalTimeSchema,
  type Role,
} from "@marketingagent/schema";
import { z } from "zod";

/** Shared building blocks of the templates: layout helpers, layer constructors, common params. */

export const localTime = LocalTimeSchema;
export type { LocalTime };

export const box = (col: number, span: number, row: number, rows: number): Box => ({
  col,
  span,
  row,
  rows,
});

interface PlaceOptions {
  align?: "start" | "center" | "end";
  valign?: "start" | "center" | "end";
  /** Use the social frame (clear of platform UI) on 9:16. */
  social?: boolean;
  frame?: "full" | "action" | "title";
  overlap?: boolean;
}

/**
 * A layout for the three aspect ratios: the 16:9 box, the 9:16 box and (optionally) the 1:1 box.
 * Without a 1:1 box the 16:9 one is used; a square canvas is closer to the wide layout once the
 * grid is stretched, and `check` reports any template where it is not.
 */
export function L(wide: Box, tall?: Box, square?: Box, o: PlaceOptions = {}): Layout {
  const out: Layout = {
    box: wide,
    ...(o.frame ? { frame: o.frame } : {}),
    ...(o.align ? { align: o.align } : {}),
    ...(o.valign ? { valign: o.valign } : {}),
    ...(o.overlap ? { overlap: true } : {}),
  };
  const at: NonNullable<Layout["at"]> = {};
  if (tall || o.social) {
    at["9:16"] = {
      ...(tall ? { box: tall } : {}),
      ...(o.social ? { frame: "social" as const } : {}),
    };
  }
  // A square canvas is nearer to the tall layout (full width columns, stacked) than to the wide one.
  if (square || tall) at["1:1"] = { box: square ?? (tall as Box) };
  if (Object.keys(at).length > 0) out.at = at;
  return out;
}

/**
 * Where a piece goes. In 9:16 it sits in the social frame above the caption rows. A film that burns
 * in no captions gets the wider, taller stage that the platforms still leave clear (columns 2 to 10
 * and rows 3 to 9 of the whole frame, x 90 to 900 and y 320 to 1440 at 1080 by 1920), so type is
 * larger and sits nearer the middle of the phone.
 */
export function place(
  scene: { captions?: boolean | undefined },
  wide: Box,
  tall: Box,
  stage: [row: number, rows: number],
  options: PlaceOptions & { square?: Box } = {},
): Layout {
  const { square, ...rest } = options;
  const layout = L(wide, tall, square, { ...rest, social: true });
  if (scene.captions !== false) return layout;
  const [row, rows] = stage;
  return { ...layout, at: { ...layout.at, "9:16": { box: box(2, 9, row, rows), frame: "full" } } };
}

/** An entrance with the pack's own signature move, from a time. */
export const enter = (at: LocalTime, extra: Partial<Animation> = {}): Animation => ({
  preset: "auto",
  at,
  ...extra,
});

export const anim = (
  preset: Animation["preset"],
  at: LocalTime,
  extra: Partial<Animation> = {},
): Animation => ({
  preset,
  at,
  ...extra,
});

type Extra = Partial<
  Pick<Layer, "in" | "out" | "during" | "layout" | "depth" | "camera" | "hidden">
>;

/** A layer of any component. The cast is the one place the helpers trust their callers. */
export function layer(
  id: string,
  component: Layer["component"],
  props: object,
  extra: Extra = {},
): Layer {
  return { id, component, props, ...extra } as Layer;
}

export interface TextOptions extends Extra {
  role?: Role;
  color?: ColorRef;
  emphasis?: ColorRef;
  align?: "left" | "center" | "right";
  scale?: number;
  fit?: "none" | "shrink" | "fill";
  maxLines?: number;
  weight?: number;
  font?: "display" | "text" | "accent";
  case?: "none" | "upper";
  balance?: boolean;
  tracking?: number;
  leading?: number;
  /** SVG path data in a 0 to 100 box: set the text along it. */
  path?: string;
}

/** Text that is centered or right aligned also anchors its block there, or it hugs the left edge. */
function anchored(layout: Layout | undefined, align: TextOptions["align"]): Layout | undefined {
  if (!layout || layout.align || !align || align === "left") return layout;
  return { ...layout, align: align === "center" ? "center" : "end" };
}

export function text(id: string, value: string, o: TextOptions = {}): Layer {
  const { in: i, out, during, layout, depth, camera, hidden, ...props } = o;
  return layer(id, "text", { text: value, ...props }, {
    in: i,
    out,
    during,
    layout: anchored(layout, o.align),
    depth,
    camera,
    hidden,
  } as Extra);
}

export function title(id: string, value: string, o: TextOptions = {}): Layer {
  const { in: i, out, during, layout, depth, camera, hidden, ...props } = o;
  return layer(id, "title", { text: value, ...props }, {
    in: i,
    out,
    during,
    layout: anchored(layout, o.align),
    depth,
    camera,
    hidden,
  } as Extra);
}

/** Drops keys whose value is undefined, so optional params never reach the schema as undefined. */
export function clean<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** The background every scene starts with. */
export function background(tone: Tone | undefined = "ground"): Layer {
  if (tone === "accent") return layer("bg", "background", { kind: "solid", color: "accent" });
  if (tone === "accent2") return layer("bg", "background", { kind: "solid", color: "accent2" });
  if (tone === "ink") return layer("bg", "background", { kind: "solid", color: "ink" });
  if (tone === "lift")
    return layer("bg", "background", {
      kind: "duotone",
      color: "ground",
      to: "groundLift",
      angle: 160,
    });
  return layer("bg", "background", { kind: "pack" });
}

export type Tone = "ground" | "lift" | "accent" | "accent2" | "ink";
export const ToneParam = z
  .enum(["ground", "lift", "accent", "accent2", "ink"])
  .optional()
  .describe(
    "Background: the pack's own ground (default), a lifted duotone, or a solid accent or ink.",
  );

/** The color of text that sits on a tone of background. */
export function inkOn(tone: Tone | undefined): {
  color: ColorRef;
  emphasis: ColorRef;
  muted: ColorRef;
} {
  if (tone === "accent" || tone === "accent2" || tone === "ink") {
    return { color: "ground", emphasis: tone === "ink" ? "accent" : "ink", muted: "ground" };
  }
  return { color: "ink", emphasis: "accent", muted: "muted" };
}

// ---- common parameters -----------------------------------------------------------------------

export const Words = (what: string, max = 120) => z.string().min(1).max(max).describe(what);

export const AlignParam = z
  .enum(["left", "center"])
  .optional()
  .describe("Text alignment. Default: left.");

/** Splits a number of seconds across items: the time each item enters after `start`. */
export function steps(count: number, start: number, gap: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.round((start + i * gap) * 1000) / 1000);
}

/** A timing for item i of n: a given LocalTime, or `start + i * gap`. */
export function timeOf(
  given: LocalTime | undefined,
  i: number,
  start: number,
  gap: number,
): LocalTime {
  return given ?? Math.round((start + i * gap) * 1000) / 1000;
}

/**
 * The gap between the steps of a build. With the scene's length known, the steps spread over the
 * first 65 percent of it (never slower than `most` seconds a step), so a long scene keeps
 * unfolding; without it, the template's own rhythm.
 */
export function paceGap(
  seconds: number | undefined,
  steps: number,
  start: number,
  base: number,
  most = 2.4,
): number {
  if (seconds === undefined || steps < 2) return base;
  const spread = (seconds * 0.65 - start) / (steps - 1);
  return Math.round(Math.max(base, Math.min(most, spread)) * 1000) / 1000;
}

/**
 * The moments a long scene gives its subject a small beat (a bump, a ring), so a scene that holds
 * for many seconds keeps showing something new: one every `every` seconds from `first`, none in
 * the last `tail` seconds, which belong to reading and the exit. Empty for a short scene or when
 * the length is not known.
 */
export function holdBeats(
  seconds: number | undefined,
  first: number,
  every = 2.4,
  tail = 1.2,
): number[] {
  if (seconds === undefined) return [];
  const out: number[] = [];
  for (let t = first; t <= seconds - tail; t += every) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/**
 * An entrance for one unit of a layer, inside its `during` list. This is how a diagram's steps,
 * a chart's labels or a list's rows arrive at the moments the narration reaches them.
 */
export function reveal(
  unit: "items" | "paths" | "labels" | "notes" | "lines" | "words" | "chars",
  index: number,
  at: LocalTime,
  preset: Animation["preset"] = "pop",
  extra: Partial<Animation> = {},
): Animation {
  return { preset, unit, only: [index], enter: true, at, ...extra };
}

/** A time moved by some seconds. Markers carry the shift as their own offset. */
export function shift(time: LocalTime, seconds: number): LocalTime {
  if (typeof time === "number") return Math.max(0, Math.round((time + seconds) * 1000) / 1000);
  if ("fromEnd" in time) return { ...time, offset: (time.offset ?? 0) + seconds };
  return { ...time, offset: (time.offset ?? 0) + seconds };
}

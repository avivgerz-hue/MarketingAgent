import {
  type AnimatorMeta,
  type MotionPrinciples,
  type PlanAnimation,
  principlesFromVector,
  TEXT_ANIMATORS,
  type Unit,
} from "@marketingagent/motion";
import { iconPathData } from "@marketingagent/scenes";
import type {
  Animation,
  MoveSpec,
  ResolvedScene,
  Role,
  StylePack,
  VideoJson,
} from "@marketingagent/schema";
import { resolveLocalTime } from "@marketingagent/schema";

export type Slot = "in" | "out" | "during";

const principlesCache = new WeakMap<object, MotionPrinciples>();

/** What the pack's motion vector means in numbers. One answer per pack, shared by the compiler and the critic. */
export function principlesOf(style: StylePack): MotionPrinciples {
  let found = principlesCache.get(style.motion);
  if (!found) {
    found = principlesFromVector(style.motion.vector);
    principlesCache.set(style.motion, found);
  }
  return found;
}

/** Entrances that can pull back first (a text line rising through its mask cannot, it looks like a glitch). */
const PULLS_BACK: ReadonlySet<string> = new Set(["slide", "drop"]);
const STRETCHES: ReadonlySet<string> = new Set(["slide", "pop", "drop", "bump"]);

/** Presets that clip their movement to a line by default when they move text. */
const MASKED_BY_DEFAULT = new Set(["rise", "drop", "count", "swap"]);

const DEFAULT_DIRECTION: Record<string, PlanAnimation["direction"]> = {
  rise: "up",
  drop: "down",
  slide: "left",
  wipe: "right",
  grow: "right",
  reveal: "right",
};

export interface LayerKind {
  isText: boolean;
  isList: boolean;
  /** The key into the pack's entrance and exit tables: a type role, or the component name. */
  moveKey: keyof StylePack["motion"]["entrance"];
  /** Pixels per design pixel of the canvas, to scale design pixel values such as blur. */
  canvasUnit: number;
}

/** The type role a text layer has, so the pack's per role entrance applies. */
export function moveKeyFor(
  component: string,
  role: Role | undefined,
): keyof StylePack["motion"]["entrance"] {
  if (component === "text") return role ?? "body";
  if (component === "title") return role ?? "display";
  if (component === "list") return "list";
  if (component === "shape" || component === "icon" || component === "image") return component;
  return "shape";
}

/** The font-variation-settings strings for an axis animation. Both ends must list the same axes. */
function axisStrings(axes: NonNullable<Animation["axes"]>): { from: string; to: string } {
  const tags = Object.keys(axes.from).sort();
  const other = Object.keys(axes.to).sort();
  if (tags.join() !== other.join()) {
    throw new Error(
      `The axis animation lists ${tags.join(", ")} in "from" but ${other.join(", ")} in "to". Both ends need the same axes.`,
    );
  }
  const text = (values: Record<string, number>) =>
    tags.map((tag) => `"${tag}" ${values[tag]}`).join(", ");
  return { from: text(axes.from), to: text(axes.to) };
}

/** An authored animation with the pack's signature move filled in for `auto`. */
function withPackMove(anim: Animation, slot: Slot, kind: LayerKind, style: StylePack): Animation {
  if (anim.preset !== "auto") return anim;
  if (slot === "during") {
    throw new Error('"auto" is for entrances and exits. Give a "during" animation a real preset.');
  }
  const table = slot === "in" ? style.motion.entrance : style.motion.exit;
  const spec: MoveSpec = table[kind.moveKey];
  const merged: Record<string, unknown> = { ...spec };
  for (const [key, value] of Object.entries(anim)) if (value !== undefined) merged[key] = value;
  merged.preset = spec.preset;
  return merged as unknown as Animation;
}

/**
 * A kinetic typography animator becomes a complete animation: the pack decides how long it takes,
 * how far apart its pieces start and which ease it uses; an animator built on a base preset (a mask
 * rise, a blur in) becomes that preset, so masks and units are built the usual way.
 */
function withAnimator(
  anim: Animation,
  slot: Slot,
  style: StylePack,
): { anim: Animation; meta: AnimatorMeta } | undefined {
  if (anim.preset !== "animate") return undefined;
  const meta = anim.animator ? TEXT_ANIMATORS[anim.animator] : undefined;
  if (!meta) {
    throw new Error(
      `The animate preset needs an "animator" from the library${anim.animator ? ` and "${anim.animator}" is not in it` : ""}. Run \`marketingagent animators list\`.`,
    );
  }
  if (!meta.slots.includes(slot)) {
    throw new Error(
      `The "${meta.id}" animator plays in ${meta.slots.join(" and ")}, not in "${slot}".`,
    );
  }
  const tokens = style.motion;
  const ease =
    meta.ease === "enter"
      ? tokens.ease.enter
      : meta.ease === "move"
        ? tokens.ease.move
        : meta.ease === "spring"
          ? "spring"
          : "drift";
  const staggerEach =
    meta.stagger === "none"
      ? 0
      : Number((tokens.stagger[meta.stagger] * (meta.staggerScale ?? 1)).toFixed(4));
  const merged: Record<string, unknown> = {
    unit: meta.unit,
    duration: Number((tokens.duration.base * meta.durationShare).toFixed(3)),
    ease,
    stagger: staggerEach,
    ...meta.defaults,
  };
  for (const [key, value] of Object.entries(anim)) if (value !== undefined) merged[key] = value;
  merged.preset = meta.alias ?? "animate";
  merged.to = { ...(anim.to ?? {}), color: anim.to?.color ?? style.colors.accent };
  return { anim: merged as unknown as Animation, meta };
}

/** When the words of an animation can be read: at its end, or earlier for animators that read as they play. */
export function readyTime(anim: PlanAnimation, count: number): number {
  const finish = finishTime(anim, count);
  const meta = anim.animator ? TEXT_ANIMATORS[anim.animator] : undefined;
  return meta ? anim.at + (finish - anim.at) * meta.readyShare : finish;
}

/**
 * Turns an authored animation into a complete one. Every default comes from the style pack's
 * motion tokens, so changing the pack changes the feel of every animation that did not say.
 */
export function resolveAnimation(
  anim: Animation,
  slot: Slot,
  kind: LayerKind,
  scene: ResolvedScene,
  style: StylePack,
  markers: VideoJson["markers"],
  path: (string | number)[],
): PlanAnimation {
  const tokens = style.motion;
  anim = withPackMove(anim, slot, kind, style);
  const animator = withAnimator(anim, slot, style);
  if (animator) anim = animator.anim;
  const preset = anim.preset;
  if (preset === "auto") throw new Error("An auto animation was not resolved.");
  const textual = kind.isText || kind.isList;

  let unit: Unit = anim.unit ?? (kind.isList ? "items" : kind.isText ? "lines" : "block");
  const wantsMask = anim.mask ?? (textual && MASKED_BY_DEFAULT.has(preset));
  if (preset === "count") unit = "lines";
  // A masked move of a whole text block is a move of its lines, so each line gets its clip.
  if (kind.isText && unit === "block" && wantsMask) unit = "lines";

  const duration =
    anim.duration ?? (slot === "out" ? tokens.duration.fast + 0.1 : tokens.duration.base);
  const ease =
    anim.ease ??
    (preset === "drop"
      ? "backOut"
      : preset === "pop" || preset === "punch"
        ? "spring"
        : preset === "type"
          ? "drift"
          : slot === "in"
            ? tokens.ease.enter
            : slot === "out"
              ? tokens.ease.exit
              : tokens.ease.move);
  const stagger =
    anim.stagger ??
    (unit === "block"
      ? 0
      : tokens.stagger[unit === "labels" || unit === "notes" || unit === "paths" ? "items" : unit]);

  let at: number;
  if (anim.at !== undefined) at = resolveLocalTime(anim.at, scene, markers, path);
  else if (slot === "out") at = scene.duration - duration;
  else at = 0;

  const out: PlanAnimation = {
    preset,
    at,
    duration,
    ease,
    unit,
    stagger: unit === "block" ? 0 : stagger,
    from: anim.from,
    direction: anim.direction ?? DEFAULT_DIRECTION[preset],
    distance: anim.distance,
    mask: wantsMask && textual,
    overshoot:
      anim.overshoot ??
      (preset === "pop" || preset === "bump" || preset === "drop" || preset === "punch"
        ? tokens.overshoot
        : undefined),
    scale: anim.scale,
    rotate: anim.rotate,
    to: anim.to,
    times: anim.times,
    only: anim.only,
    enter: anim.enter,
    seed: seedOf(path),
    blur: preset === "blur" ? (anim.blur ?? 24) * kind.canvasUnit : undefined,
    axes: anim.axes
      ? "from" in anim.axes && typeof anim.axes.from === "string"
        ? (anim.axes as unknown as { from: string; to: string })
        : axisStrings(anim.axes)
      : undefined,
    count: anim.count ? { ...anim.count, from: anim.count.from ?? 0 } : undefined,
    ...(animator ? { animator: animator.meta.id } : {}),
    ...(preset === "reshape"
      ? { path: anim.path ?? (anim.icon ? iconPathData(anim.icon) : undefined) }
      : {}),
    shape: anim.shape,
    amplitude: anim.amplitude !== undefined ? anim.amplitude * kind.canvasUnit : undefined,
    morph: anim.morph,
  };
  // The pack's motion vector fills in the principles the author did not set.
  const principles = principlesOf(style);
  if (principles.overshoot > 0 && (preset === "pop" || preset === "drop" || preset === "punch")) {
    out.settle = principles.settleSec;
  }
  if (slot === "in" && PULLS_BACK.has(preset) && principles.anticipation >= 0.08) {
    out.anticipate = anim.anticipate ?? principles.anticipation;
  } else if (anim.anticipate !== undefined) out.anticipate = anim.anticipate;
  if (preset === "slide" || preset === "tween") {
    const arc = anim.arc ?? (slot === "in" && preset === "slide" ? principles.arc : 0);
    if (Math.abs(arc) >= 0.04) out.arc = arc;
    const drag = anim.drag ?? (slot === "in" && preset === "slide" ? principles.drag : 0);
    if (drag >= 1) out.drag = drag;
  }
  if (STRETCHES.has(preset)) {
    const squash = anim.squash ?? (slot === "in" ? principles.squash : 0);
    if (squash > 0) out.squash = squash;
  }
  return out;
}

/** A number from where an animation sits in the file, so seeded effects repeat exactly. */
export function seedOf(path: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of path.join("/")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The time a staggered animation finishes, given how many units it moves. */
export function finishTime(anim: PlanAnimation, count: number): number {
  const stagger = anim.stagger ?? 0;
  return anim.at + anim.duration + stagger * Math.max(0, count - 1);
}

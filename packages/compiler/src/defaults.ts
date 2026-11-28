import type { PlanAnimation, Unit } from "@marketingagent/motion";
import type { Animation, ResolvedScene, StylePack, VideoJson } from "@marketingagent/schema";
import { resolveLocalTime } from "@marketingagent/schema";

export type Slot = "in" | "out" | "during";

/** Presets that clip their movement to a line by default when they move text. */
const MASKED_BY_DEFAULT = new Set(["rise", "drop", "count"]);

const DEFAULT_DIRECTION: Record<string, PlanAnimation["direction"]> = {
  rise: "up",
  drop: "down",
  slide: "left",
  wipe: "right",
  grow: "right",
};

export interface LayerKind {
  isText: boolean;
  isList: boolean;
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
  const preset = anim.preset;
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
      : preset === "pop"
        ? "spring"
        : slot === "in"
          ? tokens.ease.enter
          : slot === "out"
            ? tokens.ease.exit
            : tokens.ease.move);
  const stagger = anim.stagger ?? (unit === "block" ? 0 : tokens.stagger[unit]);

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
      (preset === "pop" || preset === "bump" || preset === "drop" ? tokens.overshoot : undefined),
    scale: anim.scale,
    rotate: anim.rotate,
    to: anim.to,
    times: anim.times,
    count: anim.count ? { ...anim.count, from: anim.count.from ?? 0 } : undefined,
  };
  return out;
}

/** The time a staggered animation finishes, given how many units it moves. */
export function finishTime(anim: PlanAnimation, count: number): number {
  const stagger = anim.stagger ?? 0;
  return anim.at + anim.duration + stagger * Math.max(0, count - 1);
}

import type { TransitionKind } from "@marketingagent/motion";

export type Travel = "left" | "right" | "up" | "down";

/** The way each transition travels when the film does not say. */
export const DEFAULT_DIRECTION: Record<TransitionKind, Travel> = {
  push: "left",
  cover: "left",
  reveal: "left",
  wipe: "right",
  dissolve: "left",
  "match-cut": "left",
  "mask-wipe": "right",
  "zoom-through": "left",
  "shape-morph": "left",
  "whip-pan": "left",
  "ink-reveal": "right",
  "paper-reveal": "right",
  "light-sweep": "right",
  glitch: "right",
  iris: "right",
  "split-open": "right",
  "luma-dissolve": "right",
  blinds: "right",
  flip: "right",
  dip: "left",
  flash: "left",
  "magic-move": "left",
  "zoom-into": "left",
  carry: "right",
};

/** Transitions whose direction is something the eye follows across the cut. */
const TRAVELS: ReadonlySet<string> = new Set([
  "push",
  "cover",
  "reveal",
  "wipe",
  "whip-pan",
  "mask-wipe",
  "carry",
  "paper-reveal",
  "light-sweep",
]);

/**
 * The direction things keep travelling across a cut, or undefined when the transition has none
 * (a dissolve, an iris). Used for directional continuity: what leaves to the right enters
 * moving right.
 */
export function flowOfTransition(
  transition: { type: string; direction?: Travel | undefined } | undefined,
): Travel | undefined {
  if (!transition || !TRAVELS.has(transition.type)) return undefined;
  return transition.direction ?? DEFAULT_DIRECTION[transition.type as TransitionKind];
}

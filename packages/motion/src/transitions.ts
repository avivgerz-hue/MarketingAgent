import { resolveEase } from "./easing.js";
import type { Direction } from "./presets.js";
import type { Timeline } from "./timeline.js";

export interface TransitionPlan {
  type: "push" | "wipe" | "cover" | "reveal" | "dissolve";
  /** The way the content travels. */
  direction: Direction;
  ease: string;
  /** Start in seconds on the page's clock. May be before 0 when only a slice of it is rendered. */
  at: number;
  duration: number;
  /** Selectors of the elements holding the outgoing and the incoming scene. */
  from: string;
  to: string;
  size: { width: number; height: number };
}

const SIGN: Record<Direction, 1 | -1> = { left: -1, up: -1, right: 1, down: 1 };
const horizontal = (d: Direction) => d === "left" || d === "right";

const CLIP_HIDDEN: Record<Direction, string> = {
  right: "inset(0% 100% 0% 0%)",
  left: "inset(0% 0% 0% 100%)",
  down: "inset(0% 0% 100% 0%)",
  up: "inset(100% 0% 0% 0%)",
};

/**
 * Choreographs the two scene elements of a transition. Both scenes are live while it runs, so
 * everything stays sharp, and every motion is eased. Parallax between the two layers is what
 * makes the cover and reveal read as depth.
 */
export function applyTransition(tl: Timeline, plan: TransitionPlan): void {
  const ease = resolveEase(plan.ease as Parameters<typeof resolveEase>[0]);
  const { at, duration } = plan;
  const opts = { at, duration, ease };
  const dir = plan.direction;
  const axis = horizontal(dir) ? "x" : "y";
  const span = horizontal(dir) ? plan.size.width : plan.size.height;
  const travel = SIGN[dir] * span;

  switch (plan.type) {
    case "push":
      tl.fromTo(plan.from, { [axis]: 0 }, { [axis]: travel }, opts);
      tl.fromTo(plan.to, { [axis]: -travel }, { [axis]: 0 }, opts);
      break;
    case "cover":
      tl.fromTo(plan.to, { [axis]: -travel }, { [axis]: 0 }, opts);
      tl.fromTo(plan.from, { [axis]: 0 }, { [axis]: travel * 0.25 }, opts);
      break;
    case "reveal":
      tl.fromTo(plan.from, { [axis]: 0 }, { [axis]: travel }, opts);
      tl.fromTo(plan.to, { [axis]: -travel * 0.25 }, { [axis]: 0 }, opts);
      break;
    case "wipe":
      tl.fromTo(plan.to, { clipPath: CLIP_HIDDEN[dir] }, { clipPath: "inset(0% 0% 0% 0%)" }, opts);
      break;
    case "dissolve":
      tl.fromTo(plan.to, { opacity: 0, scale: 1.05 }, { opacity: 1, scale: 1 }, opts);
      tl.fromTo(plan.from, { scale: 1 }, { scale: 0.97 }, opts);
      break;
  }
}

/** The stacking order for a transition: reveal puts the outgoing scene on top, the rest the incoming. */
export function incomingOnTop(type: TransitionPlan["type"]): boolean {
  return type !== "reveal";
}

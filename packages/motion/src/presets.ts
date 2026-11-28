import { Camera, type CameraMove } from "./camera.js";
import { type EaseFn, eases, resolveEase, springByOvershoot } from "./easing.js";
import type { NumberFormat } from "./format.js";
import type { Value } from "./interpolate.js";
import { Timeline } from "./timeline.js";

/**
 * Compositions do not contain animation code. They contain a plan: plain data that says which
 * preset moves which elements, when, and how. This file turns a plan into a timeline. The
 * compiler resolves every default and every marker into seconds before the plan is written, so
 * nothing here guesses.
 */

export type Direction = "left" | "right" | "up" | "down";
export type Unit = "block" | "lines" | "words" | "chars" | "items";

export interface PlanAnimation {
  preset:
    | "rise"
    | "slide"
    | "pop"
    | "wipe"
    | "drop"
    | "grow"
    | "draw"
    | "count"
    | "drift"
    | "push-in"
    | "bump"
    | "tween"
    | "highlight";
  /** Seconds after the scene starts. */
  at: number;
  duration: number;
  ease: string;
  unit: Unit;
  stagger?: number | undefined;
  from?: "start" | "end" | "center" | undefined;
  direction?: Direction | undefined;
  distance?: number | undefined;
  mask?: boolean | undefined;
  overshoot?: number | undefined;
  scale?: number | undefined;
  rotate?: number | undefined;
  to?:
    | {
        x?: number | undefined;
        y?: number | undefined;
        scale?: number | undefined;
        rotate?: number | undefined;
        color?: string | undefined;
      }
    | undefined;
  count?: ({ from: number; to: number } & NumberFormat) | undefined;
  /** For highlight: when each unit lights up, in seconds into the scene. */
  times?: number[] | undefined;
}

export interface PlanLayer {
  id: string;
  /** Selector of the layer's element. */
  selector: string;
  /** Layer box in pixels. */
  size: { width: number; height: number };
  /** Selectors for each kind of unit inside the layer. */
  units: Partial<Record<Exclude<Unit, "block">, string>> & { paths?: string; counter?: string };
  in?: PlanAnimation | undefined;
  out?: PlanAnimation | undefined;
  during?: PlanAnimation[] | undefined;
}

export interface ScenePlan {
  /** Visible length in seconds. */
  duration: number;
  /** Where in the scene's own time the first visible frame sits. */
  offset: number;
  layers: PlanLayer[];
  camera?:
    | {
        world: string;
        size: { width: number; height: number };
        start?:
          | {
              x?: number | undefined;
              y?: number | undefined;
              zoom?: number | undefined;
              rotate?: number | undefined;
            }
          | undefined;
        moves: CameraMove[];
      }
    | undefined;
}

export interface RunOptions {
  resolve?: ((selector: string) => unknown[]) | undefined;
  readInitial?: ((target: unknown, property: string) => Value | undefined) | undefined;
}

/** Direction of travel to the sign of the starting offset: entering upward starts below. */
const SIGN: Record<Direction, 1 | -1> = { up: 1, left: 1, down: -1, right: -1 };
const horizontal = (d: Direction) => d === "left" || d === "right";

function easeFor(name: string, overshoot: number | undefined): EaseFn {
  if (
    overshoot !== undefined &&
    overshoot > 0 &&
    (name === "spring" || name === "springSoft" || name === "springBouncy")
  ) {
    return springByOvershoot(overshoot).ease;
  }
  return resolveEase(name as keyof typeof eases);
}

/**
 * How far a unit has to travel through its mask to be completely hidden. The mask is padded so
 * descenders and accents are not cut (more below than above), so a plain 100 percent is not
 * enough: the tops of tall letters would peek out as small dashes. Signs follow SIGN: positive
 * moves down or right.
 */
function maskHiddenPercent(direction: 1 | -1, isHorizontal: boolean): number {
  if (isHorizontal) return 128 * direction;
  return direction > 0 ? 165 : -135;
}

const CLIP_HIDDEN: Record<Direction, string> = {
  right: "inset(0% 100% 0% 0%)",
  left: "inset(0% 0% 0% 100%)",
  down: "inset(0% 0% 100% 0%)",
  up: "inset(100% 0% 0% 0%)",
};
/** The opposite edge: where the clip ends up when the content leaves in the same direction. */
const CLIP_GONE: Record<Direction, string> = {
  right: "inset(0% 0% 0% 100%)",
  left: "inset(0% 100% 0% 0%)",
  down: "inset(100% 0% 0% 0%)",
  up: "inset(0% 0% 100% 0%)",
};
const CLIP_SHOWN = "inset(0% 0% 0% 0%)";
const ORIGIN: Record<Direction, string> = {
  right: "0% 50%",
  left: "100% 50%",
  down: "50% 0%",
  up: "50% 100%",
};

function apply(
  tl: Timeline,
  layer: PlanLayer,
  anim: PlanAnimation,
  slot: "in" | "out" | "during",
): void {
  const unit = anim.unit;
  const layerEls = tl.targets(layer.selector);
  const unitSelector = unit === "block" ? undefined : layer.units[unit];
  const targets = unitSelector ? tl.targets(unitSelector) : layerEls;
  if (targets.length === 0) {
    throw new Error(
      `The ${anim.preset} animation on layer "${layer.id}" found no ${unit} to move.`,
    );
  }
  const opts = {
    at: anim.at,
    duration: anim.duration,
    ease: easeFor(anim.ease, anim.overshoot),
    stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
  } as const;
  const dir: Direction = anim.direction ?? "up";
  const entering = slot === "in";

  switch (anim.preset) {
    case "rise":
    case "drop": {
      // Units travel through an invisible line. `direction` is the way they move.
      const sign = SIGN[dir];
      const axis = horizontal(dir) ? "xPercent" : "yPercent";
      const hidden = maskHiddenPercent(sign, horizontal(dir));
      const start = entering ? { [axis]: hidden } : { [axis]: 0 };
      const end = entering
        ? { [axis]: 0 }
        : { [axis]: maskHiddenPercent(sign === 1 ? -1 : 1, horizontal(dir)) };
      if (anim.mask === false) {
        const fade = {
          at: anim.at,
          duration: anim.duration * 0.45,
          ease: eases.out,
          stagger: opts.stagger,
        };
        tl.fromTo(
          targets,
          { opacity: entering ? 0 : 1 },
          { opacity: entering ? 1 : 0 },
          entering ? fade : { ...fade, at: anim.at + anim.duration * 0.55 },
        );
      }
      tl.fromTo(targets, start, end, opts);
      break;
    }
    case "slide": {
      const sign = SIGN[dir];
      const distance = anim.distance ?? 0.12;
      const axis = horizontal(dir) ? "x" : "y";
      const span = horizontal(dir) ? layer.size.width : layer.size.height;
      const hidden = sign * distance * span;
      const start = entering ? { [axis]: hidden } : { [axis]: 0 };
      const end = entering ? { [axis]: 0 } : { [axis]: -hidden };
      const fade = {
        at: anim.at,
        duration: anim.duration * 0.45,
        ease: eases.out,
        stagger: opts.stagger,
      };
      tl.fromTo(
        targets,
        { opacity: entering ? 0 : 1 },
        { opacity: entering ? 1 : 0 },
        entering ? fade : { ...fade, at: anim.at + anim.duration * 0.55 },
      );
      tl.fromTo(targets, start, end, opts);
      break;
    }
    case "pop": {
      const small = anim.scale ?? 0;
      tl.fromTo(targets, { scale: entering ? small : 1 }, { scale: entering ? 1 : small }, opts);
      if (anim.rotate) {
        tl.fromTo(
          targets,
          { rotate: entering ? anim.rotate : 0 },
          { rotate: entering ? 0 : -anim.rotate },
          opts,
        );
      }
      break;
    }
    case "wipe": {
      tl.fromTo(
        targets,
        { clipPath: entering ? CLIP_HIDDEN[dir] : CLIP_SHOWN },
        { clipPath: entering ? CLIP_SHOWN : CLIP_GONE[dir] },
        opts,
      );
      break;
    }
    case "grow": {
      const prop = horizontal(dir) ? "scaleX" : "scaleY";
      tl.set(targets, { transformOrigin: ORIGIN[dir] }, 0);
      tl.fromTo(targets, { [prop]: entering ? 0 : 1 }, { [prop]: entering ? 1 : 0 }, opts);
      break;
    }
    case "draw": {
      const paths = layer.units.paths ? tl.targets(layer.units.paths) : targets;
      tl.fromTo(paths, { draw: entering ? 0 : 1 }, { draw: entering ? 1 : 0 }, opts);
      break;
    }
    case "count": {
      if (!anim.count) throw new Error(`The count animation on layer "${layer.id}" needs "count".`);
      const counters = layer.units.counter ? tl.targets(layer.units.counter) : [];
      const target = counters[0] as { textContent: string | null } | undefined;
      if (!target) throw new Error(`Layer "${layer.id}" has no {n} to count. Put {n} in its text.`);
      tl.counter(target, { ...opts, from: anim.count.from, to: anim.count.to, format: anim.count });
      // The line rises through its mask while the number runs, so nothing shows early.
      tl.fromTo(
        targets,
        { yPercent: maskHiddenPercent(1, false) },
        { yPercent: 0 },
        { ...opts, duration: anim.duration * 0.6, ease: eases.out },
      );
      break;
    }
    case "drift": {
      const to = anim.to ?? { y: -0.04 };
      tl.fromTo(
        targets,
        { x: 0, y: 0 },
        { x: (to.x ?? 0) * layer.size.width, y: (to.y ?? 0) * layer.size.height },
        { ...opts, ease: eases.drift },
      );
      break;
    }
    case "push-in": {
      tl.fromTo(
        targets,
        { scale: 1 },
        { scale: anim.scale ?? 1.04 },
        { ...opts, ease: eases.drift },
      );
      break;
    }
    case "bump": {
      const peak = anim.scale ?? 1.08;
      const up = Math.min(0.14, anim.duration * 0.25);
      tl.fromTo(
        targets,
        { scale: 1 },
        { scale: peak },
        { at: anim.at, duration: up, ease: eases.out },
      );
      tl.fromTo(
        targets,
        { scale: peak },
        { scale: 1 },
        {
          at: anim.at + up,
          duration: anim.duration - up,
          ease: easeFor(anim.ease, anim.overshoot ?? 0.2),
        },
      );
      break;
    }
    case "highlight": {
      // Each unit changes color at its own time (a spoken word), optionally with a small lift.
      const color = anim.to?.color;
      const peak = anim.scale ?? 1;
      const times = anim.times ?? [];
      targets.forEach((target, i) => {
        const at = times[i] ?? anim.at;
        if (color !== undefined) {
          tl.to([target], { color }, { at, duration: anim.duration, ease: opts.ease });
        }
        if (peak !== 1) {
          const up = Math.min(0.09, anim.duration * 0.4);
          tl.fromTo([target], { scale: 1 }, { scale: peak }, { at, duration: up, ease: eases.out });
          tl.fromTo(
            [target],
            { scale: peak },
            { scale: 1 },
            { at: at + up, duration: anim.duration, ease: eases.out },
          );
        }
      });
      break;
    }
    case "tween": {
      const to = anim.to ?? {};
      const end: Record<string, Value> = {};
      if (to.x !== undefined) end.x = to.x * layer.size.width;
      if (to.y !== undefined) end.y = to.y * layer.size.height;
      if (to.scale !== undefined) end.scale = to.scale;
      if (to.rotate !== undefined) end.rotate = to.rotate;
      if (to.color !== undefined) end.color = to.color;
      tl.to(targets, end, opts);
      break;
    }
  }
}

/** Builds the timeline for a scene from its plan. The caller registers it. */
export function runScene(plan: ScenePlan, options: RunOptions = {}): Timeline {
  const tl = new Timeline({
    duration: plan.duration,
    offset: plan.offset,
    resolve: options.resolve,
    readInitial: options.readInitial,
  });
  for (const layer of plan.layers) {
    if (layer.in) apply(tl, layer, layer.in, "in");
    if (layer.out) apply(tl, layer, layer.out, "out");
    for (const anim of layer.during ?? []) apply(tl, layer, anim, "during");
  }
  if (plan.camera) {
    const [world] = tl.targets(plan.camera.world) as {
      style: { setProperty(n: string, v: string): void };
    }[];
    if (!world) throw new Error("The camera found no element to move.");
    const camera = new Camera(tl, world, plan.camera.size, plan.camera.start);
    for (const move of plan.camera.moves) camera.move(move);
  }
  return tl;
}

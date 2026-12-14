import { runAnimator } from "./animators.js";
import { Camera, type CameraMove } from "./camera.js";
import { formatColor, mixColors, parseColor } from "./color.js";
import {
  type EaseFn,
  eases,
  nameEase,
  resolveEase,
  springByOvershoot,
  withAnticipation,
} from "./easing.js";
import { formatNumber, type NumberFormat } from "./format.js";
import type { Value } from "./interpolate.js";
import { blobPath, morphPaths } from "./morph.js";
import { makeParticles, type ParticleKind, particleAt } from "./particles.js";
import { drawPen, handFor, type PenElement } from "./pen-dom.js";
import { addArc, addDrag, addIdle, addSquashStretch, handheldNoise } from "./principles.js";
import { createRandom } from "./random.js";
import { drawRig, type RigRoot } from "./rig-dom.js";
import { type Context2D, drawShader, type ShaderKind, type ShaderQuality } from "./shaders.js";
import { staggerDelays } from "./stagger.js";
import { Timeline } from "./timeline.js";

/**
 * Compositions do not contain animation code. They contain a plan: plain data that says which
 * preset moves which elements, when, and how. This file turns a plan into a timeline. The
 * compiler resolves every default and every marker into seconds before the plan is written, so
 * nothing here guesses.
 */

export type Direction = "left" | "right" | "up" | "down";
export type Unit = "block" | "lines" | "words" | "chars" | "items" | "labels" | "notes" | "paths";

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
    | "highlight"
    | "reveal"
    | "punch"
    | "blur"
    | "type"
    | "swap"
    | "axis"
    | "assemble"
    | "glitch"
    | "turn"
    | "race"
    | "track"
    | "fade"
    | "idle"
    | "morph"
    | "animate"
    | "reshape"
    | "liquid"
    | "shape-reveal"
    | "pen"
    | "shader"
    | "scene3d"
    | "rig"
    | "hand"
    | "party";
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
        opacity?: number | undefined;
      }
    | undefined;
  count?: ({ from: number; to: number } & NumberFormat) | undefined;
  /** For highlight: when each unit lights up, in seconds into the scene. */
  times?: number[] | undefined;
  /** For blur: the starting blur radius in canvas pixels. */
  blur?: number | undefined;
  /** Move only these units (by index), leaving the others where they are. */
  only?: number[] | undefined;
  /** In a `during` list: play hidden to shown, like an entrance. */
  enter?: boolean | undefined;
  /** For glitch: a seed so the same film glitches the same way. */
  seed?: number | undefined;
  /** For axis: font-variation-settings values to animate between. Same tags in the same order. */
  axes?: { from: string; to: string } | undefined;
  /** Seconds a spring takes to settle. With `overshoot` this sets the spring's stiffness and damping. */
  settle?: number | undefined;
  /** Anticipation: how far the unit pulls back first, as a share of its travel. */
  anticipate?: number | undefined;
  /** Arc: the move swings out sideways by this share of its length instead of a straight line. */
  arc?: number | undefined;
  /** Squash and stretch along the direction of travel, as a share. */
  squash?: number | undefined;
  /** Degrees the unit leans back against its sideways speed. */
  drag?: number | undefined;
  /** A quiet swell the pack adds so a held scene is not frozen: not something starting, not counted as activity. */
  breath?: boolean | undefined;
  /** For idle: drift amplitude in canvas pixels. */
  amplitude?: number | undefined;
  /** The overlapping action this animation was given: seconds it lags its parent. For the critic. */
  lag?: number | undefined;
  /** For reshape: the path data (0 to 100 box) the shape's own path turns into. */
  path?: string | undefined;
  /** For shape-reveal: the shape the picture is revealed through. */
  shape?: "circle" | "diamond" | "ellipse" | "star" | undefined;
  /** For animate: the kinetic typography animator (see TEXT_ANIMATORS). */
  animator?: string | undefined;
  /**
   * For morph: where a layer starts and ends on screen. `origin` is the point of the layer the
   * scale pivots on (its ink centre, in the layer's own pixels), `from` and `to` are the
   * translation of that point and the scale about it. Colors, fill and corner radius blend too.
   */
  morph?:
    | {
        origin: { x: number; y: number };
        from: { cx: number; cy: number; sx: number; sy: number };
        to: { cx: number; cy: number; sx: number; sy: number };
        fill?: [string, string] | undefined;
        color?: [string, string] | undefined;
        radius?: [number, number] | undefined;
      }
    | undefined;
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
        /** More worlds at other depths, each with the share of the camera's move it follows. */
        layers?: { world: string; factor: number; depth?: number | undefined }[] | undefined;
        /** Seeded handheld shake: share of the frame width, and the seed. */
        handheld?: { amount: number; seed: number } | undefined;
        /** Rack focus: layers away from the focus depth blur. Moves change the focus depth. */
        focus?:
          | {
              maxBlur: number;
              start: number;
              moves: { at: number; duration: number; depth: number; ease?: string | undefined }[];
            }
          | undefined;
        /** Directional blur while the camera moves fast (a whip pan), in canvas pixels at full speed. */
        whip?: number | undefined;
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

function easeFor(name: string, overshoot: number | undefined, settle?: number): EaseFn {
  if (
    overshoot !== undefined &&
    overshoot > 0 &&
    (name === "spring" || name === "springSoft" || name === "springBouncy")
  ) {
    return nameEase(
      springByOvershoot(overshoot, settle).ease,
      settle === undefined ? `${name}:${overshoot}` : `${name}:${overshoot}`,
    );
  }
  return resolveEase(name as keyof typeof eases);
}

/** Presets whose entrance can pull back first. */
const ANTICIPATES: ReadonlySet<string> = new Set(["slide", "drop"]);
/** Presets that travel in a line, so an arc and a drag mean something. */
const TRAVELS: ReadonlySet<string> = new Set(["slide", "tween"]);
/** Presets whose motion stretches along its path. */
const STRETCHES: ReadonlySet<string> = new Set(["slide", "tween", "pop", "drop", "bump"]);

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
/**
 * Mask reveal clips. The open box is a little larger than the unit so overhanging glyph parts
 * (descenders, italic swashes) are never cut once the unit is shown.
 */
const REVEAL_SHOWN = "inset(-20% -5% -40% -5%)";
const REVEAL_HIDDEN: Record<Direction, string> = {
  right: "inset(-20% 100% -40% -5%)",
  left: "inset(-20% -5% -40% 100%)",
  down: "inset(-20% -5% 100% -5%)",
  up: "inset(100% -5% -40% -5%)",
};
const REVEAL_GONE: Record<Direction, string> = {
  right: "inset(-20% -5% -40% 100%)",
  left: "inset(-20% 100% -40% -5%)",
  down: "inset(100% -5% -40% -5%)",
  up: "inset(-20% -5% 100% -5%)",
};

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
  const all = unitSelector ? tl.targets(unitSelector) : layerEls;
  const targets = anim.only ? all.filter((_, i) => anim.only?.includes(i)) : all;
  if (targets.length === 0) {
    throw new Error(
      `The ${anim.preset} animation on layer "${layer.id}" found no ${unit} to move.`,
    );
  }
  const entering = slot === "in" || anim.enter === true;
  let baseEase = easeFor(anim.ease, anim.overshoot, anim.settle);
  if (entering && anim.anticipate && anim.anticipate > 0 && ANTICIPATES.has(anim.preset)) {
    baseEase = withAnticipation(
      baseEase,
      anim.anticipate,
      0.22,
      `anticipate:${anim.anticipate}:${anim.ease}`,
    );
  }
  const opts = {
    at: anim.at,
    duration: anim.duration,
    ease: baseEase,
    stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
  } as const;
  const dir: Direction = anim.direction ?? "up";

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
          ease: easeFor(anim.ease, anim.overshoot ?? 0.2, anim.settle),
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
    case "reveal": {
      // The unit is uncovered by a clip that opens along `direction`, while it settles a little.
      const sign = SIGN[dir];
      const settle = horizontal(dir) ? "xPercent" : "yPercent";
      tl.fromTo(
        targets,
        { clipPath: entering ? REVEAL_HIDDEN[dir] : REVEAL_SHOWN },
        { clipPath: entering ? REVEAL_SHOWN : REVEAL_GONE[dir] },
        opts,
      );
      tl.fromTo(
        targets,
        { [settle]: entering ? -sign * 12 : 0 },
        { [settle]: entering ? 0 : sign * 12 },
        opts,
      );
      break;
    }
    case "punch": {
      // Slams down from large: the scale settles with a spring, the fade is quick.
      const big = anim.scale ?? 1.5;
      const fade = {
        at: anim.at,
        duration: anim.duration * 0.4,
        ease: eases.out,
        stagger: opts.stagger,
      };
      tl.fromTo(
        targets,
        { opacity: entering ? 0 : 1 },
        { opacity: entering ? 1 : 0 },
        entering ? fade : { ...fade, at: anim.at + anim.duration * 0.6 },
      );
      tl.fromTo(targets, { scale: entering ? big : 1 }, { scale: entering ? 1 : 0.92 }, opts);
      break;
    }
    case "blur": {
      const radius = Math.max(0, anim.blur ?? 24);
      const soft = { ...opts, ease: eases.out };
      tl.fromTo(
        targets,
        { opacity: entering ? 0 : 1, filter: `blur(${entering ? radius : 0}px)` },
        { opacity: entering ? 1 : 0, filter: `blur(${entering ? 0 : radius}px)` },
        soft,
      );
      tl.fromTo(targets, { scale: entering ? 0.96 : 1 }, { scale: entering ? 1 : 1.04 }, opts);
      break;
    }
    case "type": {
      // Typewriter: every unit appears at once, one after the other. No easing, no fade.
      if (anim.times && anim.times.length > 0) {
        // A typing rhythm worked out in advance: each unit has its own moment.
        targets.forEach((target, i) => {
          const at = anim.times?.[i] ?? anim.at;
          tl.fromTo(
            [target],
            { opacity: entering ? 0 : 1 },
            { opacity: entering ? 1 : 0 },
            { at, duration: 0.001 },
          );
        });
        break;
      }
      const step = { at: anim.at, duration: 0.001, stagger: opts.stagger } as const;
      tl.fromTo(targets, { opacity: entering ? 0 : 1 }, { opacity: entering ? 1 : 0 }, step);
      break;
    }
    case "swap": {
      // Word swap: each item takes the place of the one before it, rising through its mask.
      const interval = anim.stagger && anim.stagger > 0 ? anim.stagger : 1;
      const hidden = maskHiddenPercent(1, false);
      const gone = maskHiddenPercent(-1, false);
      targets.forEach((target, i) => {
        const start = anim.at + i * interval;
        if (entering) {
          tl.fromTo(
            [target],
            { yPercent: hidden },
            { yPercent: 0 },
            { at: start, duration: anim.duration, ease: opts.ease },
          );
          if (i < targets.length - 1) {
            tl.fromTo(
              [target],
              { yPercent: 0 },
              { yPercent: gone },
              { at: start + interval, duration: anim.duration * 0.8, ease: eases.in },
            );
          }
        } else {
          tl.fromTo(
            [target],
            { yPercent: 0 },
            { yPercent: gone },
            { at: anim.at, duration: anim.duration, ease: opts.ease },
          );
        }
      });
      break;
    }
    case "axis": {
      if (!anim.axes) throw new Error(`The axis animation on layer "${layer.id}" needs "axes".`);
      tl.fromTo(
        targets,
        { fontVariationSettings: entering || slot === "during" ? anim.axes.from : anim.axes.to },
        { fontVariationSettings: entering || slot === "during" ? anim.axes.to : anim.axes.from },
        opts,
      );
      break;
    }
    case "fade": {
      // A plain opacity change, for dimming and for the units a code scene is not looking at.
      const to = anim.to?.opacity ?? (entering ? 1 : 0);
      const start = anim.scale ?? (entering ? 0 : 1);
      tl.fromTo(
        targets,
        { opacity: slot === "during" && !anim.enter ? (anim.scale ?? 1) : start },
        { opacity: to },
        opts,
      );
      break;
    }
    case "assemble": {
      // Pieces fly in from where the markup says (data-fx, data-fy, data-fr, data-fs) and settle.
      const read = (target: unknown, name: string): number => {
        const el = target as {
          getAttribute?: (n: string) => string | null;
          dataset?: Record<string, string | undefined>;
        };
        const raw = el.getAttribute?.(`data-${name}`) ?? el.dataset?.[name];
        return raw === undefined || raw === null ? 0 : Number(raw);
      };
      targets.forEach((target, i) => {
        const delay = opts.stagger ? (opts.stagger.each ?? 0) * i : 0;
        const fx = read(target, "fx");
        const fy = read(target, "fy");
        const fr = read(target, "fr");
        const fs = read(target, "fs") || 1;
        const t = { at: anim.at + delay, duration: anim.duration, ease: opts.ease };
        tl.fromTo(
          [target],
          {
            x: entering ? fx : 0,
            y: entering ? fy : 0,
            rotate: entering ? fr : 0,
            scale: entering ? fs : 1,
          },
          {
            x: entering ? 0 : fx,
            y: entering ? 0 : fy,
            rotate: entering ? 0 : fr,
            scale: entering ? 1 : fs,
          },
          t,
        );
        tl.fromTo(
          [target],
          { opacity: entering ? 0 : 1 },
          { opacity: entering ? 1 : 0 },
          { at: t.at, duration: anim.duration * 0.35, ease: eases.out },
        );
      });
      break;
    }
    case "glitch": {
      // Stepped slices and shifts that settle: a seeded flicker, then the unit is still.
      const steps = Math.max(5, Math.round(anim.duration * 20));
      const stepSec = anim.duration / steps;
      targets.forEach((target, i) => {
        const rand = createRandom(`${anim.seed ?? 0}:${anim.at.toFixed(3)}:${i}`);
        const wide = layer.size.width;
        for (let k = 0; k < steps; k += 1) {
          const last = k === steps - 1;
          const at = anim.at + (opts.stagger ? (opts.stagger.each ?? 0) * i : 0) + k * stepSec;
          const band = last
            ? CLIP_SHOWN
            : `inset(${rand.range(0, 70).toFixed(1)}% 0% ${rand.range(0, 30).toFixed(1)}% 0%)`;
          const shown = entering ? !(k < 2 && rand.next() < 0.5) : last ? false : rand.next() > 0.3;
          tl.set(
            [target],
            {
              x: last ? 0 : rand.range(-0.04, 0.04) * wide,
              clipPath: band,
              opacity: shown ? 1 : 0,
            },
            at,
          );
        }
      });
      break;
    }
    case "turn": {
      // A turn about the vertical axis out of edge-on, like a coin settling.
      tl.fromTo(
        targets,
        { rotateY: entering ? -96 : 0, opacity: entering ? 0 : 1 },
        { rotateY: entering ? 0 : 96, opacity: entering ? 1 : 0 },
        opts,
      );
      break;
    }
    case "track": {
      // Keyframed motion worked out in advance by a component: every unit carries
      // data-kf = [[t, x, y, scale, opacity, rotate], ...] (seconds from the start of this
      // animation, pixels, and unitless numbers) and data-ease = "linear" for samples that are
      // already dense, or "smooth" (the default) to ease between sparse keyframes.
      const state = { p: 0 };
      tl.fromTo(
        state as unknown as object,
        { p: 0 },
        { p: anim.duration },
        { at: anim.at, duration: anim.duration, ease: eases.drift },
      );
      const tracks = targets.map((target) => {
        const el = target as { getAttribute?: (n: string) => string | null };
        return {
          kf: JSON.parse(el.getAttribute?.("data-kf") ?? "[]") as number[][],
          smooth: (el.getAttribute?.("data-ease") ?? "smooth") === "smooth",
        };
      });
      tl.addApplier(() => {
        const t = Math.min(anim.duration, Math.max(0, state.p));
        targets.forEach((target, i) => {
          const track = tracks[i];
          const kf = track?.kf ?? [];
          if (!track || kf.length === 0) return;
          let k = 0;
          while (k < kf.length - 2 && (kf[k + 1]?.[0] ?? 0) <= t) k += 1;
          const a = kf[k] as number[];
          const b = (kf[k + 1] ?? a) as number[];
          const span = (b[0] ?? 0) - (a[0] ?? 0);
          let u = span <= 0 || t <= (a[0] ?? 0) ? 0 : Math.min(1, (t - (a[0] ?? 0)) / span);
          if (t >= (b[0] ?? 0)) u = 1;
          if (track.smooth) u = u * u * (3 - 2 * u);
          const mix = (n: number, fallback: number) =>
            (a[n] ?? fallback) + ((b[n] ?? fallback) - (a[n] ?? fallback)) * u;
          const el = target as { style: { setProperty(n: string, v: string): void } };
          el.style.setProperty(
            "transform",
            `translate(${mix(1, 0).toFixed(2)}px, ${mix(2, 0).toFixed(2)}px) rotate(${mix(5, 0).toFixed(2)}deg) scale(${mix(3, 1).toFixed(4)})`,
          );
          el.style.setProperty("opacity", String(Number(mix(4, 1).toFixed(3))));
        });
      });
      break;
    }
    case "race": {
      // A bar chart race: every unit carries its own keyframes (data-kf: [[t, y, width, value], ...],
      // t in seconds from the start) and is placed by interpolating them at the current time.
      const state = { p: 0 };
      tl.fromTo(
        state as unknown as object,
        { p: 0 },
        { p: anim.duration },
        { at: anim.at, duration: anim.duration, ease: eases.drift },
      );
      const frames = targets.map((target) => {
        const el = target as { getAttribute?: (n: string) => string | null };
        return JSON.parse(el.getAttribute?.("data-kf") ?? "[]") as number[][];
      });
      const root = (
        targets[0] as
          | {
              closest?: (s: string) => {
                getAttribute(n: string): string | null;
                querySelector(s: string): { textContent: string | null } | null;
              } | null;
            }
          | undefined
      )?.closest?.("[data-chart]");
      const years = JSON.parse(root?.getAttribute("data-years") ?? "[]") as [number, string][];
      const yearEl = root?.querySelector("[data-year]");
      tl.addApplier(() => {
        const t = Math.min(anim.duration, Math.max(0, state.p));
        if (yearEl && years.length > 0) {
          let label = years[0]?.[1] ?? "";
          for (const [at, text] of years) if (at <= t + 1e-6) label = text;
          yearEl.textContent = label;
        }
        targets.forEach((target, i) => {
          const kf = frames[i] ?? [];
          if (kf.length === 0) return;
          let k = 0;
          while (k < kf.length - 2 && (kf[k + 1]?.[0] ?? 0) <= t) k += 1;
          const a = kf[k] as number[];
          const b = (kf[k + 1] ?? a) as number[];
          const span = (b[0] ?? 0) - (a[0] ?? 0);
          const u = span <= 0 ? 1 : Math.min(1, Math.max(0, (t - (a[0] ?? 0)) / span));
          const ease = u * u * (3 - 2 * u);
          const mix = (n: number) => (a[n] ?? 0) + ((b[n] ?? 0) - (a[n] ?? 0)) * ease;
          const el = target as {
            style: { setProperty(n: string, v: string): void };
            querySelector?: (s: string) => { textContent: string | null } | null;
            getAttribute?: (n: string) => string | null;
          };
          el.style.setProperty("transform", `translateY(${mix(1).toFixed(2)}px)`);
          const bar = el.querySelector?.("[data-bar]") as unknown as
            | { style: { setProperty(n: string, v: string): void } }
            | null
            | undefined;
          bar?.style.setProperty("width", `${mix(2).toFixed(2)}px`);
          const label = el.querySelector?.("[data-v]");
          if (label) {
            const decimals = Number(el.getAttribute?.("data-dec") ?? 0);
            label.textContent = `${el.getAttribute?.("data-pre") ?? ""}${formatNumber(mix(3), { decimals, separator: true })}${el.getAttribute?.("data-suf") ?? ""}`;
          }
        });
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
      if (to.opacity !== undefined) end.opacity = to.opacity;
      tl.to(targets, end, opts);
      break;
    }
    case "morph": {
      // A magic move: one element becomes another across a cut, in position, size, color and radius.
      const morph = anim.morph;
      if (!morph) throw new Error(`The morph animation on layer "${layer.id}" needs "morph".`);
      tl.set(targets, { transformOrigin: `${morph.origin.x}px ${morph.origin.y}px` }, 0);
      // Progress lives on the element as a custom property, so graphs and lint can read it.
      tl.fromTo(targets, { "--morph": 0 }, { "--morph": 1 }, opts);
      const blend = (pair: [string, string] | undefined, p: number): string | undefined => {
        if (!pair) return undefined;
        const a = parseColor(pair[0]);
        const b = parseColor(pair[1]);
        return a && b ? formatColor(mixColors(a, b, Math.min(1, Math.max(0, p)))) : pair[1];
      };
      tl.addApplier((time) => {
        for (const target of targets) {
          const progress = tl.sample(target, "--morph", time);
          const p = typeof progress === "number" ? progress : 0;
          const lerp = (a: number, b: number) => a + (b - a) * p;
          const sx = lerp(morph.from.sx, morph.to.sx);
          const sy = lerp(morph.from.sy, morph.to.sy);
          const transform = `translate(${lerp(morph.from.cx, morph.to.cx).toFixed(2)}px, ${lerp(morph.from.cy, morph.to.cy).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
          const el = target as {
            style: { setProperty(n: string, v: string): void };
            querySelectorAll?: (s: string) => ArrayLike<{
              style: { setProperty(n: string, v: string): void };
              setAttribute(n: string, v: string): void;
              tagName: string;
            }>;
          };
          el.style.setProperty("transform", transform);
          const color = blend(morph.color, p);
          const fill = blend(morph.fill, p);
          if (color) {
            el.style.setProperty("color", color);
            for (const node of Array.from(el.querySelectorAll?.("*") ?? [])) {
              node.style.setProperty("color", color);
            }
          }
          for (const node of Array.from(el.querySelectorAll?.("[data-p]") ?? [])) {
            if (fill) node.setAttribute("fill", fill);
            if (morph.radius && node.tagName === "rect") {
              // The radius is what the viewer sees after the scale, so it is divided by it.
              const r = lerp(morph.radius[0], morph.radius[1]);
              node.setAttribute("rx", (r / Math.max(0.01, sx)).toFixed(3));
              node.setAttribute("ry", (r / Math.max(0.01, sy)).toFixed(3));
            }
          }
        }
      });
      break;
    }
    case "animate": {
      runAnimator(tl, layer, anim, targets, slot);
      break;
    }
    case "reshape": {
      // The path of a shape turns into another path: resampled, aligned and blended point by point.
      if (!anim.path) throw new Error(`The reshape animation on layer "${layer.id}" needs "path".`);
      const paths = layer.units.paths ? tl.targets(layer.units.paths) : targets;
      tl.fromTo(paths, { "--reshape": entering ? 0 : 1 }, { "--reshape": entering ? 1 : 0 }, opts);
      const morphs = new Map<unknown, (progress: number) => string>();
      tl.addApplier((time) => {
        for (const path of paths) {
          const el = path as {
            getAttribute?: (n: string) => string | null;
            setAttribute?: (n: string, v: string) => void;
          };
          if (!el.getAttribute || !el.setAttribute) continue;
          let morph = morphs.get(path);
          if (!morph) {
            const start = el.getAttribute("data-d0") ?? el.getAttribute("d") ?? "";
            el.setAttribute("data-d0", start);
            morph = morphPaths(start, anim.path as string);
            morphs.set(path, morph);
          }
          const value = tl.sample(path, "--reshape", time);
          el.setAttribute("d", morph(typeof value === "number" ? value : 0));
        }
      });
      break;
    }
    case "shader": {
      // Procedural backgrounds: the canvas is redrawn from the clock on every seek.
      tl.addApplier((time) => {
        for (const target of layerEls) {
          const root = target as {
            querySelectorAll?: (s: string) => ArrayLike<{
              getAttribute(n: string): string | null;
              getContext(kind: "2d"): Context2D | null;
            }>;
          };
          for (const canvas of Array.from(root.querySelectorAll?.("canvas[data-shader]") ?? [])) {
            const context = canvas.getContext("2d");
            if (!context) continue;
            const speed = Number(canvas.getAttribute("data-speed") ?? 1);
            drawShader(context, {
              kind: (canvas.getAttribute("data-shader") ?? "mesh") as ShaderKind,
              time: Math.max(0, time) * speed,
              seed: Number(canvas.getAttribute("data-seed") ?? 1),
              quality: (canvas.getAttribute("data-q") ?? "medium") as ShaderQuality,
              colors: JSON.parse(canvas.getAttribute("data-colors") ?? "[]") as string[],
              intensity: Number(canvas.getAttribute("data-i") ?? 1),
            });
          }
        }
      });
      break;
    }
    case "scene3d": {
      // A 3D scene: the shared runtime draws it from the clock on every seek.
      tl.addApplier((time) => {
        const runtime = (globalThis as { MA3D?: { draw(c: unknown, s: unknown, t: number): void } })
          .MA3D;
        if (!runtime) return;
        for (const target of layerEls) {
          const root = target as {
            querySelectorAll?: (s: string) => ArrayLike<{
              getAttribute(n: string): string | null;
              getContext(kind: "2d"): unknown;
            }>;
          };
          for (const canvas of Array.from(root.querySelectorAll?.("canvas[data-scene3d]") ?? [])) {
            const context = canvas.getContext("2d");
            const spec = canvas.getAttribute("data-scene3d");
            if (context && spec) runtime.draw(context, JSON.parse(spec), Math.max(0, time));
          }
        }
      });
      break;
    }
    case "pen": {
      // Drawn by a pen: strokes (or lines of text) one after another at a steady speed.
      if (!entering) throw new Error(`The pen animation on layer "${layer.id}" only goes in.`);
      const found = layer.units.paths
        ? tl.targets(layer.units.paths)
        : tl.targets(layer.units.lines ?? "");
      const els = found as unknown as PenElement[];
      tl.addApplier((time) => drawPen(els, time, anim.at, anim.duration));
      break;
    }
    case "hand": {
      // The hand that follows the pen tip of the layers it draws.
      tl.addApplier((time) => {
        const doc = (
          globalThis as { document?: { querySelectorAll(s: string): ArrayLike<unknown> } }
        ).document;
        if (!doc) return;
        for (const target of layerEls) {
          type HandEl = {
            getAttribute(n: string): string | null;
            style: { setProperty(n: string, v: string): void };
            parentElement?: {
              getBoundingClientRect(): { left: number; top: number; width: number; height: number };
              offsetWidth: number;
            } | null;
          };
          const own = (target as HandEl).getAttribute?.("data-hand") ? [target as HandEl] : [];
          const root = target as {
            querySelectorAll?: (s: string) => ArrayLike<{
              getAttribute(n: string): string | null;
              style: { setProperty(n: string, v: string): void };
              parentElement?: {
                getBoundingClientRect(): {
                  left: number;
                  top: number;
                  width: number;
                  height: number;
                };
                offsetWidth: number;
              } | null;
            }>;
          };
          for (const el of [...own, ...Array.from(root.querySelectorAll?.("[data-hand]") ?? [])]) {
            const spec = JSON.parse(el.getAttribute("data-hand") ?? "{}") as {
              targets: { sel: string; at: number; duration: number }[];
              seed: number;
              wobble: number;
              rest: [number, number];
              tip: [number, number];
            };
            const parent = el.parentElement;
            if (!parent) continue;
            const box = parent.getBoundingClientRect();
            const scale = box.width / Math.max(1, parent.offsetWidth);
            const targets = spec.targets.map((t) => ({
              els: Array.from(doc.querySelectorAll(t.sel)) as unknown as PenElement[],
              at: t.at,
              duration: t.duration,
            }));
            const restPx = {
              x: box.left + spec.rest[0] * box.width,
              y: box.top + spec.rest[1] * box.height,
            };
            const place = handFor(
              targets,
              Math.max(0, time),
              restPx,
              spec.seed,
              spec.wobble * scale,
            );
            const x = (place.x - box.left) / scale - spec.tip[0];
            const y = (place.y - box.top) / scale - spec.tip[1];
            el.style.setProperty(
              "transform",
              `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${place.down ? 0 : -3}deg)`,
            );
            el.style.setProperty("opacity", String(Math.round(place.presence * 1000) / 1000));
          }
        }
      });
      break;
    }
    case "party": {
      // Confetti, balloons or sparkles: every piece is placed from the clock.
      const cache = new Map<string, ReturnType<typeof makeParticles>>();
      tl.addApplier((time) => {
        for (const target of layerEls) {
          type PartyEl = {
            getAttribute(n: string): string | null;
            setAttribute(n: string, v: string): void;
            querySelectorAll?: (s: string) => ArrayLike<PartyEl>;
          };
          const root = target as PartyEl;
          const holders = root.getAttribute?.("data-party") ? [root] : [];
          for (const holder of [
            ...holders,
            ...Array.from(root.querySelectorAll?.("[data-party]") ?? []),
          ]) {
            const raw = holder.getAttribute("data-party") ?? "{}";
            const spec = JSON.parse(raw) as {
              kind: ParticleKind;
              count: number;
              seed: number;
              colors: number;
              burst: number;
              w: number;
              h: number;
              unit: number;
            };
            let list = cache.get(raw);
            if (!list) {
              list = makeParticles(spec);
              cache.set(raw, list);
            }
            const pieces = Array.from(holder.querySelectorAll?.("[data-q]") ?? []);
            pieces.forEach((el, i) => {
              const p = list?.[i];
              if (!p) return;
              const s = particleAt(spec.kind, p, Math.max(0, time));
              el.setAttribute(
                "transform",
                `translate(${(s.x * spec.w).toFixed(2)} ${(s.y * spec.h).toFixed(2)}) rotate(${s.rotation.toFixed(2)}) scale(${(s.scale * spec.unit).toFixed(3)})`,
              );
              el.setAttribute("opacity", s.opacity.toFixed(3));
            });
          }
        }
      });
      break;
    }
    case "rig": {
      // A character: its skeleton, face and mouth are posed from the clock on every seek.
      tl.addApplier((time) => {
        for (const target of layerEls) {
          const root = target as {
            querySelectorAll?: (s: string) => ArrayLike<RigRoot>;
          };
          for (const svg of Array.from(root.querySelectorAll?.("[data-rig]") ?? [])) {
            drawRig(svg, time);
          }
        }
      });
      break;
    }
    case "liquid": {
      // A blob that wobbles like a drop of liquid: every lobe breathes at its own rate and phase.
      const paths = layer.units.paths ? tl.targets(layer.units.paths) : targets;
      const amount = Math.min(0.3, (anim.amplitude ?? 10) / 100);
      tl.addApplier((time) => {
        for (const path of paths) {
          const el = path as {
            getAttribute?: (n: string) => string | null;
            setAttribute?: (n: string, v: string) => void;
          };
          const spec = el.getAttribute?.("data-blob");
          if (!spec || !el.setAttribute) continue;
          const [seed, points, irregularity] = spec.split("|");
          const ramp = Math.max(
            0,
            Math.min(1, (time - anim.at) / 0.5, (anim.at + anim.duration - time) / 0.5),
          );
          el.setAttribute(
            "d",
            blobPath(
              { seed: seed ?? "0", points: Number(points), irregularity: Number(irregularity) },
              { time: time - anim.at, amount: amount * ramp },
            ),
          );
        }
      });
      break;
    }
    case "shape-reveal": {
      const shape = anim.shape ?? "circle";
      const star = (k: number) =>
        `polygon(${Array.from({ length: 10 }, (_, i) => {
          const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = (i % 2 === 0 ? 1 : 0.42) * k;
          return `${(50 + Math.cos(angle) * r).toFixed(2)}% ${(50 + Math.sin(angle) * r).toFixed(2)}%`;
        }).join(", ")})`;
      const at = anim.to
        ? `${50 + (anim.to.x ?? 0) * 100}% ${50 + (anim.to.y ?? 0) * 100}%`
        : "50% 50%";
      const hidden =
        shape === "circle"
          ? `circle(0% at ${at})`
          : shape === "ellipse"
            ? `ellipse(0% 0% at ${at})`
            : shape === "diamond"
              ? "polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)"
              : star(0);
      const shown =
        shape === "circle"
          ? `circle(78% at ${at})`
          : shape === "ellipse"
            ? `ellipse(95% 78% at ${at})`
            : shape === "diamond"
              ? "polygon(50% -60%, 160% 50%, 50% 160%, -60% 50%)"
              : star(210);
      tl.fromTo(
        targets,
        { clipPath: entering ? hidden : shown },
        { clipPath: entering ? shown : hidden },
        opts,
      );
      break;
    }
    case "idle": {
      // Secondary motion: a small seeded drift that keeps a held element alive.
      addIdle(tl, targets, {
        seed: anim.seed ?? 0,
        amplitude: anim.amplitude ?? 6,
        from: anim.at,
        to: anim.at + anim.duration,
      });
      break;
    }
  }

  // Principles that ride on top of the move without being tweens of their own.
  const starts = staggerDelays(
    targets.length,
    anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
  ).map((d) => anim.at + d);
  if (anim.arc && anim.arc > 0 && TRAVELS.has(anim.preset)) {
    let vx = 0;
    let vy = 0;
    if (anim.preset === "slide") {
      const span = horizontal(dir) ? layer.size.width : layer.size.height;
      const length = (anim.distance ?? 0.12) * span;
      // Perpendicular to the way it moves: sideways for a vertical move and the reverse.
      if (horizontal(dir)) vy = length * anim.arc;
      else vx = length * anim.arc;
    } else {
      const dx = (anim.to?.x ?? 0) * layer.size.width;
      const dy = (anim.to?.y ?? 0) * layer.size.height;
      const length = Math.hypot(dx, dy);
      if (length > 0) {
        vx = (-dy / length) * length * anim.arc;
        vy = (dx / length) * length * anim.arc;
      }
    }
    if (vx !== 0 || vy !== 0) {
      addArc(tl, targets, { starts, duration: anim.duration, peak: { x: vx, y: vy } });
    }
  }
  if (anim.squash && anim.squash > 0 && STRETCHES.has(anim.preset)) {
    addSquashStretch(tl, targets, { amount: anim.squash, size: layer.size });
  }
  if (anim.drag && anim.drag > 0 && TRAVELS.has(anim.preset)) {
    addDrag(tl, targets, { degrees: anim.drag, size: layer.size });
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
    const camera = plan.camera;
    const worlds = [
      { world: camera.world, factor: 1, depth: 0 as number | undefined },
      ...(camera.layers ?? []),
    ];
    const noise = camera.handheld
      ? handheldNoise(camera.handheld.seed, camera.handheld.amount)
      : undefined;
    const elements: { style: { setProperty(n: string, v: string): void } }[] = [];
    let primary: Camera | undefined;
    for (const { world, factor } of worlds) {
      const [element] = tl.targets(world) as {
        style: { setProperty(n: string, v: string): void };
      }[];
      if (!element) throw new Error("The camera found no element to move.");
      elements.push(element);
      // A layer nearer than the focus plane follows more of the move, one farther follows less.
      const part = (v: number | undefined, neutral: number) =>
        v === undefined ? undefined : neutral + (v - neutral) * factor;
      const start = camera.start
        ? {
            x: part(camera.start.x, 0),
            y: part(camera.start.y, 0),
            zoom: part(camera.start.zoom, 1),
            rotate: camera.start.rotate,
          }
        : undefined;
      const cam = new Camera(
        tl,
        element,
        camera.size,
        start,
        noise ? { noise, factor } : undefined,
      );
      primary ??= cam;
      for (const move of camera.moves) {
        cam.move({
          ...move,
          to: {
            x: part(move.to.x, 0),
            y: part(move.to.y, 0),
            zoom: part(move.to.zoom, 1),
            rotate: move.to.rotate,
          },
        });
      }
    }
    if (camera.focus) {
      // Rack focus: how far a layer's depth is from the focus depth is how soft it is.
      const focus = camera.focus;
      const state = { depth: focus.start };
      for (const move of focus.moves) {
        tl.to(
          state as unknown as object,
          { depth: move.depth },
          {
            at: move.at,
            duration: move.duration,
            ease: move.ease as Parameters<typeof resolveEase>[0],
          },
        );
      }
      tl.addApplier(() => {
        worlds.forEach(({ depth }, i) => {
          const blur = Math.abs((depth ?? 0) - state.depth) * focus.maxBlur;
          elements[i]?.style.setProperty(
            "filter",
            blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none",
          );
        });
      });
    }
    if (camera.whip && primary) addWhipBlur(tl, primary, elements, camera.whip, camera.size);
  }
  return tl;
}

let whipCounter = 0;

/**
 * Directional motion blur for a fast camera move: an SVG Gaussian blur with different deviations
 * along x and y, so a whip pan smears sideways and stays sharp up and down. The blur follows the
 * camera's speed, which is read from its tweens, so it is a pure function of time.
 */
function addWhipBlur(
  tl: Timeline,
  camera: Camera,
  worlds: { style: { setProperty(n: string, v: string): void } }[],
  maxBlur: number,
  size: { width: number; height: number },
): void {
  if (typeof document === "undefined") return;
  whipCounter += 1;
  const id = `ma-whip-${whipCounter}`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("style", "position:absolute");
  const filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("x", "-10%");
  filter.setAttribute("y", "-10%");
  filter.setAttribute("width", "120%");
  filter.setAttribute("height", "120%");
  const blur = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur");
  blur.setAttribute("stdDeviation", "0 0");
  filter.appendChild(blur);
  svg.appendChild(filter);
  (document.body ?? document.documentElement).appendChild(svg);
  const dt = 1 / 60;
  tl.addApplier((time) => {
    const read = (key: "x" | "y", t: number) => {
      const v = tl.sample(camera.state, key, t);
      return typeof v === "number" ? v : camera.state[key];
    };
    const vx = Math.abs(read("x", time + dt) - read("x", time - dt)) / (2 * dt);
    const vy = Math.abs(read("y", time + dt) - read("y", time - dt)) / (2 * dt);
    // Speeds are shares of the frame per second; a whole frame in half a second is full blur.
    const sx = Math.min(maxBlur, vx * 2 * maxBlur);
    const sy = Math.min(maxBlur, vy * 2 * maxBlur);
    const on = sx > 0.5 || sy > 0.5;
    blur.setAttribute("stdDeviation", `${sx.toFixed(2)} ${sy.toFixed(2)}`);
    for (const world of worlds) world.style.setProperty("filter", on ? `url(#${id})` : "none");
  });
  void size;
}

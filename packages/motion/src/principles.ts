import { cubicBezier, type EaseFn, withAnticipation } from "./easing.js";
import { createRandom } from "./random.js";
import type { Timeline } from "./timeline.js";

/**
 * The twelve classic principles of animation, as features of the runtime. Everything here is a
 * pure function of time. The effects never tween anything themselves: they read the tweens that
 * already exist on an element and add a transform on top, so they cannot conflict with them.
 */

/** How a style pack moves, as five numbers from 0 to 1. Everything below is derived from them. */
export interface MotionVector {
  /** How fast and decisive. High: short durations, stiff springs. Low: slow and weighty. */
  energy: number;
  /** How much things overshoot and settle. 0 is dead on, 1 is rubbery. */
  bounce: number;
  /** How exact. High: straight lines, no idle drift. Low: arcs, drag and a living hold. */
  precision: number;
  /** How heavy. High: long follow through, slow camera. Low: light and quick to stop. */
  weight: number;
  /** How spaced out the cascades are. Low: nearly together. High: one at a time. */
  rhythm: number;
}

export interface MotionPrinciples {
  /** Spring overshoot as a share of the distance (0.15 is 15 percent past the target). */
  overshoot: number;
  /** Seconds a spring takes to come to rest. */
  settleSec: number;
  spring: { stiffness: number; damping: number; dampingRatio: number };
  /** Reference entrance duration for this vector, seconds. */
  baseDuration: number;
  /** Reference gap between neighbouring units, seconds. */
  stagger: number;
  /** How far an element pulls back before it moves, as a share of its travel. 0 for none. */
  anticipation: number;
  /** Seconds a child lags its parent per level of the hierarchy (overlapping action). */
  followLag: number;
  /** Amplitude in pixels at 1080 of the idle drift on a held element. 0 for none. */
  secondary: number;
  /** Bulge of a move as a share of its length. 0 for straight lines. */
  arc: number;
  /** Stretch along the direction of travel, as a share. 0 for none. */
  squash: number;
  /** Degrees an element leans back against its speed. 0 for none. */
  drag: number;
  /** Camera shake as a share of the frame width. 0 for a locked camera. */
  handheld: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places = 3) => Number(v.toFixed(places));

/** Overshoot that a bounce of 1 stands for. */
const MAX_OVERSHOOT = 0.55;

/**
 * Turns a pack's motion vector into the numbers the runtime and the compiler use. One function,
 * so a pack, a test and a graph can never disagree about what a vector means.
 */
export function principlesFromVector(v: MotionVector): MotionPrinciples {
  const overshoot = round(clamp(v.bounce * MAX_OVERSHOOT, 0, 0.6));
  const settleSec = round(0.45 + 0.9 * (1 - v.energy), 2);
  // Spring constants for the overshoot and settle time: the closed form of an under damped spring.
  const zeta =
    overshoot > 0
      ? -Math.log(overshoot) / Math.sqrt(Math.PI * Math.PI + Math.log(overshoot) ** 2)
      : 1;
  const omega = overshoot > 0 ? 6.9 / (zeta * settleSec) : 8 / settleSec;
  return {
    overshoot,
    settleSec,
    spring: {
      stiffness: round(omega * omega, 1),
      damping: round(2 * zeta * omega, 2),
      dampingRatio: round(zeta),
    },
    baseDuration: round(1.2 - 0.8 * v.energy, 2),
    stagger: round(0.25 * v.rhythm, 3),
    anticipation: round(clamp(0.5 * v.bounce + 0.3 * (1 - v.precision) - 0.12, 0, 0.4), 2),
    followLag: round(0.03 + 0.11 * v.weight, 3),
    secondary:
      v.precision >= 0.7 || (0.7 - v.precision) * 14 < 2 ? 0 : round((0.7 - v.precision) * 14, 1),
    arc: v.precision >= 0.8 ? 0 : round(clamp((1 - v.precision) * 0.3 - 0.02, 0, 0.3), 3),
    squash: v.bounce >= 0.55 ? round(0.1 + 0.25 * (v.bounce - 0.55), 3) : 0,
    drag: round(v.weight * (1 - v.precision) * 14, 1),
    handheld:
      v.weight >= 0.85 && v.precision <= 0.7 ? round(v.weight * (1 - v.precision) * 0.012, 4) : 0,
  };
}

// ---- anticipation -----------------------------------------------------------------------------

const smooth = (u: number) => u * u * (3 - 2 * u);

export { withAnticipation };

/** A standalone anticipation ease: pull back, then go with a soft landing. */
export const anticipate = (amount = 0.2): EaseFn =>
  withAnticipation(cubicBezier(0.16, 1, 0.3, 1), amount, 0.22, `anticipate:${amount}:out`);

// ---- effects ------------------------------------------------------------------------------

const f = (n: number) => Number(n.toFixed(3));

interface Pt {
  x: number;
  y: number;
}

/**
 * An arc: the element leaves the straight line between its two positions and swings out and back
 * to it, like a hand or a thrown object does. `peak` is the largest sideways offset in pixels.
 * `starts` holds each target's own start time (a stagger moves them one by one).
 */
export function addArc(
  tl: Timeline,
  targets: unknown[],
  options: { starts: number[]; duration: number; peak: Pt },
): void {
  targets.forEach((target, i) => {
    const start = options.starts[i] ?? options.starts[0] ?? 0;
    tl.addEffect([target], (time) => {
      const u = (time - start) / options.duration;
      if (u <= 0 || u >= 1) return undefined;
      const k = Math.sin(Math.PI * smooth(u) ** 0.9);
      return { pre: `translate(${f(options.peak.x * k)}px, ${f(options.peak.y * k)}px)` };
    });
  });
}

/** The speed of an element in pixels per second, read from the tweens that move it. */
function velocityOf(
  tl: Timeline,
  target: unknown,
  time: number,
  size: { width: number; height: number },
): Pt {
  const dt = 1 / 120;
  const read = (property: string, t: number) => {
    const v = tl.sample(target, property, t);
    return typeof v === "number" ? v : 0;
  };
  const position = (t: number): Pt => ({
    x: read("x", t) + (read("xPercent", t) / 100) * size.width,
    y: read("y", t) + (read("yPercent", t) / 100) * size.height,
  });
  const a = position(time - dt);
  const b = position(time + dt);
  return { x: (b.x - a.x) / (2 * dt), y: (b.y - a.y) / (2 * dt) };
}

/**
 * Squash and stretch: the element stretches along its direction of travel in proportion to its
 * speed and thins across it, so its area holds. Scale tweens (a pop) stretch tall as they grow
 * and squash as they settle.
 */
export function addSquashStretch(
  tl: Timeline,
  targets: unknown[],
  options: { amount: number; size: { width: number; height: number } },
): void {
  const ref = Math.min(options.size.width, options.size.height) * 2.2;
  for (const target of targets) {
    tl.addEffect([target], (time) => {
      const v = velocityOf(tl, target, time, options.size);
      const speed = Math.hypot(v.x, v.y);
      const dt = 1 / 120;
      const s = (t: number) => {
        const value = tl.sample(target, "scale", t);
        return typeof value === "number" ? value : 1;
      };
      const growth = (s(time + dt) - s(time - dt)) / (2 * dt);
      let post = "";
      if (speed > 1) {
        const stretch = 1 + options.amount * Math.min(1, speed / ref);
        const angle = (Math.atan2(v.y, v.x) * 180) / Math.PI;
        post += `rotate(${f(angle)}deg) scale(${f(stretch)}, ${f(1 / Math.sqrt(stretch))}) rotate(${f(-angle)}deg)`;
      }
      if (Math.abs(growth) > 0.01) {
        const k = Math.tanh(growth / 4) * options.amount * 1.4;
        post += ` scale(${f(1 / Math.sqrt(1 + k))}, ${f(1 + k)})`;
      }
      return post ? { post } : undefined;
    });
  }
}

/** Drag, the follow through of rotation: the element leans back against its sideways speed. */
export function addDrag(
  tl: Timeline,
  targets: unknown[],
  options: { degrees: number; size: { width: number; height: number } },
): void {
  const ref = options.size.width * 1.6;
  for (const target of targets) {
    tl.addEffect([target], (time) => {
      const v = velocityOf(tl, target, time, options.size);
      const lean = clamp(v.x / ref, -1, 1) * -options.degrees;
      return Math.abs(lean) < 0.02 ? undefined : { post: `rotate(${f(lean)}deg)` };
    });
  }
}

/**
 * Secondary motion: a small, slow, seeded drift on a held element, so a still frame is alive. The
 * drift fades in over `ramp` seconds after `from` and out before `to`, and every target gets
 * its own phase from the seed. Amplitude is in pixels.
 */
export function addIdle(
  tl: Timeline,
  targets: unknown[],
  options: { seed: number | string; amplitude: number; from: number; to: number; ramp?: number },
): void {
  const ramp = options.ramp ?? 0.7;
  targets.forEach((target, i) => {
    const rand = createRandom(`${options.seed}:idle:${i}`);
    const phase = [rand.range(0, 6.283), rand.range(0, 6.283), rand.range(0, 6.283)] as const;
    const period = [rand.range(3.1, 4.3), rand.range(3.7, 5.1), rand.range(5, 7)] as const;
    tl.addEffect([target], (time) => {
      if (time <= options.from || time >= options.to) return undefined;
      const fade =
        smooth(clamp((time - options.from) / ramp, 0, 1)) *
        smooth(clamp((options.to - time) / ramp, 0, 1));
      const x = Math.sin((6.283 * time) / period[0] + phase[0]) * options.amplitude * fade;
      const y = Math.sin((6.283 * time) / period[1] + phase[1]) * options.amplitude * 0.8 * fade;
      const r = Math.sin((6.283 * time) / period[2] + phase[2]) * options.amplitude * 0.04 * fade;
      return { pre: `translate(${f(x)}px, ${f(y)}px) rotate(${f(r)}deg)` };
    });
  });
}

/**
 * Seeded handheld camera shake: three slow sine waves per axis at unrelated frequencies, so it
 * wanders and never repeats within a scene. Returns pan as shares of the frame and roll in degrees.
 */
export function handheldNoise(
  seed: number | string,
  amount: number,
): (time: number) => { x: number; y: number; rotate: number } {
  const rand = createRandom(`${seed}:handheld`);
  const wave = () => ({
    hz: rand.range(0.35, 1.9),
    phase: rand.range(0, 6.283),
    gain: rand.range(0.4, 1),
  });
  const axes = [0, 1, 2].map(() => [wave(), wave(), wave()]);
  const read = (index: number, time: number) => {
    const waves = axes[index] ?? [];
    const total = waves.reduce((s, w) => s + w.gain, 0) || 1;
    return waves.reduce((s, w) => s + Math.sin(6.283 * w.hz * time + w.phase) * w.gain, 0) / total;
  };
  return (time) => ({
    x: read(0, time) * amount,
    y: read(1, time) * amount * 0.7,
    rotate: read(2, time) * amount * 40,
  });
}

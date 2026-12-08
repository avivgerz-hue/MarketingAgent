import { createRandom } from "./random.js";

/**
 * Drawing with a pen. A hand draws strokes one after another at a steady speed, lifts between
 * them and moves on. This module is the schedule and the hand's path; the runtime reads the real
 * geometry from the page. The strokes and the hand use the same schedule, so the ink always
 * appears where the pen tip is.
 */

export interface PenSegment {
  from: number;
  to: number;
}

/**
 * Times for strokes of given lengths, filling `duration` seconds from `at`. Each stroke takes time
 * in proportion to its length, so the pen moves at one speed, and the pen lifts for a moment
 * between strokes.
 */
export function penSchedule(
  lengths: readonly number[],
  at: number,
  duration: number,
  lift = 0.1,
): PenSegment[] {
  const n = lengths.length;
  if (n === 0) return [];
  const gap = n > 1 ? Math.min(lift, (duration * 0.4) / (n - 1)) : 0;
  const drawing = Math.max(0.001, duration - gap * (n - 1));
  const total = lengths.reduce((a, b) => a + Math.max(b, 1e-6), 0);
  const out: PenSegment[] = [];
  let t = at;
  for (const length of lengths) {
    const span = (drawing * Math.max(length, 1e-6)) / total;
    out.push({ from: t, to: t + span });
    t += span + gap;
  }
  return out;
}

/** How much of a stroke is drawn at a time, 0 to 1. */
export function strokeProgress(segment: PenSegment, t: number): number {
  if (t <= segment.from) return 0;
  if (t >= segment.to) return 1;
  return (t - segment.from) / (segment.to - segment.from);
}

/** A seeded wobble: two slow sines per axis, so the hand never holds perfectly still. */
export function wobble(seed: number, t: number, amount: number): { x: number; y: number } {
  const random = createRandom(seed * 131 + 17);
  const phase = [random.next(), random.next(), random.next(), random.next()].map(
    (v) => v * Math.PI * 2,
  );
  const f = [
    random.range(1.3, 2.1),
    random.range(2.4, 3.4),
    random.range(1.1, 1.9),
    random.range(2.7, 3.9),
  ];
  return {
    x: amount * (0.6 * Math.sin(t * f[0]! + phase[0]!) + 0.4 * Math.sin(t * f[1]! + phase[1]!)),
    y: amount * (0.6 * Math.sin(t * f[2]! + phase[2]!) + 0.4 * Math.sin(t * f[3]! + phase[3]!)),
  };
}

export interface PenStroke extends PenSegment {
  /** The tip in canvas pixels at a drawn fraction 0 to 1. */
  tip(p: number): { x: number; y: number };
}

export interface HandPlace {
  x: number;
  y: number;
  /** True while the pen is on the board. */
  down: boolean;
  /** 0 off screen, 1 fully there. */
  presence: number;
}

const smooth = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};

const ARRIVE = 0.3;
const LEAVE = 0.4;
const LINGER = 0.25;

/**
 * Where the hand is at a time: arriving from its rest place, following each stroke, travelling
 * between strokes with the pen lifted, then leaving.
 */
export function handAt(
  strokes: readonly PenStroke[],
  t: number,
  rest: { x: number; y: number },
  seed: number,
  wobbleAmount: number,
): HandPlace {
  const first = strokes[0];
  const last = strokes[strokes.length - 1];
  if (!first || !last) return { ...rest, down: false, presence: 0 };
  const shake = wobble(seed, t, wobbleAmount);
  const at = (p: { x: number; y: number }, down: boolean, presence: number): HandPlace => ({
    x: p.x + shake.x * (down ? 0.6 : 1),
    y: p.y + shake.y * (down ? 0.6 : 1),
    down,
    presence,
  });
  const lerpP = (a: { x: number; y: number }, b: { x: number; y: number }, k: number) => ({
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
  });
  const start = first.tip(0);
  if (t < first.from - ARRIVE) return { ...rest, down: false, presence: 0 };
  if (t < first.from) {
    const k = smooth((t - (first.from - ARRIVE)) / ARRIVE);
    return at(lerpP(rest, start, k), false, Math.min(1, k * 2));
  }
  for (let i = 0; i < strokes.length; i += 1) {
    const s = strokes[i] as PenStroke;
    if (t <= s.to) return at(s.tip(strokeProgress(s, t)), true, 1);
    const next = strokes[i + 1];
    if (next && t < next.from) {
      const k = smooth((t - s.to) / (next.from - s.to));
      return at(lerpP(s.tip(1), next.tip(0), k), false, 1);
    }
  }
  const end = last.tip(1);
  if (t < last.to + LINGER) return at(end, false, 1);
  const k = smooth((t - last.to - LINGER) / LEAVE);
  return at(lerpP(end, rest, k), false, 1 - k);
}

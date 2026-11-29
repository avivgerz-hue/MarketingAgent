import type { MotionFilm } from "@marketingagent/compiler";

/** The shapes the music composer uses for its energy presets, as [position 0 to 1, level] points. */
export const ENERGY_SHAPES: Record<string, [number, number][]> = {
  arc: [
    [0.0, 0.2],
    [0.12, 0.3],
    [0.35, 0.56],
    [0.5, 0.76],
    [0.75, 0.86],
    [0.9, 0.55],
    [1.0, 0.32],
  ],
  steady: [
    [0.0, 0.5],
    [1.0, 0.5],
  ],
  build: [
    [0.0, 0.15],
    [0.6, 0.55],
    [0.9, 0.95],
    [1.0, 0.9],
  ],
  "peak-early": [
    [0.0, 0.35],
    [0.2, 0.85],
    [0.7, 0.8],
    [1.0, 0.3],
  ],
  calm: [
    [0.0, 0.18],
    [0.5, 0.32],
    [1.0, 0.2],
  ],
};

export type EnergyTarget = [number, number][] | string | undefined;

function lerpPoints(points: [number, number][], x: number): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 0;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as [number, number];
    const b = points[i] as [number, number];
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / Math.max(1e-9, b[0] - a[0]);
  }
  return last[1];
}

/**
 * The target energy at each bin, 0 to 1. A preset name is spread over the film's length; a list of
 * [seconds, level] points (the music's own energy curve) is read in seconds.
 */
export function targetCurve(target: EnergyTarget, duration: number, bins: number): number[] {
  if (target === undefined) return [];
  const points: [number, number][] | undefined =
    typeof target === "string"
      ? ENERGY_SHAPES[target]?.map(([x, y]) => [x * duration, y] as [number, number])
      : (target as [number, number][]);
  if (!points || points.length === 0) return [];
  return Array.from({ length: bins }, (_, i) =>
    lerpPoints(points, ((i + 0.5) / bins) * duration),
  );
}

/**
 * How much is going on, second by second: the amount of visible motion, weighted by how big the
 * thing that moves is, plus a kick for every cut. Normalized to 0 to 1 against the film's own
 * busiest moment, because only the shape is compared with the music.
 */
export function measuredEnergy(motion: MotionFilm, bins: number): number[] {
  const out = new Array<number>(bins).fill(0);
  const binSec = motion.duration / bins;
  const canvas = motion.canvas.width * motion.canvas.height;
  const add = (from: number, to: number, weight: number) => {
    const a = Math.max(0, Math.floor(from / binSec));
    const b = Math.min(bins - 1, Math.floor(Math.max(from, to - 1e-6) / binSec));
    for (let i = a; i <= b; i += 1) {
      const lo = Math.max(from, i * binSec);
      const hi = Math.min(to, (i + 1) * binSec);
      if (hi > lo) out[i] = (out[i] as number) + (weight * (hi - lo)) / binSec;
    }
  };
  for (const scene of motion.scenes) {
    for (const layer of scene.layers) {
      if (layer.background || layer.fixed) continue;
      const area = Math.max(0.02, Math.min(1, (layer.ink.w * layer.ink.h) / canvas));
      const weight = 0.35 + Math.sqrt(area);
      for (const anim of layer.animations) {
        if (anim.ambient) continue;
        for (const start of anim.starts) {
          add(scene.start + start, scene.start + start + anim.duration, weight);
        }
      }
    }
    add(scene.start, scene.start + 0.35, 1.2);
  }
  for (const t of motion.transitions) add(t.start, t.end, 1.4);
  const peak = Math.max(...out, 1e-9);
  return out.map((v) => v / peak);
}

/** Smooths a curve with a short moving average so a single busy second does not decide the fit. */
export function smooth(values: number[], radius = 1): number[] {
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(values.length - 1, i + radius); k += 1) {
      sum += values[k] as number;
      n += 1;
    }
    return sum / n;
  });
}

/**
 * How far the measured curve is from the target: the root mean square difference after both are
 * normalized to the same range, 0 for the same shape and about 0.5 for unrelated ones.
 */
export function curveDistance(measured: number[], target: number[]): number {
  if (measured.length === 0 || measured.length !== target.length) return 0;
  const norm = (v: number[]) => {
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    return v.map((x) => (hi - lo < 1e-9 ? 0.5 : (x - lo) / (hi - lo)));
  };
  const a = norm(smooth(measured, 2));
  const b = norm(target);
  const sq = a.reduce((s, x, i) => s + (x - (b[i] as number)) ** 2, 0);
  return Math.sqrt(sq / a.length);
}

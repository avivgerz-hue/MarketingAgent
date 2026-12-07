import type { MotionFilm } from "@marketingagent/compiler";
import { curveDistance, type EnergyTarget, measuredEnergy, smooth, targetCurve } from "./energy.js";
import type { Finding } from "./types.js";

export const PACING_RULES = ["pacing-flat", "pacing-peak-misplaced"] as const;

export interface PacingCurves {
  bins: number;
  binSeconds: number;
  /** The picture's energy from the animation plans, 0 to 1. */
  motion: number[];
  /** Short term loudness of the finished mix, 0 to 1 against its own range. Empty without a mix. */
  loudness: number[];
  /** What the viewer feels: the picture, and the sound when there is one. */
  felt: number[];
  target: number[];
  distance: number;
}

export const PACING_LIMITS = {
  /** Spread between the busy and the quiet tenth of the film below which it is flat. */
  flatSpread: 0.32,
  /** How far, as a share of the film, the busiest moment may sit from the target's. */
  peakShift: 0.28,
  minSeconds: 10,
} as const;

function resample(values: number[], bins: number): number[] {
  if (values.length === 0) return [];
  return Array.from({ length: bins }, (_, i) => {
    const pos = ((i + 0.5) / bins) * values.length - 0.5;
    const a = Math.max(0, Math.min(values.length - 1, Math.floor(pos)));
    const b = Math.min(values.length - 1, a + 1);
    const f = Math.min(1, Math.max(0, pos - a));
    return (values[a] as number) * (1 - f) + (values[b] as number) * f;
  });
}

function normalize(values: number[]): number[] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return values.map((v) => (hi - lo < 1e-9 ? 0.5 : (v - lo) / (hi - lo)));
}

/** loudnessDb: one short term loudness per second of the mix (any scale, dB). */
export function pacingCurves(
  motion: MotionFilm,
  target: EnergyTarget,
  loudnessDb: number[] = [],
): PacingCurves | undefined {
  const bins = Math.max(4, Math.min(60, Math.round(motion.duration)));
  const t = targetCurve(target, motion.duration, bins);
  if (t.length === 0) return undefined;
  const m = measuredEnergy(motion, bins);
  const loud = loudnessDb.length > 0 ? normalize(resample(loudnessDb, bins)) : [];
  const felt = loud.length > 0 ? m.map((v, i) => 0.62 * v + 0.38 * (loud[i] as number)) : m;
  return {
    bins,
    binSeconds: motion.duration / bins,
    motion: m,
    loudness: loud,
    felt,
    target: t,
    distance: curveDistance(felt, t),
  };
}

/**
 * Pacing against the genre: a film that never changes gear is flat, and a film whose busiest moment
 * is nowhere near where the genre puts its peak is paced wrong.
 */
export function lintPacing(
  motion: MotionFilm,
  target: EnergyTarget,
  loudnessDb: number[] = [],
): Finding[] {
  if (motion.duration < PACING_LIMITS.minSeconds) return [];
  const c = pacingCurves(motion, target, loudnessDb);
  if (!c) return [];
  const out: Finding[] = [];
  // the shape of the film, not its beat by beat pulses: each scene's own average, then a light smooth
  const radius = Math.max(1, Math.round(c.bins / 20));
  const perScene = c.felt.map((_, i) => {
    const t = (i + 0.5) * c.binSeconds;
    const scene = motion.scenes.find((sc) => t >= sc.start && t < sc.end);
    if (!scene) return c.felt[i] as number;
    const inside = c.felt.filter((__, k) => {
      const tk = (k + 0.5) * c.binSeconds;
      return tk >= scene.start && tk < scene.end;
    });
    return inside.reduce((a, b) => a + b, 0) / Math.max(1, inside.length);
  });
  const macro = smooth(perScene, radius);
  const s = normalize(macro);
  const sorted = [...macro].sort((a, b) => a - b);
  const q = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number;
  const top = Math.max(q(0.9), 1e-9);
  const spread = (q(0.9) - q(0.1)) / top;
  if (spread < PACING_LIMITS.flatSpread) {
    out.push({
      rule: "pacing-flat",
      source: "motion",
      severity: "warning",
      message: `The film's energy barely moves: over the length of the film the busy stretch is only ${Math.round(spread * 100)} percent above the quiet one (limit ${Math.round(PACING_LIMITS.flatSpread * 100)}). A film that never changes gear feels longer than it is.`,
      fix: "Give it a quiet stretch and a loud one: slow the middle (longer holds, fewer elements, music down) and make the reveal the busiest moment (more motion, a faster cut, music drop).",
      details: { spread: Math.round(spread * 1000) / 1000 },
    });
  }
  const at = (arr: number[]) => arr.indexOf(Math.max(...arr));
  const smoothTarget = smooth(c.target, radius);
  const peak = at(s);
  const wanted = at(smoothTarget);
  const shift = Math.abs(peak - wanted) / c.bins;
  const atWanted = (s[wanted] as number) ?? 0;
  if (shift > PACING_LIMITS.peakShift && atWanted < 0.7) {
    const t1 = (peak + 0.5) * c.binSeconds;
    const t2 = (wanted + 0.5) * c.binSeconds;
    const scene = motion.scenes.find((sc) => t1 >= sc.start && t1 < sc.end);
    out.push({
      rule: "pacing-peak-misplaced",
      source: "motion",
      severity: "warning",
      ...(scene ? { scene: scene.id } : {}),
      timeSec: Math.round(t1 * 100) / 100,
      message: `The film peaks at ${t1.toFixed(1)} s (${scene ? `scene "${scene.id}"` : "mid film"}) but this genre peaks around ${t2.toFixed(1)} s, where the picture is only at ${Math.round(atWanted * 100)} percent of its busiest.`,
      fix: `Move the biggest moment (the reveal or the proof) to about ${t2.toFixed(0)} s, or quiet the stretch at ${t1.toFixed(0)} s: fewer simultaneous moves, longer holds, music energy down there.`,
      details: { peakAt: Math.round(t1 * 100) / 100, targetPeakAt: Math.round(t2 * 100) / 100 },
    });
  }
  return out;
}

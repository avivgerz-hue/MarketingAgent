import {
  isNarrated,
  type MotionFilm,
  narratedHoldSec,
  TRANSITION_READABLE_SHARE,
} from "@marketingagent/compiler";
import { minimumHoldSec } from "@marketingagent/scenes";
import type { EnergyTarget } from "./energy.js";
import { activityIntervals, DEFAULT_PACE, energyFit, type PaceStandard } from "./motion-lint.js";
import type { Finding } from "./types.js";

export interface Reading {
  scene: string;
  layer: string;
  words: number;
  /** Film seconds. */
  from: number;
  to: number;
  /** When the text has finished arriving. */
  arrive: number;
  /** The time it needs to be read twice. */
  need: number;
  /** The time it actually holds still. */
  hold: number;
}

/** Every text block with the time it is on screen and the time it needs, for the timeline and the score. */
export function readingsOf(motion: MotionFilm): Reading[] {
  const out: Reading[] = [];
  for (const scene of motion.scenes) {
    const transition = motion.transitions.find((t) => t.from === scene.id);
    for (const layer of scene.layers) {
      if (layer.readWords === 0 || layer.fixed || layer.background) continue;
      const arrive = Math.max(
        layer.from,
        ...layer.animations.filter((a) => a.slot === "in").map((a) => a.finish),
        0,
      );
      const exit = layer.animations.find((a) => a.slot === "out");
      const leave = exit
        ? exit.at
        : scene.duration -
          (transition ? (transition.end - transition.start) * (1 - TRANSITION_READABLE_SHARE) : 0);
      const narrated = isNarrated(
        layer.text?.value ?? "",
        motion.markers.words,
        scene.start + layer.from,
        scene.start + leave,
      );
      const plain = minimumHoldSec(layer.readWords);
      const need = narrated ? Math.min(plain, narratedHoldSec(layer.readWords)) : plain;
      out.push({
        scene: scene.id,
        layer: layer.id,
        words: layer.readWords,
        from: scene.start + layer.from,
        to:
          scene.start +
          Math.min(
            layer.to,
            leave +
              (transition
                ? (transition.end - transition.start) * (1 - TRANSITION_READABLE_SHARE)
                : 0),
          ),
        arrive: scene.start + arrive,
        need,
        hold: Math.max(0, leave - arrive),
      });
    }
  }
  return out;
}

export interface MotionMetrics {
  /** Share of position and scale animations that use constant speed. */
  linearShare: number;
  /** The most elements starting on one frame. */
  maxSimultaneous: number;
  /** The most layers moving at once, against the pack's limit. */
  peakConcurrent: number;
  concurrentLimit: number;
  /** Seconds in which nothing moves and nothing new appears. */
  stillSeconds: number;
  /** Smallest ratio of hold time to the time needed to read, over all text. */
  readingMargin: number | null;
  energyDistance: number | null;
  /** The share of animated time that is quick (under 0.25 s) versus slow (over 0.9 s). */
  animations: number;
  /** Mean cut to beat distance in milliseconds, when there is a beat grid. */
  cutOnBeatMs: number | null;
}

export function motionMetrics(
  motion: MotionFilm,
  energyTarget: EnergyTarget,
  _pace: PaceStandard = DEFAULT_PACE,
  readings: Reading[] = readingsOf(motion),
): MotionMetrics {
  let moves = 0;
  let linear = 0;
  const byFrame = new Map<string, number>();
  const events: [number, number, string][] = [];
  for (const scene of motion.scenes) {
    for (const layer of scene.layers) {
      if (layer.background || layer.fixed) continue;
      for (const anim of layer.animations) {
        if (anim.ambient) continue;
        moves += 1;
        if (
          anim.ease === "drift" &&
          !["drift", "push-in", "track", "race", "type", "count", "draw"].includes(anim.preset)
        ) {
          linear += 1;
        }
        if (anim.slot !== "out") {
          for (const s of anim.starts) {
            const key = `${scene.id}:${Math.round((scene.start + s) * motion.masterFps)}`;
            byFrame.set(key, (byFrame.get(key) ?? 0) + 1);
          }
        }
        const from = Math.min(...anim.starts);
        events.push([
          scene.start + from,
          scene.start + Math.max(...anim.starts) + anim.duration,
          layer.id,
        ]);
      }
    }
  }
  let peak = 0;
  const step = 1 / motion.masterFps;
  for (let t = 0; t < motion.duration; t += step * 2) {
    const active = new Set(events.filter(([a, b]) => a <= t && t < b).map(([, , id]) => id));
    peak = Math.max(peak, active.size);
  }
  const active = activityIntervals(motion);
  let covered = 0;
  for (const [a, b] of active) covered += Math.min(b, motion.duration) - Math.max(0, a);
  const fit = energyFit(motion, energyTarget);
  const margins = readings.map((r) => r.hold / Math.max(0.01, r.need));
  const beatErrors =
    motion.cuts.length > 0 && motion.markers.beats.length > 1
      ? motion.cuts.map(
          (c) => Math.min(...motion.markers.beats.map((b) => Math.abs(b - c.time))) * 1000,
        )
      : [];
  return {
    linearShare: moves > 0 ? linear / moves : 0,
    maxSimultaneous: Math.max(0, ...byFrame.values()),
    peakConcurrent: peak,
    concurrentLimit: motion.maxConcurrent,
    stillSeconds: Math.max(0, motion.duration - covered),
    readingMargin: margins.length > 0 ? Math.min(...margins) : null,
    energyDistance: fit ? fit.distance : null,
    animations: moves,
    cutOnBeatMs:
      beatErrors.length > 0 ? beatErrors.reduce((a, b) => a + b, 0) / beatErrors.length : null,
  };
}

export function worst<T extends Finding>(
  findings: T[],
  order: Finding["severity"][] = ["error", "warning", "info"],
): T[] {
  return [...findings].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

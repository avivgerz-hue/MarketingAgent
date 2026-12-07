/**
 * Four scores a viewer feels, 0 to 100 each, from measurements only: the hook (how fast and how well
 * the film opens), the message (are the words earning their place and is there something to do),
 * the rhythm (cuts on the beat, energy where the genre wants it) and the sound (loud enough, in sync,
 * out of the voice's way, ending on the last frame). They are reported next to the MA Score and
 * tracked by the eval, so a change that helps the film's feel is visible.
 */

import type { AudioDeep } from "./audio-metrics.js";
import type { Finding } from "./types.js";

export interface SubscoreInput {
  /** Seconds until the first words are on screen. */
  firstTextAt: number | null;
  copy: Finding[];
  pacing: Finding[];
  /** Critique findings (structure, motion, audio). */
  findings: Finding[];
  readingMargin: number | null;
  cutOnBeatMs: number | null;
  energyDistance: number | null;
  lufsOff: number | null;
  truePeakDb: number | null;
  deep?: AudioDeep | undefined;
  silentGaps: number;
}

export interface Subscores {
  hook: number;
  message: number;
  rhythm: number;
  sound: number;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ramp = (v: number, bad: number, good: number) => clamp((v - bad) / (good - bad));
const has = (list: Finding[], rule: string) => list.some((f) => f.rule === rule);
const round = (n: number) => Math.round(n * 10) / 10;

export function subscores(input: SubscoreInput): Subscores {
  const { copy, findings } = input;
  // the hook: fast, short, not an introduction
  const slow = input.firstTextAt === null ? 1 : clamp((input.firstTextAt - 0.3) / 2.2);
  const hook =
    100 -
    40 * slow -
    20 * Number(has(copy, "copy-hook-long")) -
    20 * Number(has(copy, "copy-hook-intro")) -
    10 * Number(has(copy, "copy-hook-slow")) -
    30 * Number(has(findings, "no-hook"));
  // the message: copy craft, a call to action, text that can be read
  const hookRules = new Set(["copy-hook-long", "copy-hook-intro", "copy-hook-slow"]);
  const body = copy.filter((f) => !hookRules.has(f.rule));
  const errors = body.filter((f) => f.severity === "error").length;
  const warnings = body.filter((f) => f.severity === "warning").length;
  const message =
    100 -
    35 * Math.min(2, errors) -
    8 * Math.min(6, warnings) -
    20 * Number(has(findings, "missing-cta")) -
    15 * (input.readingMargin === null ? 0 : 1 - ramp(input.readingMargin, 0.8, 1.3));
  // the rhythm: cuts on the beat, energy shaped like the genre, no flat or misplaced pacing
  const rhythm =
    100 *
    (0.4 * (input.cutOnBeatMs === null ? 0.7 : ramp(-input.cutOnBeatMs, -80, -20)) +
      0.35 * (input.energyDistance === null ? 0.7 : ramp(-input.energyDistance, -0.8, -0.3)) +
      0.25 * clamp(1 - 0.5 * input.pacing.length));
  // the sound: loudness, hits on the picture, voice not masked, not too dense, a real ending
  const d = input.deep;
  const loud =
    input.lufsOff === null
      ? 0.7
      : ramp(-input.lufsOff, -3, -0.5) *
        (input.truePeakDb !== null && input.truePeakDb > -0.9 ? 0 : 1);
  const sync = d?.sfxSync ? 1 - ramp(d.sfxSync.worstMs, 20, 60) : 0.7;
  const unmasked = d?.masking ? 1 - clamp(d.masking.maskedShare / 0.5) : 1;
  const dense = d?.sfxDensity ? 1 - ramp(d.sfxDensity.busiestSecond, 3, 6) : 1;
  const end = d?.musicEnding
    ? (1 - ramp(d.musicEnding.endsBeforeEndMs, 60, 400)) *
      (d.musicEnding.lastFrameLevelDb <= -35 ? 1 : 0.4)
    : 0.7;
  const sound =
    100 *
    (0.3 * loud +
      0.2 * sync +
      0.2 * unmasked +
      0.1 * dense +
      0.15 * end +
      0.05 * (input.silentGaps === 0 ? 1 : 0.4));
  return {
    hook: round(clamp(hook, 0, 100)),
    message: round(clamp(message, 0, 100)),
    rhythm: round(clamp(rhythm, 0, 100)),
    sound: round(clamp(sound, 0, 100)),
  };
}

/**
 * The MA Score: 0 to 100 from objective measurements only. A part that cannot be measured for a
 * film (no voice means no caption drift) is left out and the rest are scaled up, so a silent film
 * is not punished for having no voice. The weights are documented in evals/README.md.
 */

export interface EvalMetrics {
  checkErrors: number;
  checkWarnings: number;
  lintErrors: number;
  lintWarnings: number;
  readingMargin: number | null;
  minContrast: number | null;
  linearShare: number;
  maxSimultaneous: number;
  peakConcurrent: number;
  concurrentLimit: number;
  stillShare: number;
  energyDistance: number | null;
  lufsOff: number | null;
  truePeakDb: number | null;
  captionDriftMs: number | null;
  cutOnBeatMs: number | null;
  renderSecPerFilmSec: number | null;
}

export const SCORE_WEIGHTS = {
  check: 10,
  lint: 25,
  reading: 8,
  contrast: 10,
  motion: 15,
  energy: 7,
  loudness: 8,
  captions: 5,
  cutsOnBeat: 7,
  speed: 5,
} as const;

export type ScorePart = keyof typeof SCORE_WEIGHTS;

export interface ScoreLine {
  part: ScorePart;
  weight: number;
  /** The measured value, or null when it does not apply to this film. */
  value: number | null;
  /** 0 to 1, or null when it does not apply. */
  score: number | null;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ramp = (v: number, bad: number, good: number) => clamp((v - bad) / (good - bad));

export function scoreLines(m: EvalMetrics): ScoreLine[] {
  const line = (part: ScorePart, value: number | null, score: number | null): ScoreLine => ({
    part,
    weight: SCORE_WEIGHTS[part],
    value,
    score,
  });
  const lufs = m.lufsOff === null ? null : ramp(-m.lufsOff, -3, -0.5);
  const peakOk = m.truePeakDb === null ? null : m.truePeakDb <= -0.9 ? 1 : 0;
  const motion =
    1 -
    (0.35 * m.linearShare +
      0.25 * clamp((m.maxSimultaneous - 3) / 6) +
      0.2 * clamp((m.peakConcurrent - m.concurrentLimit) / 4) +
      0.2 * clamp(m.stillShare / 0.35));
  return [
    line(
      "check",
      m.checkErrors * 100 + m.checkWarnings,
      clamp(1 - 0.5 * m.checkErrors - 0.04 * m.checkWarnings),
    ),
    line(
      "lint",
      m.lintErrors * 100 + m.lintWarnings,
      clamp(1 - 0.3 * m.lintErrors - 0.05 * m.lintWarnings),
    ),
    line(
      "reading",
      m.readingMargin,
      m.readingMargin === null ? null : ramp(m.readingMargin, 0.8, 1.3),
    ),
    line("contrast", m.minContrast, m.minContrast === null ? null : ramp(m.minContrast, 3, 7)),
    line("motion", Number(motion.toFixed(3)), clamp(motion)),
    line(
      "energy",
      m.energyDistance,
      m.energyDistance === null ? null : ramp(-m.energyDistance, -0.8, -0.3),
    ),
    line("loudness", m.lufsOff, lufs === null || peakOk === null ? lufs : lufs * peakOk),
    line(
      "captions",
      m.captionDriftMs,
      m.captionDriftMs === null ? null : ramp(-m.captionDriftMs, -150, -40),
    ),
    line(
      "cutsOnBeat",
      m.cutOnBeatMs,
      m.cutOnBeatMs === null ? null : ramp(-m.cutOnBeatMs, -80, -20),
    ),
    line(
      "speed",
      m.renderSecPerFilmSec,
      m.renderSecPerFilmSec === null ? null : ramp(-m.renderSecPerFilmSec, -8, -1.5),
    ),
  ];
}

export function maScore(m: EvalMetrics): { score: number; lines: ScoreLine[] } {
  const lines = scoreLines(m);
  const applicable = lines.filter((l) => l.score !== null);
  const total = applicable.reduce((s, l) => s + l.weight, 0);
  const got = applicable.reduce((s, l) => s + l.weight * (l.score as number), 0);
  return { score: total > 0 ? Math.round((got / total) * 1000) / 10 : 0, lines };
}

/** How far a metric may get worse before the ratchet test fails. Documented in evals/README.md. */
export const TOLERANCES = {
  score: 1.0,
  lintErrors: 0,
  lintWarnings: 0,
  checkErrors: 0,
  checkWarnings: 0,
  minContrast: 0.3,
  readingMargin: 0.05,
  energyDistance: 0.03,
  lufsOff: 0.3,
  captionDriftMs: 15,
  cutOnBeatMs: 10,
  renderSpeedFactor: 1.6,
} as const;

import { type Finding, round } from "./types.js";

/**
 * The timing rules a genre writes in data (`timing` in its playbook), checked on the finished film:
 * a beat of silence before a punchline, a hold behind it, a sound on it, and silence before the hit
 * of a slam cut. Everything is a pure function of the film's own times and a level meter, so the
 * rules are tested without rendering anything.
 */

export interface GenreTiming {
  silenceBeforeHit?: number | undefined;
  breathBeforeReveal?: [number, number] | undefined;
  holdAfterPunchline?: [number, number] | undefined;
  beatBeforePunchline?: number | undefined;
  stingOnPunchline?: boolean | undefined;
}

export interface TimingInput {
  timing: GenreTiming;
  fps: number;
  duration: number;
  /** Named hit points in film seconds (markers.hits). */
  hits: Record<string, number>;
  /** Spoken words, for the silence before and after a punchline. */
  words: { start: number; end: number }[];
  /** The voice lines with their times, when known. A punchline hit is named `punchline-<line id>`. */
  lines?: { id: string; start: number; end: number }[] | undefined;
  /** Hard cuts: where one scene replaces another without an overlap, in film seconds. */
  cuts: { time: number; to: string }[];
  /** Hits that have a sound placed on them (`hit:<name>` refs in the sound plan). `undefined` when there is no plan yet. */
  stung?: ReadonlySet<string> | undefined;
  /**
   * The level of the mix over a window, in dB (RMS), and the loudest second of the film, so a
   * window is "silent" relative to the film. `undefined` when there is no mix yet.
   */
  level?: { window: (from: number, to: number) => number; loudest: number } | undefined;
}

export const TIMING_RULES = [
  "punchline-no-beat",
  "punchline-no-hold",
  "punchline-no-sting",
  "slam-no-silence",
] as const;

export const TIMING_LIMITS = {
  /** A window is silent when it is this far under the loudest second of the film. */
  silenceBelowLoudest: 18,
  /** A hit this close after a quieter window still counts as a slam. */
  frames: 1,
} as const;

const PUNCHLINE = /^punchline-/;

/** The hit that a slam cut lands on: any named hit that is not a punchline or the logo mark. */
const isSlam = (name: string) => !PUNCHLINE.test(name) && name !== "logo";

export function lintTiming(input: TimingInput): Finding[] {
  const out: Finding[] = [];
  const { timing, fps } = input;
  const frame = (t: number) => Math.round(t * fps);
  const tol = 1.5 / fps;
  const finding = (
    f: Omit<Finding, "source" | "frame" | "timeSec"> & { time: number },
  ): Finding => {
    const { time, ...rest } = f;
    return { source: "structure", frame: frame(time), timeSec: round(time), ...rest };
  };

  for (const [name, at] of Object.entries(input.hits)) {
    if (PUNCHLINE.test(name)) {
      // the line that carries it ends at the hit, and begins at the last word start before it
      const known = input.lines?.find((l) => `punchline-${l.id}` === name);
      const line = known ? { start: known.start, end: known.end } : lastLine(input.words, at);
      if (timing.beatBeforePunchline !== undefined && line) {
        const before = input.words.filter((w) => w.end <= line.start + 1e-6).pop();
        const gap = before ? line.start - before.end : Number.POSITIVE_INFINITY;
        if (gap < timing.beatBeforePunchline - tol) {
          out.push(
            finding({
              rule: "punchline-no-beat",
              severity: "warning",
              time: line.start,
              message: `Only ${gap.toFixed(2)} s of silence before the punchline "${name}". This genre wants ${timing.beatBeforePunchline} s so the audience leans in.`,
              fix: `Give the line before it pauseAfter ${timing.beatBeforePunchline}, or mark the line "punchline": true and run voice again: the genre's beat is added for you.`,
              details: { gap: round(gap), wanted: timing.beatBeforePunchline },
            }),
          );
        }
      }
      if (timing.holdAfterPunchline) {
        const [min] = timing.holdAfterPunchline;
        const nextWord = input.words.find((w) => w.start > at + 1e-6);
        const nextCut = input.cuts
          .filter((c) => c.time > at + 1e-6)
          .sort((a, b) => a.time - b.time)[0];
        const next = Math.min(
          nextWord?.start ?? Number.POSITIVE_INFINITY,
          nextCut?.time ?? Number.POSITIVE_INFINITY,
          input.duration,
        );
        if (next - at < min - tol) {
          const what =
            next === nextCut?.time
              ? `the cut to "${nextCut.to}"`
              : next === nextWord?.start
                ? "the next line"
                : "the end of the film";
          out.push(
            finding({
              rule: "punchline-no-hold",
              severity: "warning",
              time: at,
              message: `The picture holds only ${(next - at).toFixed(2)} s after the punchline "${name}" before ${what}. The laugh needs at least ${min} s.`,
              fix: `Lengthen the scene that carries the punchline so it ends ${min} s or more after ${at.toFixed(2)} s, or move the next line later.`,
              details: { hold: round(next - at), wanted: min },
            }),
          );
        }
      }
      if (timing.stingOnPunchline && input.stung && !input.stung.has(`hit:${name}`)) {
        out.push(
          finding({
            rule: "punchline-no-sting",
            severity: "warning",
            time: at,
            message: `No sound effect lands on the punchline "${name}".`,
            fix: "Run `sfx` after the voice step: every named hit gets a sting.",
          }),
        );
      }
    } else if (timing.silenceBeforeHit !== undefined && isSlam(name) && input.level) {
      const from = Math.max(0, at - timing.silenceBeforeHit);
      const to = at - 1 / fps;
      if (to > from) {
        const level = input.level.window(from, to);
        const limit = input.level.loudest - TIMING_LIMITS.silenceBelowLoudest;
        if (level > limit) {
          out.push(
            finding({
              rule: "slam-no-silence",
              severity: "warning",
              time: at,
              message: `The hit "${name}" has no silence in front of it: the ${timing.silenceBeforeHit} s before it is at ${level.toFixed(1)} dB, and it needs to be under ${limit.toFixed(1)} dB for the hit to land against something.`,
              fix: `Cut the music and effects ${timing.silenceBeforeHit} s before ${at.toFixed(2)} s (a breakdown cue just before the hit), or move the hit to after a quiet moment.`,
              details: { level: round(level, 1), limit: round(limit, 1) },
            }),
          );
        }
      }
    }
  }
  return out;
}

/** The words of the last spoken line that ends at a time, grouped by silence of at least 0.25 s. */
function lastLine(
  words: { start: number; end: number }[],
  at: number,
): { start: number; end: number } | undefined {
  const ending = words.filter((w) => w.end <= at + 0.05);
  if (ending.length === 0) return undefined;
  let index = ending.length - 1;
  while (index > 0) {
    const here = ending[index] as { start: number };
    const there = ending[index - 1] as { end: number };
    if (here.start - there.end >= 0.25) break;
    index -= 1;
  }
  const start = (ending[index] as { start: number }).start;
  return { start, end: (ending[ending.length - 1] as { end: number }).end };
}

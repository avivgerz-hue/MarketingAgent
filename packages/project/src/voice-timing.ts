import type { VideoJson } from "@marketingagent/schema";

type VoiceLine = NonNullable<NonNullable<VideoJson["audio"]>["voice"]>["lines"][number];

export interface PunchlineTiming {
  /** Silence in front of a punchline, in seconds. */
  beat: number;
  /** Silence behind it, so the laugh has room. */
  hold: number;
}

/** The timing a genre asks for, or undefined when it has none. */
export function punchlineTiming(timing: {
  beatBeforePunchline?: number | undefined;
  holdAfterPunchline?: [number, number] | undefined;
}): PunchlineTiming | undefined {
  if (timing.beatBeforePunchline === undefined && timing.holdAfterPunchline === undefined) {
    return undefined;
  }
  const hold = timing.holdAfterPunchline;
  return {
    beat: timing.beatBeforePunchline ?? 0,
    // aim for the middle of the range, so a cut a few frames late still holds long enough
    hold: hold ? Math.round(((hold[0] + hold[1]) / 2) * 100) / 100 : 0,
  };
}

/**
 * Puts the genre's timing around every punchline line: a beat of silence before it, a hold after.
 * A pause the author wrote is never shortened, only lengthened, because the author may know better.
 */
export function timePunchlines(
  lines: readonly VoiceLine[],
  timing: PunchlineTiming,
  gap: number,
): VoiceLine[] {
  const out = lines.map((line) => ({ ...line }));
  out.forEach((line, i) => {
    if (!line.punchline) return;
    const before = out[i - 1];
    if (before) before.pauseAfter = Math.max(before.pauseAfter ?? gap, timing.beat);
    line.pauseAfter = Math.max(line.pauseAfter ?? 0, timing.hold);
  });
  return out;
}

/** The named hits for punchline lines: the moment each line ends, which is where the laugh starts. */
export function punchlineHits(
  lines: readonly VoiceLine[],
  times: readonly { id: string; start: number; end: number }[],
): Record<string, number> {
  const hits: Record<string, number> = {};
  for (const line of lines) {
    if (!line.punchline) continue;
    const t = times.find((x) => x.id === line.id);
    if (t) hits[`punchline-${line.id}`] = Math.round(t.end * 1000) / 1000;
  }
  return hits;
}

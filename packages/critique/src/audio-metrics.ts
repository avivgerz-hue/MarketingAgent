import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Runner, run } from "@marketingagent/engine";
import { type Finding, round } from "./types.js";

/**
 * Measures the finished sound of a film from its files: loudness, true peak, clipping, silent gaps,
 * how far the voice sits over the music, and how well the captions line up. It reads what `mix`
 * wrote (audio/mix.wav and its reports) and measures the file again itself, so a mix that was
 * edited or replaced is still judged on what is really in it.
 */

export const AUDIO_RULES = [
  "loudness-off-target",
  "true-peak",
  "clipping",
  "silent-gap",
  "music-drowns-voice",
  "caption-drift",
  "voice-masked",
  "hit-out-of-sync",
  "sfx-too-dense",
  "music-ends-early",
  "music-cut-off",
  "loudness-range",
] as const;

export interface AudioMetrics {
  present: boolean;
  integratedLufs?: number | undefined;
  truePeakDb?: number | undefined;
  loudnessRange?: number | undefined;
  clippedSamples?: number | undefined;
  targetLufs: number;
  silentGaps: { from: number; to: number }[];
  voiceToMusicDb?: number | undefined;
  captionDriftMs?: number | undefined;
  /** Mean distance of the cuts to the nearest beat, filled by the caller. */
  cutOnBeatMs?: number | undefined;
}

interface Windows {
  words: { start: number; end: number }[];
}

export async function measureFile(
  file: string,
  runner: Runner = run,
): Promise<
  Pick<
    AudioMetrics,
    "integratedLufs" | "truePeakDb" | "loudnessRange" | "clippedSamples" | "silentGaps"
  >
> {
  const loud = await runner(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { timeoutMs: 120_000 },
  );
  const text = loud.stderr;
  const grab = (re: RegExp) => {
    const m = [...text.matchAll(re)].pop();
    return m ? Number(m[1]) : undefined;
  };
  const integrated = grab(/\n\s*I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g);
  const range = grab(/\n\s*LRA:\s+(-?\d+(?:\.\d+)?)\s+LU/g);
  const peak = grab(/\n\s*Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/g);
  const stats = await runner(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "astats=metadata=0", "-f", "null", "-"],
    { timeoutMs: 120_000 },
  );
  const clipped = [...stats.stderr.matchAll(/Number of clipped samples:\s*(\d+)/gi)].pop();
  const silence = await runner(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-af",
      "silencedetect=n=-48dB:d=0.8",
      "-f",
      "null",
      "-",
    ],
    { timeoutMs: 120_000 },
  );
  const gaps: { from: number; to: number }[] = [];
  let open: number | undefined;
  for (const line of silence.stderr.split("\n")) {
    const start = /silence_start:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    const end = /silence_end:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (start) open = Number(start[1]);
    if (end && open !== undefined) {
      gaps.push({ from: Math.max(0, open), to: Number(end[1]) });
      open = undefined;
    }
  }
  if (open !== undefined) gaps.push({ from: Math.max(0, open), to: Number.POSITIVE_INFINITY });
  return {
    integratedLufs: integrated,
    truePeakDb: peak,
    loudnessRange: range,
    clippedSamples: clipped ? Number(clipped[1]) : undefined,
    silentGaps: gaps,
  };
}

async function rmsDb(
  file: string,
  windows: [number, number][],
  runner: Runner,
): Promise<number | undefined> {
  if (windows.length === 0) return undefined;
  const expr = windows.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join("+");
  const result = await runner(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-af",
      `aselect='${expr}',astats=metadata=0`,
      "-f",
      "null",
      "-",
    ],
    { timeoutMs: 120_000 },
  );
  const m = [...result.stderr.matchAll(/RMS level dB:\s*(-?\d+(?:\.\d+)?|-inf)/g)].pop();
  if (!m || m[1] === "-inf") return undefined;
  return Number(m[1]);
}

/** The speech windows of a voice track, with words closer than 0.35 s joined. */
export function speechWindows(words: Windows["words"]): [number, number][] {
  const merged: [number, number][] = [];
  for (const w of words) {
    const last = merged[merged.length - 1];
    if (last && w.start - last[1] < 0.35) last[1] = Math.max(last[1], w.end);
    else merged.push([w.start, w.end]);
  }
  return merged;
}

const readJson = <T>(file: string): T | undefined => {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined;
  } catch {
    return undefined;
  }
};

export async function measureAudio(
  projectDir: string,
  options: {
    targetLufs?: number | undefined;
    words?: { start: number; end: number }[] | undefined;
    runner?: Runner | undefined;
  } = {},
): Promise<AudioMetrics> {
  const runner = options.runner ?? run;
  const audio = join(projectDir, "audio");
  const mix = join(audio, "mix.wav");
  const report = readJson<{
    target?: { lufs?: number };
    balance?: { voiceToMusicDb?: number };
    gains?: { voiceDb?: number; musicDb?: number };
  }>(join(audio, "mix.report.json"));
  const sync = readJson<{ driftMeanAbsMs?: number }>(join(audio, "sync.report.json"));
  const targetLufs = options.targetLufs ?? report?.target?.lufs ?? -14;
  if (!existsSync(mix)) return { present: false, targetLufs, silentGaps: [] };
  const measured = await measureFile(mix, runner);
  let voiceToMusicDb = report?.balance?.voiceToMusicDb;
  const voice = join(audio, "voice.wav");
  const music = join(audio, "music.wav");
  if (
    voiceToMusicDb === undefined &&
    existsSync(voice) &&
    existsSync(music) &&
    options.words?.length
  ) {
    const windows = speechWindows(options.words);
    const v = await rmsDb(voice, windows, runner);
    const m = await rmsDb(music, windows, runner);
    if (v !== undefined && m !== undefined) {
      voiceToMusicDb = round(
        v + (report?.gains?.voiceDb ?? 0) - (m + (report?.gains?.musicDb ?? 0)),
        1,
      );
    }
  }
  return {
    present: true,
    ...measured,
    targetLufs,
    voiceToMusicDb,
    captionDriftMs: sync?.driftMeanAbsMs,
  };
}

export function lintAudio(
  metrics: AudioMetrics,
  film: { duration: number; fps: number; speechStart?: number | undefined },
): Finding[] {
  const out: Finding[] = [];
  if (!metrics.present) return out;
  const frame = (t: number) => Math.round(t * film.fps);
  if (metrics.integratedLufs !== undefined) {
    const off = Math.abs(metrics.integratedLufs - metrics.targetLufs);
    if (off > 1) {
      out.push({
        rule: "loudness-off-target",
        source: "audio",
        severity: off > 3 ? "error" : "warning",
        layer: "mix",
        message: `The mix measures ${metrics.integratedLufs.toFixed(1)} LUFS integrated, ${off.toFixed(1)} LU from the ${metrics.targetLufs} LUFS target.`,
        fix: "Run `mix` again: it measures and corrects to the target. If you changed audio levels by hand, remove the manual gain.",
      });
    }
  }
  if (metrics.truePeakDb !== undefined && metrics.truePeakDb > -0.9) {
    out.push({
      rule: "true-peak",
      source: "audio",
      severity: "error",
      layer: "mix",
      message: `The true peak is ${metrics.truePeakDb.toFixed(1)} dBTP, above the -1 dBTP limit. It will clip on some players.`,
      fix: "Run `mix` again with the master limiter on, or lower the overall level by 1 to 2 dB.",
    });
  }
  if ((metrics.clippedSamples ?? 0) > 0) {
    out.push({
      rule: "clipping",
      source: "audio",
      severity: "error",
      layer: "mix",
      message: `${metrics.clippedSamples} samples in the mix are clipped. Clipping is audible as crackle.`,
      fix: "Lower the level of the loudest track (voice, music or effects) and run `mix` again.",
    });
  }
  for (const gap of metrics.silentGaps) {
    const to = Number.isFinite(gap.to) ? gap.to : film.duration;
    const length = to - gap.from;
    if (gap.from < 0.4 || to > film.duration - 0.6) continue;
    out.push({
      rule: "silent-gap",
      source: "audio",
      severity: length > 2 ? "error" : "warning",
      layer: "mix",
      frame: frame(gap.from),
      timeSec: round(gap.from),
      message: `The mix is silent from ${gap.from.toFixed(1)} s to ${to.toFixed(1)} s (${length.toFixed(1)} s) in the middle of the film. Silence reads as a dropout unless it is a choice.`,
      fix: "Extend or add a music section across the gap, add a room tone bed, or re-run `music` for the full length of the film.",
    });
  }
  if (metrics.voiceToMusicDb !== undefined && metrics.voiceToMusicDb < 8) {
    out.push({
      rule: "music-drowns-voice",
      source: "audio",
      severity: metrics.voiceToMusicDb < 3 ? "error" : "warning",
      layer: "music",
      frame: frame(film.speechStart ?? 0),
      timeSec: round(film.speechStart ?? 0),
      message: `While the voice speaks it is only ${metrics.voiceToMusicDb.toFixed(1)} dB above the music. It needs at least 8 dB, and 10 or more to be easy to follow.`,
      fix: "Lower `audio.music.level` (or raise the ducking depth with `audio.mix`), then run `mix` again.",
    });
  }
  if (metrics.captionDriftMs !== undefined && metrics.captionDriftMs > 80) {
    out.push({
      rule: "caption-drift",
      source: "audio",
      severity: metrics.captionDriftMs > 150 ? "error" : "warning",
      layer: "captions",
      frame: frame(film.speechStart ?? 0),
      timeSec: round(film.speechStart ?? 0),
      message: `Captions are ${Math.round(metrics.captionDriftMs)} ms off the speech on average (limit 80 ms).`,
      fix: "Run `captions` again after `voice`, so the cues come from the final word times.",
    });
  }
  return out;
}

/** What `analyze` measures from the files a mix was made of. */
export interface AudioDeep {
  masking?: {
    phrases: number;
    masked: number;
    maskedShare: number;
    worstDb: number | null;
    details: { start: number; end: number; musicOverVoiceDb: number }[];
  };
  sfxSync?: {
    hits: number;
    measured: number;
    worstMs: number;
    outside: { ref: string; ms: number }[];
    toleranceMs: number;
  };
  sfxDensity?: { sounds: number; perSecond: number; busiestSecond: number };
  musicEnding?: { lastAudibleAt: number; endsBeforeEndMs: number; lastFrameLevelDb: number };
}

export const AUDIO_LIMITS = {
  syncMs: 20,
  maskedShareWarn: 0.25,
  maskedShareError: 0.5,
  perSecondWarn: 1.2,
  busiestWarn: 5,
  endEarlyMs: 250,
  cutOffDb: -30,
  loudnessRangeWarn: 12,
  /** Rates and ranges (effects per second, loudness range) are only judged on films this long. */
  rateMinSeconds: 10,
} as const;

/** Masking, hit sync, effect density, how the music ends and how wide the loudness is. */
export function lintAudioDeep(
  deep: AudioDeep,
  metrics: Pick<AudioMetrics, "loudnessRange">,
  film: { duration: number; fps: number },
): Finding[] {
  const out: Finding[] = [];
  const frame = (t: number) => Math.round(t * film.fps);
  const m = deep.masking;
  if (m && m.phrases > 0 && m.maskedShare > AUDIO_LIMITS.maskedShareWarn) {
    const worst = [...m.details].sort((a, b) => b.musicOverVoiceDb - a.musicOverVoiceDb)[0];
    out.push({
      rule: "voice-masked",
      source: "audio",
      severity: m.maskedShare > AUDIO_LIMITS.maskedShareError ? "error" : "warning",
      layer: "music",
      ...(worst ? { timeSec: round(worst.start), frame: frame(worst.start) } : {}),
      message: `The music sits within 6 dB of the voice in the speech band (1 to 4 kHz) during ${m.masked} of ${m.phrases} phrases${worst ? `, worst at ${worst.start.toFixed(1)} s (${worst.musicOverVoiceDb.toFixed(1)} dB over the voice)` : ""}. Words get lost even when the overall levels look fine.`,
      fix: "Lower `audio.music.level` by 2 to 3 dB, use a thinner mood or a lower `energy` under the voice, or run `music` again so a breakdown covers the dense lines.",
      details: { maskedShare: m.maskedShare },
    });
  }
  const s = deep.sfxSync;
  if (s && s.outside.length > 0) {
    out.push({
      rule: "hit-out-of-sync",
      source: "audio",
      severity: "warning",
      layer: "sfx",
      message: `${s.outside.length} sound effect${s.outside.length === 1 ? "" : "s"} peak more than ${s.toleranceMs} ms from the picture they belong to (worst: ${s.outside[0]?.ref}, ${s.outside[0]?.ms} ms).`,
      fix: "Run `sfx` again after the last edit to the scenes: sounds are placed from the animation plan and go stale when the timing changes.",
      details: { outside: s.outside },
    });
  }
  const d = deep.sfxDensity;
  // a sting of a few seconds is all hits by design: only the busiest second says anything about it
  const longEnough = film.duration >= AUDIO_LIMITS.rateMinSeconds;
  if (
    d &&
    ((longEnough && d.perSecond > AUDIO_LIMITS.perSecondWarn) ||
      d.busiestSecond > AUDIO_LIMITS.busiestWarn)
  ) {
    out.push({
      rule: "sfx-too-dense",
      source: "audio",
      severity: "warning",
      layer: "sfx",
      message: `${d.sounds} effects in ${film.duration.toFixed(0)} s (${d.perSecond.toFixed(2)} per second, ${d.busiestSecond} in the busiest second). That is a sound for everything, which is the same as no design.`,
      fix: "Set `audio.sfx.density` to `sparse`, or mute the minor hits with `audio.sfx.overrides` ({\"ref\": \"scene/\", \"mute\": true}).",
    });
  }
  const e = deep.musicEnding;
  if (e) {
    if (e.endsBeforeEndMs > AUDIO_LIMITS.endEarlyMs) {
      out.push({
        rule: "music-ends-early",
        source: "audio",
        severity: "warning",
        layer: "music",
        timeSec: round(e.lastAudibleAt),
        frame: frame(e.lastAudibleAt),
        message: `The music is last audible at ${e.lastAudibleAt.toFixed(2)} s, ${Math.round(e.endsBeforeEndMs)} ms before the film ends. A song that ends early leaves dead air; one that is cut leaves a click.`,
        fix: "Run `music` again for the film's final length (it resolves on the last downbeat and ends on the last frame). Do not trim the film after making the music.",
      });
    } else if (e.lastFrameLevelDb > AUDIO_LIMITS.cutOffDb) {
      out.push({
        rule: "music-cut-off",
        source: "audio",
        severity: "warning",
        layer: "music",
        timeSec: round(film.duration),
        frame: frame(film.duration),
        message: `The music is still ${e.lastFrameLevelDb.toFixed(0)} dB below its peak on the last frame: it is cut off, not resolved.`,
        fix: "Run `music` again so the last chord rings out and falls silent on the final frame.",
      });
    }
  }
  // loudness range is measured over 3 second blocks: it says nothing about a clip of a few seconds
  if (
    metrics.loudnessRange !== undefined &&
    film.duration >= AUDIO_LIMITS.rateMinSeconds &&
    metrics.loudnessRange > AUDIO_LIMITS.loudnessRangeWarn
  ) {
    out.push({
      rule: "loudness-range",
      source: "audio",
      severity: "warning",
      layer: "mix",
      message: `The loudness range is ${metrics.loudnessRange.toFixed(1)} LU. Over ${AUDIO_LIMITS.loudnessRangeWarn} LU, phone speakers lose the quiet parts and headphones get the loud ones in the face.`,
      fix: "Raise the quiet sections' `energy` in `audio.music.energy`, lower the biggest hit with `audio.sfx.overrides`, or lower `master.duckDb`.",
    });
  }
  return out;
}

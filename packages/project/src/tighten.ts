/**
 * Cutting the pauses out of a recording of someone talking: read where FFmpeg hears silence, keep the
 * rest with a little air on both sides, and join the kept pieces with a short fade so no cut clicks.
 * Everything here is pure; the command runs FFmpeg.
 */

export interface Span {
  start: number;
  end: number;
}

/** More pieces than this makes a filter too long to pass to FFmpeg, and is not an edit a person wants. */
export const MAX_PIECES = 400;
/** A kept piece shorter than this is a stray noise between two pauses. */
const MIN_PIECE = 0.15;
/** Long enough to hide the click of a cut, too short to hear as a fade. */
const FADE = 0.012;

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The silences that FFmpeg's `silencedetect` wrote to its log. A silence still open runs to the end. */
export function parseSilences(log: string, duration: number): Span[] {
  const out: Span[] = [];
  let open: number | undefined;
  for (const m of log.matchAll(/silence_(start|end):\s*(-?\d+(?:\.\d+)?)/g)) {
    const at = Math.min(duration, Math.max(0, Number(m[2])));
    if (m[1] === "start") open = at;
    else if (open !== undefined) {
      out.push({ start: open, end: at });
      open = undefined;
    }
  }
  if (open !== undefined) out.push({ start: open, end: duration });
  return out.filter((s) => s.end > s.start);
}

/**
 * The pieces to keep. `pad` seconds of each pause stay next to the speech; a pause at the very start or
 * end of the file has speech on one side only, so it keeps air on that side only.
 */
export function keepSpans(silences: Span[], duration: number, pad: number): Span[] {
  const cuts = silences
    .map((s) => ({
      start: s.start <= 0.001 ? 0 : s.start + pad,
      end: s.end >= duration - 0.001 ? duration : s.end - pad,
    }))
    .filter((c) => c.end - c.start > 0.05)
    .sort((a, b) => a.start - b.start);
  const keep: Span[] = [];
  let at = 0;
  for (const cut of cuts) {
    if (cut.start - at >= MIN_PIECE) keep.push({ start: round(at), end: round(cut.start) });
    at = Math.max(at, cut.end);
  }
  if (duration - at >= MIN_PIECE) keep.push({ start: round(at), end: round(duration) });
  return keep;
}

export interface TightenFilterOptions {
  video: boolean;
  /** Center crop to 9:16 and scale to 1080 by 1920. */
  vertical: boolean;
  /** Integrated loudness target in LUFS, or undefined to leave the level alone. */
  loudness?: number;
}

/** The filter graph that cuts the input into the kept pieces and joins them. Outputs [v] and [a]. */
export function tightenFilter(keep: Span[], options: TightenFilterOptions): string {
  const chains: string[] = [];
  const pads: string[] = [];
  keep.forEach((k, i) => {
    const length = round(k.end - k.start);
    if (options.video) {
      chains.push(`[0:v]trim=start=${k.start}:end=${k.end},setpts=PTS-STARTPTS[v${i}]`);
      pads.push(`[v${i}]`);
    }
    chains.push(
      `[0:a]atrim=start=${k.start}:end=${k.end},asetpts=PTS-STARTPTS,afade=t=in:d=${FADE},afade=t=out:st=${round(Math.max(0, length - FADE))}:d=${FADE}[a${i}]`,
    );
    pads.push(`[a${i}]`);
  });
  const joinedVideo = options.video ? "[vj]" : "";
  chains.push(
    `${pads.join("")}concat=n=${keep.length}:v=${options.video ? 1 : 0}:a=1${joinedVideo}[aj]`,
  );
  if (options.video) {
    // Even sizes, because H.264 with 4:2:0 color needs them.
    const shape = options.vertical
      ? "crop=w='trunc(min(iw,ih*9/16)/2)*2':h='trunc(ih/2)*2',scale=1080:1920,setsar=1"
      : "scale='trunc(iw/2)*2':'trunc(ih/2)*2'";
    chains.push(`[vj]${shape}[v]`);
  }
  chains.push(
    options.loudness === undefined
      ? "[aj]anull[a]"
      : `[aj]loudnorm=I=${options.loudness}:TP=-1.5:LRA=11,aresample=48000[a]`,
  );
  return chains.join(";");
}

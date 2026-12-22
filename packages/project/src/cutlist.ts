/**
 * Editing a recording by its words. A transcript names every word and line; the person (or agent)
 * says which to keep or drop; this turns that into the stretches of the source to use, in order, and
 * the times of the words on the new timeline. Everything here is pure; the command runs FFmpeg.
 */

export interface TranscriptWord {
  id: string;
  text: string;
  start: number;
  end: number;
  estimated?: boolean;
  filler?: boolean;
}

export interface TranscriptLine {
  id: string;
  start: number;
  end: number;
  /** 1 based numbers of the first and last word. */
  first: number;
  last: number;
  text: string;
}

export interface Transcript {
  version: number;
  duration: number;
  words: TranscriptWord[];
  lines: TranscriptLine[];
  /** Voice-loud stretches that belong to no word: an "um" left unwritten, a cough, a false start. */
  sounds: { id: string; start: number; end: number }[];
  source?: string;
}

export class CutError extends Error {
  override name = "CutError";
}

export interface Piece {
  /** Seconds in the source. */
  start: number;
  end: number;
  /** Where this piece begins on the new timeline. */
  at: number;
  /** Indexes into the transcript's words. */
  words: number[];
}

export interface OutWord {
  text: string;
  start: number;
  end: number;
  piece: number;
}

export interface CutPlan {
  pieces: Piece[];
  words: OutWord[];
  seconds: number;
  droppedWords: number;
  droppedSounds: number;
}

export interface CutOptions {
  /** Lines, words or ranges, in the order wanted. Everything, in source order, when absent. */
  keep?: string | undefined;
  drop?: string | undefined;
  /** Also drop filler words and sounds that belong to no word. */
  fillers?: boolean;
  /** Pauses longer than this are shortened. */
  maxPause: number;
  /** Air kept on each side of a cut. */
  pad: number;
  /** Cut points land on this frame grid. 0 for sound only. */
  fps: number;
  /** Start a new piece before these words even when nothing is cut (a change of framing). */
  splitBefore?: ReadonlySet<number>;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

interface Selection {
  words: number[];
  sounds: Set<string>;
}

/** "L2,L5-L7,w14-w20,s1" as word indexes, in the order written. */
export function parseSelection(spec: string, transcript: Transcript): Selection {
  const words: number[] = [];
  const sounds = new Set<string>();
  const line = (n: number) => {
    const found = transcript.lines.find((l) => l.id === `L${n}`);
    if (!found)
      throw new CutError(`There is no line L${n}. Lines run to L${transcript.lines.length}.`);
    return found;
  };
  const word = (n: number) => {
    if (n < 1 || n > transcript.words.length)
      throw new CutError(`There is no word w${n}. Words run to w${transcript.words.length}.`);
    return n - 1;
  };
  for (const item of spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const m = /^([Lws])(\d+)(?:-\1?(\d+))?$/.exec(item);
    if (!m)
      throw new CutError(`"${item}" is not a line (L3), a word (w12), a sound (s1) or a range.`);
    const [, kind, a, b] = m;
    const from = Number(a);
    const to = b === undefined ? from : Number(b);
    if (to < from) throw new CutError(`"${item}" runs backwards.`);
    for (let n = from; n <= to; n += 1) {
      if (kind === "L") {
        const l = line(n);
        for (let w = l.first; w <= l.last; w += 1) words.push(word(w));
      } else if (kind === "w") words.push(word(n));
      else {
        if (!transcript.sounds.some((s) => s.id === `s${n}`))
          throw new CutError(`There is no sound s${n}.`);
        sounds.add(`s${n}`);
      }
    }
  }
  return { words, sounds };
}

export function planCut(transcript: Transcript, options: CutOptions): CutPlan {
  const { maxPause, pad, fps } = options;
  const all = transcript.words;
  if (all.length === 0) throw new CutError("The transcript has no words.");

  const kept = options.keep ? parseSelection(options.keep, transcript) : undefined;
  const dropped = options.drop
    ? parseSelection(options.drop, transcript)
    : { words: [], sounds: new Set<string>() };
  const gone = new Set(dropped.words);
  const order = (kept?.words ?? all.map((_, i) => i)).filter(
    (i) => !gone.has(i) && !(options.fillers && all[i]?.filler),
  );
  if (order.length === 0) throw new CutError("Nothing is left to keep.");
  const cutSounds = transcript.sounds.filter((s) => options.fillers || dropped.sounds.has(s.id));

  const soundBetween = (from: number, to: number) =>
    cutSounds.some((s) => s.start < to && s.end > from);

  const groups: number[][] = [];
  for (const i of order) {
    const group = groups.at(-1);
    const prev = group?.at(-1);
    const a = prev === undefined ? undefined : all[prev];
    const b = all[i] as TranscriptWord;
    const joined =
      a !== undefined &&
      prev === i - 1 &&
      b.start - a.end <= maxPause &&
      !soundBetween(a.end, b.start) &&
      !options.splitBefore?.has(i);
    if (joined) group?.push(i);
    else groups.push([i]);
  }

  const chosen = new Set(order);
  const frameDown = (t: number) => (fps > 0 ? Math.floor(t * fps + 1e-6) / fps : t);
  const frameUp = (t: number) => (fps > 0 ? Math.ceil(t * fps - 1e-6) / fps : t);

  const pieces: Piece[] = [];
  const words: OutWord[] = [];
  let at = 0;
  for (const group of groups) {
    const first = group[0] as number;
    const last = group.at(-1) as number;
    const head = all[first] as TranscriptWord;
    const tail = all[last] as TranscriptWord;
    let start = head.start - pad;
    let end = tail.end + pad;
    // The air must not reach into something that was taken out.
    const before = all[first - 1];
    if (before && !chosen.has(first - 1)) start = Math.max(start, Math.min(before.end, head.start));
    const after = all[last + 1];
    if (after && !chosen.has(last + 1)) end = Math.min(end, Math.max(after.start, tail.end));
    for (const s of cutSounds) {
      if (s.end <= head.start + 0.05) start = Math.max(start, Math.min(s.end, head.start));
      if (s.start >= tail.end - 0.05) end = Math.min(end, Math.max(s.start, tail.end));
    }
    start = Math.max(0, frameDown(Math.max(0, start)));
    end = Math.min(transcript.duration, frameUp(end));
    // A split with nothing removed must not repeat the frames the last piece already showed.
    const earlier = pieces.at(-1);
    if (earlier && earlier.words.at(-1) === first - 1 && start < earlier.end) start = earlier.end;
    if (end - start < 0.05) continue;
    const index = pieces.length;
    pieces.push({ start: round(start), end: round(end), at: round(at), words: group });
    for (const i of group) {
      const w = all[i] as TranscriptWord;
      words.push({
        text: w.text,
        start: round(at + Math.max(0, w.start - start)),
        end: round(at + Math.max(0, Math.min(end, w.end) - start)),
        piece: index,
      });
    }
    at += end - start;
  }
  return {
    pieces,
    words,
    seconds: round(at),
    droppedWords: all.length - chosen.size,
    droppedSounds: cutSounds.length,
  };
}

export interface Cue {
  start: number;
  end: number;
  /** One or two rows of words. */
  rows: OutWord[][];
}

/** Words grouped into captions: at most two rows of `maxChars`, broken at sentences and pauses. */
export function captionCues(words: OutWord[], maxChars: number, maxRows = 2): Cue[] {
  const cues: Cue[] = [];
  let rows: OutWord[][] = [[]];
  const length = (row: OutWord[]) => row.reduce((n, w) => n + w.text.length + 1, -1);
  const flush = () => {
    const flat = rows.flat();
    if (flat.length > 0)
      cues.push({
        start: (flat[0] as OutWord).start,
        end: (flat.at(-1) as OutWord).end,
        rows: rows.filter((r) => r.length > 0),
      });
    rows = [[]];
  };
  words.forEach((word, i) => {
    let row = rows.at(-1) as OutWord[];
    if (row.length > 0 && length(row) + 1 + word.text.length > maxChars) {
      if (rows.length >= maxRows) flush();
      else rows.push([]);
      row = rows.at(-1) as OutWord[];
    }
    row.push(word);
    const next = words[i + 1];
    if (!next || /[.?!]["')\]]*$/.test(word.text) || next.start - word.end > 0.4) flush();
  });
  // A caption stays up a moment, and never runs into the next one.
  cues.forEach((cue, i) => {
    const next = cues[i + 1];
    cue.end = round(next ? Math.min(next.start, cue.end + 0.3) : cue.end + 0.3);
  });
  return cues;
}

function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
}

export function toSrt(cues: Cue[]): string {
  return cues
    .map(
      (cue, i) =>
        `${i + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.rows
          .map((row) => row.map((w) => w.text).join(" "))
          .join("\n")}\n`,
    )
    .join("\n");
}

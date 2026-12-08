import type { Viseme } from "./rig.js";

/**
 * Lip sync: the model's own phoneme times become mouth shapes. The mouth leads the sound by a
 * little, as it does in animation (the lips move before the sound comes out), shapes shorter than
 * two frames are folded into their neighbours so the mouth does not flutter, and silence closes it.
 */

export interface PhonemeSpan {
  p: string;
  start: number;
  end: number;
}

const GROUPS: [string, Viseme][] = [
  ["pbm", "mbp"],
  ["fv", "fv"],
  ["oɔɒ", "o"],
  ["uʊwɯ", "u"],
  ["eɛæ", "e"],
  ["aɑʌ", "a"],
  ["iɪy", "i"],
  ["lɫ", "l"],
  ["szʃʒʧʤdtnθðkgŋhɡ", "s"],
  ["əɚɜɝrɹɾɐ", "e"],
];

const MAP = new Map<string, Viseme>();
for (const [chars, viseme] of GROUPS) for (const c of chars) MAP.set(c, viseme);

/** The mouth shape of one phoneme character, or undefined when it makes no shape (stress, length marks). */
export function visemeOf(phoneme: string): Viseme | undefined {
  if (
    phoneme === " " ||
    phoneme === "," ||
    phoneme === "." ||
    phoneme === "!" ||
    phoneme === "?" ||
    phoneme === "…" ||
    phoneme === ";" ||
    phoneme === ":"
  )
    return "rest";
  if ("ˈˌːˑ̃̈".includes(phoneme)) return undefined;
  return MAP.get(phoneme) ?? "e";
}

export interface LipSyncOptions {
  fps: number;
  /** Seconds the mouth moves ahead of the sound. Default 0.06. */
  lead?: number;
  /** The shortest a shape may stay, in frames. Default 2. */
  minFrames?: number;
}

export interface VisemeKey {
  t: number;
  v: Viseme;
  /** The phoneme start the key was made from, before the lead and the frame grid. */
  source: number;
}

/**
 * Mouth shape keys for a list of phonemes. Keys fall on frame times, so the mouth changes on a
 * frame and never between two.
 */
export function lipSync(phonemes: PhonemeSpan[], options: LipSyncOptions): VisemeKey[] {
  const frame = 1 / options.fps;
  const lead = options.lead ?? 0.06;
  const minHold = (options.minFrames ?? 2) * frame;
  const raw: { t: number; v: Viseme; end: number; source: number }[] = [];
  for (const ph of phonemes) {
    const v = visemeOf(ph.p);
    if (!v) continue;
    const last = raw[raw.length - 1];
    if (last && last.v === v && ph.start - last.end < 0.02) {
      last.end = ph.end;
      continue;
    }
    raw.push({ t: ph.start, v, end: ph.end, source: ph.start });
  }
  // fold shapes that are too short into the one before, unless they are a lip closure (mbp), which must show
  const kept: typeof raw = [];
  for (const key of raw) {
    const duration = key.end - key.t;
    const last = kept[kept.length - 1];
    if (last && duration < minHold && key.v !== "mbp" && key.v !== "rest" && key.v !== "fv") {
      last.end = Math.max(last.end, key.end);
      continue;
    }
    kept.push(key);
  }
  const keys: VisemeKey[] = [];
  for (const key of kept) {
    const t = Math.max(0, Math.round((key.t - lead) / frame) * frame);
    const previous = keys[keys.length - 1];
    if (previous && t <= previous.t) {
      // two shapes would land on the same frame: the later one wins, one frame after
      keys.push({ t: previous.t + frame, v: key.v, source: key.source });
    } else keys.push({ t, v: key.v, source: key.source });
  }
  return keys;
}

/** The shape showing at a time, from a key list. */
export function visemeAt(keys: { t: number; v: Viseme }[], t: number): Viseme {
  let shape: Viseme = "rest";
  for (const key of keys) {
    if (key.t <= t + 1e-9) shape = key.v;
    else break;
  }
  return shape;
}

/**
 * How far the displayed shapes are from the phoneme times, in frames, on average. Each key is
 * compared with the time it ought to land: the phoneme's start minus the lead.
 */
export function lipSyncError(
  keys: VisemeKey[],
  options: LipSyncOptions,
): { meanFrames: number; maxFrames: number } {
  const frame = 1 / options.fps;
  const lead = options.lead ?? 0.06;
  if (keys.length === 0) return { meanFrames: 0, maxFrames: 0 };
  const errors = keys.map((k) => Math.abs(k.t - Math.max(0, k.source - lead)) / frame);
  return {
    meanFrames: errors.reduce((a, b) => a + b, 0) / errors.length,
    maxFrames: Math.max(...errors),
  };
}

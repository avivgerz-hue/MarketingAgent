export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

const normal = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Whether the voice says the words of a text block while it is on screen. Words that are spoken as
 * they appear do not need the full read-twice hold: the viewer hears them once and reads them once.
 * At least three quarters of the words must be spoken, in order, within the window (plus a margin).
 */
export function isNarrated(
  text: string,
  words: readonly TimedWord[] | undefined,
  from: number,
  to: number,
): boolean {
  if (!words || words.length === 0) return false;
  const wanted = text
    .replace(/\*\*/g, "")
    .split(/\s+/)
    .map(normal)
    .filter((w) => w.length > 0);
  if (wanted.length === 0) return false;
  const spoken = words
    .filter((w) => w.start >= from - 0.6 && w.start <= to + 0.6)
    .map((w) => normal(w.text))
    .filter((w) => w.length > 0);
  let at = 0;
  let matched = 0;
  for (const w of wanted) {
    const found = spoken.indexOf(w, at);
    if (found >= 0) {
      matched += 1;
      at = found + 1;
    }
  }
  return matched / wanted.length >= 0.75;
}

/** The hold that a narrated block needs: spoken once, read once, plus a moment. */
export function narratedHoldSec(wordCount: number): number {
  return Math.max(0.9, wordCount / 3.3 + 0.3);
}

/** How much of a transition still counts as readable time for the scene that is leaving. */
export const TRANSITION_READABLE_SHARE = 0.4;

import type { FontFile } from "./fonts.js";
import { MeasuredFont, measureRun } from "./measure.js";

export interface TextRun {
  text: string;
  emphasis: boolean;
}

/** Splits text on **double asterisks** into runs. Throws on an unclosed marker. */
export function parseRuns(text: string): TextRun[] {
  const parts = text.split("**");
  if (parts.length % 2 === 0) {
    throw new Error(`The text has an unclosed ** emphasis marker: "${text}"`);
  }
  return parts
    .map((part, i) => ({ text: part, emphasis: i % 2 === 1 }))
    .filter((run) => run.text.length > 0);
}

export interface WordToken {
  text: string;
  /** True when every character of the word is emphasized. */
  emphasis: boolean;
  /** Emphasis per character, so **only part** of a word can be marked. */
  flags: boolean[];
}

/** Words in order. Runs that touch without a space between them join into one word. */
export function tokenize(runs: TextRun[]): WordToken[][] {
  const paragraphs: WordToken[][] = [[]];
  let open: WordToken | undefined;
  const flush = () => {
    open = undefined;
  };
  for (const run of runs) {
    const pieces = run.text.split(/(\s+)/);
    for (const piece of pieces) {
      if (piece === "") continue;
      if (/^\s+$/.test(piece)) {
        flush();
        const breaks = (piece.match(/\n/g) ?? []).length;
        for (let i = 0; i < breaks; i += 1) paragraphs.push([]);
        continue;
      }
      const flags = Array.from(piece).map(() => run.emphasis);
      if (open) {
        open.text += piece;
        open.flags.push(...flags);
      } else {
        open = { text: piece, emphasis: false, flags };
        paragraphs[paragraphs.length - 1]?.push(open);
      }
    }
  }
  const result = paragraphs.filter((p) => p.length > 0);
  for (const paragraph of result)
    for (const word of paragraph) word.emphasis = word.flags.every(Boolean);
  return result;
}

export interface PlacedChar {
  ch: string;
  /** Left edge relative to the start of its word. */
  x: number;
}

export interface PlacedWord {
  text: string;
  emphasis: boolean;
  /** Left edge relative to the start of its line. */
  x: number;
  width: number;
  chars: PlacedChar[];
  /** Per character emphasis, present only when part of the word is emphasized. */
  mixed?: boolean[] | undefined;
  /** Set when the word holds the {n} counter. */
  counter?:
    | {
        prefix: string;
        prefixWidth: number;
        number: string;
        numberWidth: number;
        suffix: string;
        suffixX: number;
      }
    | undefined;
}

export interface PlacedLine {
  /** Top of the line box relative to the top of the block. */
  top: number;
  width: number;
  /** Left edge of the line relative to the left of the block, from alignment. */
  x: number;
  words: PlacedWord[];
}

export interface TextLayout {
  sizePx: number;
  /** Letter spacing in pixels. Chrome splits it evenly around each glyph, which the markup corrects for. */
  trackingPx: number;
  lineHeight: number;
  lines: PlacedLine[];
  /** Width of the widest line. */
  width: number;
  /** Height of all line boxes. */
  height: number;
  /** Distance from the block top to the top of the capital letters of the first line. */
  capTop: number;
  /** Distance from the block top to the baseline of the last line. */
  lastBaseline: number;
  /** Where descenders end below the last baseline. */
  inkBottom: number;
  /** The size multiplier that shrink to fit applied, 1 when none. */
  scale: number;
  fits: boolean;
  problems: string[];
}

export interface TextLayoutInput {
  text: string;
  font: FontFile;
  sizePx: number;
  trackingEm: number;
  leading: number;
  upper: boolean;
  maxWidth: number;
  /** Height the block must fit in. Measured from cap top to descender. */
  maxHeight?: number | undefined;
  maxLines?: number | undefined;
  balance: boolean;
  /** shrink lowers the size until it fits. fill does the same and says so is intended. */
  fit: "none" | "shrink" | "fill";
  align: "left" | "center" | "right";
  /** The final text of the counter, used for measuring words that hold {n}. */
  counterText?: string | undefined;
  /** Opening quotes and brackets hang outside the left edge of left aligned text. */
  hanging?: boolean | undefined;
  /** Counter digits are tabular so the number does not jitter while it counts. Default: true. */
  tabularNumbers?: boolean | undefined;
}

/** Characters that hang: opening quotes and brackets. */
const HANGING = new Set(["\u201c", "\u2018", "\u00ab", "\u201e", '"', "'", "(", "[", "{"]);

const DESCENDER_EM = 0.22;
const MIN_SHRINK = 0.45;
const MIN_FILL = 0.2;

const WEAK_LINE_END = new Set(
  "a an the of to in on for and or but with your my our is at by from as that than so".split(" "),
);

interface Measured {
  token: WordToken;
  width: number;
}

function layoutOnce(
  input: TextLayoutInput,
  size: number,
  tokens: WordToken[][],
  font: MeasuredFont,
): Omit<TextLayout, "scale" | "fits" | "problems"> & { tooWide: string[] } {
  // Between two words the pen moves by the space glyph plus the tracking of the last character.
  const space = measureRun(font, " ", size, input.trackingEm);
  // Tight display tracking would close the space between words completely, so a word gap never
  // gets narrower than a fifth of the type size, nor wider than a third (extended faces have wide spaces).
  // Opened tracking (small capitals set at 0.1 to 0.2 em) spaces the letters as far apart as the
  // words would be, so the gap between words grows by twice the tracking: "ONION SKIN", not "ONIONSKIN".
  const open = Math.max(0, input.trackingEm);
  const gap = Math.min(
    (0.34 + 2 * open) * size,
    Math.max((space.advances[0] ?? 0) + (input.trackingEm + open) * size, 0.2 * size),
  );
  const COUNTER = "{n}";
  const textOf = (token: WordToken): string => {
    const raw =
      token.text.includes(COUNTER) && input.counterText !== undefined
        ? token.text.replace(COUNTER, input.counterText)
        : token.text;
    return input.upper ? raw.toUpperCase() : raw;
  };
  const measure = (token: WordToken): Measured => {
    const run = measureRun(
      font,
      textOf(token),
      size,
      input.trackingEm,
      token.text.includes(COUNTER) && input.tabularNumbers !== false,
    );
    return { token, width: run.width };
  };

  const breakParagraph = (words: Measured[], limit: number): Measured[][] => {
    const lines: Measured[][] = [];
    let current: Measured[] = [];
    let used = 0;
    for (const word of words) {
      const add = current.length === 0 ? word.width : used + gap + word.width;
      if (current.length > 0 && add > limit + 0.01) {
        lines.push(current);
        current = [word];
        used = word.width;
      } else {
        current.push(word);
        used = add;
      }
    }
    if (current.length > 0) lines.push(current);
    return lines;
  };

  const lineWidth = (words: Measured[]) =>
    words.reduce((sum, w, i) => sum + w.width + (i > 0 ? gap : 0), 0);

  const sentenceLines = (words: Measured[]): Measured[][] | undefined => {
    const groups: Measured[][] = [];
    let current: Measured[] = [];
    for (const word of words) {
      current.push(word);
      if (/[.!?]["'”’)]*$/.test(word.token.text)) {
        groups.push(current);
        current = [];
      }
    }
    if (current.length > 0) groups.push(current);
    if (groups.length < 2 || groups.length > 3) return undefined;
    if (groups.some((g) => lineWidth(g) > input.maxWidth + 0.01)) return undefined;
    // an orphaned single word is only worth its own line when every line is that short
    return groups;
  };

  /**
   * A line never ends on a small function word ("You broke your / streak"): the word goes down to
   * the next line when that line has room, so the break falls at a phrase.
   */
  const weakEnd = (words: Measured[]) =>
    words.length > 1 &&
    WEAK_LINE_END.has(
      (words[words.length - 1] as Measured).token.text.toLowerCase().replace(/[^a-z]/g, ""),
    );

  /**
   * The line breaks a typographer would choose: lines of even length, none ending on a small
   * function word ("of", "the", "your"), found by dynamic programming over every possible break.
   * It may use one more line than the greedy fit when that is the only way to avoid a bad end.
   */
  const phraseBreaks = (
    lines: Measured[][],
    paragraph: Measured[],
    target: number,
  ): Measured[][] => {
    const n = paragraph.length;
    const cost = (from: number, to: number, last: boolean): number => {
      const words = paragraph.slice(from, to);
      const width = lineWidth(words);
      if (width > input.maxWidth + 0.01) return Number.POSITIVE_INFINITY;
      let c = 0;
      if (!last) {
        const slack = width - target;
        c += slack < 0 ? slack * slack : 4 * slack * slack;
        if (weakEnd(words)) c += (0.7 * target) ** 2;
      } else if (words.length === 1 && n > 2) {
        c += (0.3 * target) ** 2;
      }
      return c;
    };
    const solve = (count: number): { total: number; breaks: number[] } => {
      const best: number[][] = Array.from({ length: count + 1 }, () =>
        new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY),
      );
      const from: number[][] = Array.from({ length: count + 1 }, () =>
        new Array<number>(n + 1).fill(0),
      );
      best[0]![0] = 0;
      for (let k = 1; k <= count; k += 1) {
        for (let j = k; j <= n; j += 1) {
          for (let i = k - 1; i < j; i += 1) {
            const prev = best[k - 1]?.[i] as number;
            if (!Number.isFinite(prev)) continue;
            const c = prev + cost(i, j, k === count && j === n);
            if (c < (best[k]?.[j] as number)) {
              best[k]![j] = c;
              from[k]![j] = i;
            }
          }
        }
      }
      const breaks: number[] = [];
      let j = n;
      for (let k = count; k >= 1; k -= 1) {
        breaks.unshift(j);
        j = from[k]?.[j] as number;
      }
      return { total: best[count]?.[n] as number, breaks };
    };
    const base = solve(lines.length);
    const more = lines.length + 1 <= n ? solve(lines.length + 1) : base;
    const extraLine = (0.5 * target) ** 2;
    const pick = more.total + extraLine < base.total ? more : base;
    if (!Number.isFinite(pick.total)) return lines;
    const out: Measured[][] = [];
    let start = 0;
    for (const end of pick.breaks) {
      out.push(paragraph.slice(start, end));
      start = end;
    }
    return out;
  };

  const paragraphs = tokens.map((p) => p.map(measure));
  const tooWide: string[] = [];
  for (const p of paragraphs)
    for (const w of p) if (w.width > input.maxWidth + 0.5) tooWide.push(w.token.text);

  const broken = paragraphs.flatMap((p) => {
    const greedy = breakParagraph(p, input.maxWidth);
    // Two sentences that each fit a line are set as two lines: the break falls where the voice pauses.
    const sentences = sentenceLines(p);
    if (greedy.length >= 2 && sentences) return sentences;
    // A lone word on the last line (an orphan) is evened out even when balancing was not asked for.
    const orphan =
      greedy.length >= 2 && (greedy[greedy.length - 1]?.length ?? 0) === 1 && p.length > 2;
    if ((!input.balance && !orphan) || greedy.length < 2)
      return phraseBreaks(greedy, p, input.maxWidth);
    // Narrowest width that keeps the same number of lines: even out the line lengths.
    let low = Math.max(...p.map((w) => w.width));
    let high = input.maxWidth;
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) / 2;
      if (breakParagraph(p, mid).length <= greedy.length) high = mid;
      else low = mid;
    }
    return phraseBreaks(breakParagraph(p, high), p, high);
  });

  const lineHeight = size * input.leading;
  const placed: PlacedLine[] = broken.map((words, index) => {
    let pen = 0;
    const placedWords: PlacedWord[] = words.map((word, i) => {
      if (i > 0) pen += gap;
      const text = textOf(word.token);
      const hasCounter = word.token.text.includes(COUNTER) && input.counterText !== undefined;
      const run = measureRun(
        font,
        text,
        size,
        input.trackingEm,
        hasCounter && input.tabularNumbers !== false,
      );
      const out: PlacedWord = {
        text,
        emphasis: word.token.emphasis,
        x: pen,
        width: word.width,
        chars: Array.from(text).map((ch, c) => ({ ch, x: run.xs[c] ?? 0 })),
      };
      if (
        !word.token.emphasis &&
        word.token.flags.some(Boolean) &&
        word.token.flags.length === out.chars.length
      ) {
        out.mixed = word.token.flags;
      }
      if (hasCounter && input.counterText !== undefined) {
        const raw = input.upper
          ? word.token.text.toUpperCase().replace("{N}", COUNTER)
          : word.token.text;
        const at = raw.indexOf(COUNTER);
        const prefix = raw.slice(0, at);
        const suffix = raw.slice(at + COUNTER.length);
        const numberLength = Array.from(input.counterText).length;
        const startOfNumber = run.xs[Array.from(prefix).length] ?? 0;
        const startOfSuffix = run.xs[Array.from(prefix).length + numberLength] ?? run.width;
        out.counter = {
          prefix,
          prefixWidth: startOfNumber,
          number: input.counterText,
          numberWidth: startOfSuffix - startOfNumber,
          suffix,
          suffixX: startOfSuffix,
        };
      }
      pen += word.width;
      return out;
    });
    return { top: index * lineHeight, width: lineWidth(words), x: 0, words: placedWords };
  });

  const blockWidth = Math.max(0, ...placed.map((l) => l.width));
  for (const line of placed) {
    line.x =
      input.align === "left"
        ? 0
        : input.align === "center"
          ? (blockWidth - line.width) / 2
          : blockWidth - line.width;
    if (input.hanging && input.align === "left") {
      const first = line.words[0]?.chars[0];
      if (first && HANGING.has(first.ch)) {
        const second = line.words[0]?.chars[1]?.x ?? line.words[0]?.width ?? 0;
        line.x -= second - first.x;
      }
    }
  }

  const m = font.metrics;
  const contentHeight = (m.ascent + m.descent) * size;
  const halfLeading = (lineHeight - contentHeight) / 2;
  const baseline = halfLeading + m.ascent * size;
  const capTop = baseline - m.capHeight * size;
  const lastBaseline = (placed.length - 1) * lineHeight + baseline;

  return {
    sizePx: size,
    trackingPx: input.trackingEm * size,
    lineHeight,
    lines: placed,
    width: blockWidth,
    height: placed.length * lineHeight,
    capTop,
    lastBaseline,
    inkBottom: lastBaseline + DESCENDER_EM * size,
    tooWide,
  };
}

/** The last line is one word and under 30 percent of the widest line: the lint's orphan. */
function hasOrphan(r: { lines: { words: unknown[]; width: number }[] }): boolean {
  if (r.lines.length < 2) return false;
  const last = r.lines[r.lines.length - 1];
  if (last?.words.length !== 1) return false;
  const widest = Math.max(...r.lines.map((l) => l.width));
  return widest > 0 && last.width / widest < 0.3;
}

/** A line, not the last, that ends on a small word: "It hides in / averages". The lint's bad break. */
function hasWeakEnd(r: { lines: { words: { text: string }[] }[] }): boolean {
  return r.lines.slice(0, -1).some((line) => {
    const last = line.words[line.words.length - 1]?.text.toLowerCase().replace(/[^a-z]/g, "") ?? "";
    return line.words.length > 1 && WEAK_LINE_END.has(last);
  });
}

/** Lays out text in a box: breaks lines, balances them, and optionally shrinks to fit. */
export function layoutText(input: TextLayoutInput): TextLayout {
  const font = MeasuredFont.of(input.font);
  const tokens = tokenize(parseRuns(input.text));
  const missing = font.covers(
    input.text
      .replace(/\*\*/g, "")
      .replace("{n}", input.counterText ?? "")
      .replace(/\s/g, ""),
  );
  const problems: string[] = [];
  if (missing.length > 0) {
    problems.push(
      `The font ${input.font.family} has no glyph for ${[...new Set(missing)].map((c) => `"${c}"`).join(", ")}.`,
    );
  }

  let scale = 1;
  let result = layoutOnce(input, input.sizePx, tokens, font);
  const fitsNow = (r: typeof result): boolean => {
    const inkHeight = r.inkBottom - r.capTop;
    return (
      r.tooWide.length === 0 &&
      (input.maxLines === undefined || r.lines.length <= input.maxLines) &&
      (input.maxHeight === undefined || inkHeight <= input.maxHeight + 0.5)
    );
  };
  if (input.fit === "shrink" || input.fit === "fill") {
    const floor = input.fit === "fill" ? MIN_FILL : MIN_SHRINK;
    while (!fitsNow(result) && scale > floor) {
      scale *= 0.96;
      result = layoutOnce(input, input.sizePx * scale, tokens, font);
    }
  }
  // A single short word left alone on the last line is worse than text a little smaller: when a
  // shrink of up to a fifth sets the line with a companion, take it (and say so in the scale).
  if ((input.fit === "shrink" || input.fit === "fill") && hasOrphan(result)) {
    for (let trial = scale * 0.96; trial >= scale * 0.8 - 1e-9; trial *= 0.96) {
      const next = layoutOnce(input, input.sizePx * trial, tokens, font);
      if (!fitsNow(next) || hasOrphan(next)) continue;
      scale = trial;
      result = next;
      break;
    }
  }
  // Ending a line on "in" or "is" is worse than text a little smaller, by the same allowance.
  if ((input.fit === "shrink" || input.fit === "fill") && hasWeakEnd(result)) {
    for (let trial = scale * 0.96; trial >= scale * 0.8 - 1e-9; trial *= 0.96) {
      const next = layoutOnce(input, input.sizePx * trial, tokens, font);
      if (!fitsNow(next) || hasWeakEnd(next) || hasOrphan(next)) continue;
      scale = trial;
      result = next;
      break;
    }
  }
  const fits = fitsNow(result);
  if (!fits) {
    if (result.tooWide.length > 0)
      problems.push(`The word "${result.tooWide[0]}" is wider than its box.`);
    if (input.maxLines !== undefined && result.lines.length > input.maxLines) {
      problems.push(
        `The text needs ${result.lines.length} lines but the limit is ${input.maxLines}.`,
      );
    }
    if (input.maxHeight !== undefined && result.inkBottom - result.capTop > input.maxHeight + 0.5) {
      problems.push(
        `The text is ${Math.round(result.inkBottom - result.capTop)} px tall but its box is ${Math.round(input.maxHeight)} px.`,
      );
    }
  }
  const { tooWide: _tooWide, ...layout } = result;
  return { ...layout, scale, fits, problems };
}

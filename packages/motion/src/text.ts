/**
 * Splitting text into animatable pieces. The plan is pure (testable without a browser);
 * `splitText` applies it to the DOM once, at build time, never during playback.
 */

export type SplitMode = "chars" | "words" | "lines";

export interface SplitPlan {
  /** Words in order. For "chars", each word lists its characters. */
  words: { text: string; chars: string[] }[];
}

/** Splits on spaces. Grapheme clusters stay together so emoji and accents are not broken. */
export function planSplit(text: string): SplitPlan {
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  const words = text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((word) => ({
      text: word,
      chars: Array.from(segmenter.segment(word), (part) => part.segment),
    }));
  return { words };
}

/**
 * Groups items by the visual line they sit on, given each item's top edge. Items whose tops
 * differ by no more than `tolerance` pixels share a line. Pure, so it is testable without a browser.
 */
export function groupByLine(tops: readonly number[], tolerance = 2): number[][] {
  const lines: number[][] = [];
  let currentTop = Number.NEGATIVE_INFINITY;
  tops.forEach((top, index) => {
    if (lines.length === 0 || Math.abs(top - currentTop) > tolerance) {
      lines.push([index]);
      currentTop = top;
    } else {
      lines[lines.length - 1]?.push(index);
    }
  });
  return lines;
}

export interface SplitOptions {
  mode?: SplitMode | undefined;
  /**
   * Wrap each piece in a clipping box, so pieces can rise out of an invisible line.
   * `maskPad` is extra room below the baseline, in em, so descenders (g, y, p) are not cut.
   */
  mask?: boolean | undefined;
  maskPad?: number | undefined;
}

export interface SplitResult {
  /** The elements to animate: characters or words. */
  pieces: HTMLElement[];
  words: HTMLElement[];
}

/** Replaces an element's text with spans. The original text stays available to screen readers. */
export function splitText(host: HTMLElement, options: SplitOptions = {}): SplitResult {
  const mode = options.mode ?? "chars";
  const text = host.textContent ?? "";
  if (mode === "lines") return splitLines(host, text, options);
  const plan = planSplit(text);
  const doc = host.ownerDocument;
  const pad = options.maskPad ?? 0.22;

  host.setAttribute("aria-label", text);
  host.textContent = "";

  const pieces: HTMLElement[] = [];
  const wordEls: HTMLElement[] = [];

  const makePiece = (content: string): HTMLElement => {
    const piece = doc.createElement("span");
    piece.textContent = content;
    piece.setAttribute("aria-hidden", "true");
    piece.style.display = "inline-block";
    piece.style.whiteSpace = "pre";
    if (!options.mask) return piece;
    const mask = doc.createElement("span");
    mask.style.display = "inline-block";
    mask.style.overflow = "hidden";
    mask.style.verticalAlign = "top";
    mask.style.paddingBottom = `${pad}em`;
    mask.style.marginBottom = `${-pad}em`;
    mask.appendChild(piece);
    return mask;
  };

  plan.words.forEach((word, index) => {
    const wordEl = doc.createElement("span");
    wordEl.style.display = "inline-block";
    wordEl.style.whiteSpace = "nowrap";
    wordEl.setAttribute("aria-hidden", "true");
    if (mode === "chars") {
      for (const char of word.chars) {
        const outer = makePiece(char);
        wordEl.appendChild(outer);
        pieces.push(options.mask ? (outer.firstElementChild as HTMLElement) : outer);
      }
    } else {
      const outer = makePiece(word.text);
      wordEl.appendChild(outer);
      pieces.push(options.mask ? (outer.firstElementChild as HTMLElement) : outer);
    }
    host.appendChild(wordEl);
    wordEls.push(wordEl);
    if (index < plan.words.length - 1) host.appendChild(doc.createTextNode(" "));
  });

  return { pieces, words: wordEls };
}

/**
 * Lines depend on layout, so they are read from the browser after fonts have loaded: each word
 * is placed, its top edge read, and words that share a top become one line element.
 */
function splitLines(host: HTMLElement, text: string, options: SplitOptions): SplitResult {
  const doc = host.ownerDocument;
  const pad = options.maskPad ?? 0.22;
  const plan = planSplit(text);
  host.setAttribute("aria-label", text);
  host.textContent = "";

  const words = plan.words.map((word, index) => {
    const el = doc.createElement("span");
    el.textContent = word.text;
    el.style.display = "inline-block";
    host.appendChild(el);
    if (index < plan.words.length - 1) host.appendChild(doc.createTextNode(" "));
    return el;
  });
  const groups = groupByLine(words.map((el) => el.offsetTop));

  host.textContent = "";
  const lines = groups.map((group) => {
    const line = doc.createElement("span");
    line.style.display = "block";
    line.style.whiteSpace = "nowrap";
    line.setAttribute("aria-hidden", "true");
    group.forEach((wordIndex, i) => {
      const word = words[wordIndex] as HTMLElement;
      line.appendChild(word);
      if (i < group.length - 1) line.appendChild(doc.createTextNode(" "));
    });
    if (!options.mask) {
      host.appendChild(line);
      return line;
    }
    const mask = doc.createElement("span");
    mask.style.display = "block";
    mask.style.overflow = "hidden";
    mask.style.paddingBottom = `${pad}em`;
    mask.style.marginBottom = `${-pad}em`;
    mask.appendChild(line);
    host.appendChild(mask);
    return line;
  });
  return { pieces: lines, words };
}

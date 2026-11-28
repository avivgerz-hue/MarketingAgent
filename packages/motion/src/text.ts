/**
 * Splitting text into animatable pieces. The plan is pure (testable without a browser);
 * `splitText` applies it to the DOM once, at build time, never during playback.
 */

export type SplitMode = "chars" | "words";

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

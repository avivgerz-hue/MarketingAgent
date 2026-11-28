import { type FontFile, variationSettings } from "./fonts.js";
import type { PlacedWord, TextLayout } from "./text-layout.js";
import { px, round } from "./types.js";
import { escapeHtml } from "./util.js";

/**
 * Space around a masked unit, in em, so descenders, ascenders and glyph overhang are never
 * cut by the clipping box. The unit sits inside the wrapper at the same place as without it.
 */
export const MASK_PAD = { top: 0.14, bottom: 0.32, side: 0.08 } as const;

export interface TextMarkupOptions {
  /** Element id prefix, used only to keep ids unique. */
  baseColor: string;
  emphasisColor: string;
  wantWords: boolean;
  wantChars: boolean;
  maskUnit?: "lines" | "words" | "chars" | undefined;
  /** Font of the counter, to switch on tabular figures when the font has them. */
  tabularNumbers: boolean;
}

function wrap(
  mask: boolean,
  pad: { x: number; y: number; w: number; h: number },
  em: number,
  inner: (offsetX: number, offsetY: number) => string,
  extraStyle = "",
): string {
  if (!mask) return inner(0, 0);
  const padTop = MASK_PAD.top * em;
  const padSide = MASK_PAD.side * em;
  const padBottom = MASK_PAD.bottom * em;
  return (
    `<span class="mk" style="left:${px(pad.x - padSide)};top:${px(pad.y - padTop)};width:${px(pad.w + 2 * padSide)};height:${px(pad.h + padTop + padBottom)}${extraStyle}">` +
    inner(padSide, padTop) +
    "</span>"
  );
}

function wordHtml(
  word: PlacedWord,
  layout: TextLayout,
  o: TextMarkupOptions,
  mask: boolean,
  maskChars: boolean,
): string {
  const em = layout.sizePx;
  const colorStyle = word.emphasis ? `color:${o.emphasisColor};` : "";

  let body: string;
  if (word.counter) {
    const c = word.counter;
    const proportional = o.tabularNumbers
      ? ""
      : `font-variant-numeric:normal;font-feature-settings:'liga' 0,'clig' 0,'calt' 0;`;
    body = `${escapeHtml(c.prefix)}<span data-n class="nn" style="width:${px(c.numberWidth)};${proportional}">${escapeHtml(c.number)}</span>${escapeHtml(c.suffix)}`;
  } else if (o.wantChars || word.mixed) {
    // Characters are placed one by one when they animate, or when only some of them have a color.
    body = word.chars
      .map((ch, i) => {
        if (ch.ch === " ") return "";
        const next = word.chars[i + 1]?.x ?? word.width;
        const charWidth = Math.max(0, next - ch.x);
        const hue = word.mixed?.[i] ? `color:${o.emphasisColor};` : "";
        const animate = o.wantChars ? " data-c" : "";
        return wrap(
          maskChars && o.wantChars,
          { x: ch.x, y: 0, w: charWidth, h: layout.lineHeight },
          em,
          (ox, oy) =>
            `<span class="ch"${animate} data-layout-allow-overlap style="left:${px(ox + (maskChars && o.wantChars ? 0 : ch.x))};top:${px(oy)};width:${px(charWidth)};height:${px(layout.lineHeight)};${indent(layout)}${hue}">${escapeHtml(ch.ch)}</span>`,
        );
      })
      .join("");
  } else {
    body = escapeHtml(word.text);
  }

  const wordBox = { x: word.x, y: 0, w: word.width, h: layout.lineHeight };
  return wrap(
    mask,
    wordBox,
    em,
    (ox, oy) =>
      `<span class="wd" data-w data-layout-allow-overlap style="left:${px(mask ? ox : word.x)};top:${px(oy)};width:${px(word.width + layout.trackingPx)};height:${px(layout.lineHeight)};${indent(layout)}${colorStyle}">${body}</span>`,
  );
}

/** The inner markup of a text block: absolutely positioned lines, words and characters. */
/**
 * Chrome puts half of the letter spacing before each glyph and half after. Layout puts all of it
 * after, so text is pulled back by half to land its first glyph exactly where it was measured.
 */
function indent(layout: TextLayout): string {
  return layout.trackingPx === 0 ? "" : `text-indent:${px(-layout.trackingPx / 2)};`;
}

export function renderLines(layout: TextLayout, o: TextMarkupOptions): string {
  const maskLines = o.maskUnit === "lines";
  const maskWords = o.maskUnit === "words";
  const maskChars = o.maskUnit === "chars";
  const em = layout.sizePx;

  return layout.lines
    .map((line) => {
      const words = line.words.map((w) => wordHtml(w, layout, o, maskWords, maskChars)).join("");
      const lineBox = { x: line.x, y: line.top, w: line.width, h: layout.lineHeight };
      return wrap(
        maskLines,
        lineBox,
        em,
        (ox, oy) =>
          `<span class="ln" data-l style="left:${px(maskLines ? ox : line.x)};top:${px(maskLines ? oy : line.top)};width:${px(line.width)};height:${px(layout.lineHeight)}">${words}</span>`,
      );
    })
    .join("");
}

export function fontCss(
  font: FontFile,
  sizePx: number,
  trackingEm: number,
  lineHeightPx: number,
): string {
  const variation = variationSettings(font);
  return (
    `font-family:'${font.family}',sans-serif;font-weight:${font.weight};font-size:${round(sizePx, 2)}px;` +
    `line-height:${round(lineHeightPx, 2)}px;letter-spacing:${round(trackingEm, 4)}em` +
    (variation ? `;font-variation-settings:${variation}` : "") +
    // The width axis is also asked for the CSS way, so the browser matches the face at that width.
    (font.variable?.wdth ? `;font-stretch:${font.axes?.wdth ?? font.variable.wdth[2]}%` : "")
  );
}

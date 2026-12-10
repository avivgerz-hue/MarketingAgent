import type { Layer } from "@marketingagent/schema";
import { layoutText } from "../text-layout.js";
import { fontCss, MASK_PAD, renderLines } from "../text-markup.js";
import { roleType } from "../type-engine.js";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";
import { isReadable } from "./text.js";

type ListLayer = Extract<Layer, { component: "list" }>;

/** A stack of text items with markers. Each item can move as a unit, or by its lines, words and letters. */
export function buildList(layer: ListLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const role = props.role ?? "subhead";
  const spec = style.type[role];
  const rt = roleType(style, role, canvas, { scale: props.scale });
  const { font, sizePx } = rt;
  const lineHeight = sizePx * spec.leading;
  const marker = props.marker ?? "dot";
  const gutter = marker === "none" ? 0 : sizePx * (marker === "number" ? 1.5 : 0.9);
  const color = resolveColor(props.color, style, "ink");
  const emphasisColor = resolveColor(props.emphasis, style, "accent");
  const rect = layout.rect;
  const diagnostics = [];

  const input = (text: string, size: number, fit: "none" | "shrink") => ({
    text,
    font,
    sizePx: size,
    trackingEm: rt.trackingEm,
    leading: spec.leading,
    upper: spec.case === "upper",
    maxWidth: rect.w - gutter,
    maxHeight: fit === "shrink" ? rect.h : undefined,
    maxLines: props.maxLines,
    balance: false,
    fit,
    align: "left" as const,
  });
  // A stack swaps its items in one place, so they share one size: the one the widest fits at.
  const common = props.stack
    ? Math.min(1, ...props.items.map((text) => layoutText(input(text, sizePx, "shrink")).scale))
    : 1;
  // A list fits its box the way a title does: when the items are taller than the box, every item
  // shrinks by the same factor, down to 70 percent (R1). Past that the overflow is reported.
  const inkHeight = (items: ReturnType<typeof layoutText>[], size: number) =>
    items.reduce((n, l) => n + l.lastBaseline - l.capTop, 0) +
    (props.gap ?? 0.45) * size * spec.leading * (items.length - 1);
  let fitScale = common;
  let laid = props.items.map((text) => layoutText(input(text, sizePx * fitScale, "none")));
  if (!props.stack) {
    for (let pass = 0; pass < 4; pass += 1) {
      const tall = inkHeight(laid, sizePx * fitScale);
      if (tall <= rect.h + 0.5 || fitScale <= 0.7) break;
      fitScale = Math.max(0.7, fitScale * Math.max(0.85, (rect.h / tall) * 0.98));
      laid = props.items.map((text) => layoutText(input(text, sizePx * fitScale, "none")));
    }
  }
  for (const [i, item] of laid.entries()) {
    for (const problem of item.problems) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "text-overflow",
          `Item ${i + 1}: ${problem} (${canvas.aspect})`,
          "Shorten the item, use fewer grid columns for the marker, or give the list more width.",
        ),
      );
    }
  }

  const gap = (props.gap ?? 0.45) * lineHeight * fitScale;
  // Each item is as tall as its cap-top to baseline span, so items are spaced by their ink.
  const inkOf = (l: (typeof laid)[number]) => l.lastBaseline - l.capTop;
  const itemTops: number[] = [];
  let cursor = 0;
  for (const item of laid) {
    itemTops.push(props.stack ? 0 : cursor);
    cursor += inkOf(item) + gap;
  }
  const totalInk = props.stack ? Math.max(...laid.map(inkOf)) : cursor - gap;
  const startY =
    layout.valign === "start"
      ? rect.y
      : layout.valign === "center"
        ? rect.y + (rect.h - totalInk) / 2
        : rect.y + rect.h - totalInk;
  if (totalInk > rect.h + 0.5) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "text-overflow",
        `The list is ${Math.round(totalInk)} px tall but its box is ${Math.round(rect.h)} px (${canvas.aspect}).`,
        "Give it more rows, fewer items, or a smaller role.",
      ),
    );
  }
  const widest = Math.max(...laid.map((l) => l.width)) + gutter;
  const blockW = Math.min(rect.w, widest);
  const blockX =
    layout.align === "start"
      ? rect.x
      : layout.align === "center"
        ? rect.x + (rect.w - blockW) / 2
        : rect.x + rect.w - blockW;

  const id = elementId(ctx);
  const maskItems = ctx.needs.maskUnit === "items";
  const padTop = MASK_PAD.top * sizePx;
  const padSide = MASK_PAD.side * sizePx;
  const padBottom = MASK_PAD.bottom * sizePx;
  const items = laid
    .map((item, i) => {
      // Top of this item relative to the list element, so its cap top lands where the stack says.
      const y = startY + (itemTops[i] ?? 0) - item.capTop - rect.y;
      const lines = renderLines(item, {
        baseColor: color,
        emphasisColor,
        wantWords: ctx.needs.words || ctx.needs.chars,
        wantChars: ctx.needs.chars,
        maskUnit:
          ctx.needs.maskUnit && ctx.needs.maskUnit !== "items" ? ctx.needs.maskUnit : undefined,
        tabularNumbers: false,
      });
      const firstBaseline = item.lastBaseline - (item.lines.length - 1) * item.lineHeight;
      const mark = markerHtml(
        marker,
        i,
        sizePx * fitScale,
        (firstBaseline + item.capTop) / 2,
        color,
      );
      const element = (left: number, top: number) =>
        `<div class="it" data-i style="left:${px(left)};top:${px(top)};width:${px(blockW)};height:${px(item.height)}">` +
        `${mark}<div class="tb" style="left:${px(gutter)};top:0;width:${px(item.width)};height:${px(item.height)}">${lines}</div></div>`;
      if (!maskItems) return element(0, y);
      return (
        `<span class="mk" style="left:${px(-padSide)};top:${px(y - padTop)};width:${px(blockW + 2 * padSide)};height:${px(item.height + padTop + padBottom)}">` +
        `${element(padSide, padTop)}</span>`
      );
    })
    .join("");

  const html = `<div id="${id}" class="tb" style="left:${px(blockX)};top:${px(rect.y)};width:${px(blockW)};height:${px(rect.h)};color:${color};${fontCss(font, sizePx, rt.trackingEm, lineHeight)}">${items}</div>`;
  const ink: Rect = { x: blockX, y: startY, w: blockW, h: Math.max(0, totalInk) };
  const words = props.items.join(" ").replace(/\*\*/g, "").split(/\s+/).filter(isReadable).length;
  return {
    html,
    box: rect,
    ink,
    size: { width: blockW, height: rect.h },
    units: {
      items: `#${id} [data-i]`,
      lines: `#${id} [data-l]`,
      words: `#${id} [data-w]`,
      chars: `#${id} [data-c]`,
    },
    counts: {
      items: laid.length,
      lines: laid.reduce((n, l) => n + l.lines.length, 0),
      words: laid.reduce((n, l) => n + l.lines.reduce((m, ln) => m + ln.words.length, 0), 0),
      chars: laid.reduce(
        (n, l) =>
          n + l.lines.reduce((m, ln) => m + ln.words.reduce((k, w) => k + w.chars.length, 0), 0),
        0,
      ),
    },
    fonts: [font],
    readWords: words,
    diagnostics,
  };
}

/** A list marker whose vertical centre sits on the middle of the first line's capital letters. */
function markerHtml(
  marker: "none" | "dot" | "dash" | "number",
  index: number,
  size: number,
  middle: number,
  color: string,
): string {
  if (marker === "none") return "";
  if (marker === "dot") {
    const d = size * 0.26;
    return `<span class="mkr" style="left:0;top:${px(middle - d / 2)};width:${px(d)};height:${px(d)};border-radius:50%;background:${color}"></span>`;
  }
  if (marker === "dash") {
    const w = size * 0.5;
    const h = Math.max(2, size * 0.07);
    return `<span class="mkr" style="left:0;top:${px(middle - h / 2)};width:${px(w)};height:${px(h)};background:${color}"></span>`;
  }
  const small = size * 0.5;
  const label = String(index + 1).padStart(2, "0");
  return `<span class="mkr" style="left:0;top:${px(middle - small / 2)};font-size:${round(small)}px;line-height:${px(small)};color:${color}">${label}</span>`;
}

import type { Layer } from "@marketingagent/schema";
import { variationSettings } from "../fonts.js";
import { MeasuredFont } from "../measure.js";
import { type FlatPath, flattenPath, PathError, pointAt } from "../path.js";
import { layoutText } from "../text-layout.js";
import { roleType } from "../type-engine.js";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";

type TextLayer = Extract<Layer, { component: "text" | "title" }>;

/**
 * Text set along a curve, one character at a time. Each character is rotated to the direction of
 * the path where it stands, sitting on the path with its baseline. Words and characters are real
 * units, so every text animation (rise, punch, type, blur, reveal) works on it as on any text.
 */
export function buildPathText(layer: TextLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const role = props.role ?? (layer.component === "title" ? "display" : "body");
  const rt = roleType(style, role, canvas, {
    slot: props.font,
    weight: props.weight,
    scale: props.scale,
    tracking: props.tracking,
    leading: props.leading,
  });
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const font = MeasuredFont.of(rt.font);

  let path: FlatPath;
  try {
    path = flattenPath(props.path ?? "", rect.w, rect.h);
  } catch (error) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "bad-path",
        error instanceof PathError ? error.message : String(error),
        'Write the path in a 0 to 100 box with capital M, L, Q and C, for example "M 0 80 Q 50 0 100 80".',
      ),
    );
    path = flattenPath("M 0 0 L 100 0", rect.w, rect.h);
  }

  // One line, as long as it needs: positions along the line become distances along the path.
  const flat = layoutText({
    text: props.text.replace(/\s*\n\s*/g, " "),
    font: rt.font,
    sizePx: rt.sizePx,
    trackingEm: rt.trackingEm,
    leading: rt.leading,
    upper: (props.case ?? style.type[role].case) === "upper",
    maxWidth: 1e9,
    balance: false,
    fit: "none",
    align: "left",
    tabularNumbers: false,
  });
  let scale = 1;
  const lineWidth = flat.width;
  if (lineWidth > path.length && (props.fit === "shrink" || props.fit === "fill")) {
    scale = path.length / lineWidth;
  } else if (lineWidth > path.length + 0.5) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "text-overflow",
        `The text is ${Math.round(lineWidth)} px long but its path is ${Math.round(path.length)} px (${canvas.aspect}).`,
        'Use a longer path, a shorter text, a smaller "scale", or set "fit": "shrink".',
      ),
    );
  }
  const fitted =
    scale === 1
      ? flat
      : layoutText({
          text: props.text.replace(/\s*\n\s*/g, " "),
          font: rt.font,
          sizePx: rt.sizePx * scale,
          trackingEm: rt.trackingEm,
          leading: rt.leading,
          upper: (props.case ?? style.type[role].case) === "upper",
          maxWidth: 1e9,
          balance: false,
          fit: "none",
          align: "left",
          tabularNumbers: false,
        });
  const size = fitted.sizePx;
  const line = fitted.lines[0];
  const align = props.align ?? "left";
  const start =
    align === "left"
      ? 0
      : align === "center"
        ? (path.length - fitted.width) / 2
        : path.length - fitted.width;
  const ascent = font.metrics.ascent * size;
  const lineHeight = fitted.lineHeight;
  const baseline = (lineHeight - (font.metrics.ascent + font.metrics.descent) * size) / 2 + ascent;

  const baseColor = resolveColor(props.color, style, "ink");
  const emphasisColor = resolveColor(props.emphasis, style, "accent");
  const words = (line?.words ?? []).map((word) => {
    const chars = word.chars.map((ch, c) => {
      const next = word.chars[c + 1]?.x ?? word.width;
      const advance = Math.max(0, next - ch.x);
      const along = start + word.x + ch.x + advance / 2;
      const p = pointAt(path, along);
      const hue = word.emphasis || word.mixed?.[c] ? emphasisColor : undefined;
      return { ch: ch.ch, advance, p, hue };
    });
    return { word, chars };
  });

  const wordHtml = words
    .map(({ chars }) => {
      const boxes = chars.map((c) => ({
        x: c.p.x - c.advance / 2,
        y: c.p.y - baseline,
        w: c.advance,
      }));
      const x0 = Math.min(...boxes.map((b) => b.x));
      const y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.w));
      const y1 = Math.max(...boxes.map((b) => b.y + lineHeight));
      const inner = chars
        .map((c, i) => {
          const b = boxes[i] as { x: number; y: number; w: number };
          if (c.ch === " ") return "";
          return `<span class="ch" data-c data-layout-allow-overlap style="left:${px(b.x - x0)};top:${px(b.y - y0)};width:${px(b.w)};height:${px(lineHeight)};transform-origin:${px(b.w / 2)} ${px(baseline)};rotate:${round(c.p.angle, 2)}deg;${c.hue ? `color:${c.hue};` : ""}">${escapeHtml(c.ch)}</span>`;
        })
        .join("");
      return `<span class="wd" data-w data-layout-allow-overlap style="left:${px(x0)};top:${px(y0)};width:${px(x1 - x0)};height:${px(y1 - y0)}">${inner}</span>`;
    })
    .join("");

  const variation = variationSettings(rt.font);
  const html =
    `<div id="${id}" class="tb" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)};color:${baseColor};` +
    `font-family:'${rt.font.family}',sans-serif;font-weight:${rt.font.weight};font-size:${round(size, 2)}px;line-height:${round(lineHeight, 2)}px;letter-spacing:${round(rt.trackingEm, 4)}em` +
    `${variation ? `;font-variation-settings:${variation}` : ""}${rt.font.variable?.wdth ? `;font-stretch:${rt.font.axes?.wdth ?? rt.font.variable.wdth[2]}%` : ""}">` +
    `<span class="ln" data-l style="left:0;top:0;width:${px(rect.w)};height:${px(rect.h)}">${wordHtml}</span></div>`;

  const xs = path.points.map((p) => p.x);
  const ys = path.points.map((p) => p.y);
  const ink: Rect = {
    x: rect.x + Math.min(...xs) - size * 0.1,
    y: rect.y + Math.min(...ys) - ascent,
    w: Math.max(...xs) - Math.min(...xs) + size * 0.2,
    h: Math.max(...ys) - Math.min(...ys) + ascent + size * 0.25,
  };
  const wordCount = words.length;
  return {
    html,
    box: rect,
    ink,
    size: { width: rect.w, height: rect.h },
    units: { lines: `#${id} [data-l]`, words: `#${id} [data-w]`, chars: `#${id} [data-c]` },
    counts: {
      lines: 1,
      words: wordCount,
      chars: words.reduce((n, w) => n + w.chars.filter((c) => c.ch !== " ").length, 0),
    },
    fonts: [rt.font],
    readWords: wordCount,
    diagnostics,
  };
}

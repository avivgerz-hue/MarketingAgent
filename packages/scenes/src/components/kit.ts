import { formatColor, mixColors, parseColor } from "@marketingagent/motion";
import { findFont } from "../fonts.js";
import { MeasuredFont } from "../measure.js";
import { layoutText, type TextLayout } from "../text-layout.js";
import { fontCss, renderLines } from "../text-markup.js";
import { roleType } from "../type-engine.js";
import { px, round } from "../types.js";
import type { BuildContext } from "../util.js";

/** Shared pieces for the composite components: static text, color mixing, rounded rectangles. */

export function mix(a: string, b: string, t: number): string {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return a;
  return formatColor(mixColors(ca, cb, t));
}

export interface StaticText {
  html: string;
  width: number;
  height: number;
  layout: TextLayout;
}

/**
 * A block of text laid out with the real glyph widths and written as absolutely positioned
 * lines, at a position and with a color. For labels inside composite components.
 */
export function staticText(
  ctx: BuildContext,
  text: string,
  options: {
    role?: "display" | "headline" | "subhead" | "body" | "label" | "caption";
    slot?: "display" | "text" | "accent";
    x: number;
    y: number;
    maxWidth: number;
    align?: "left" | "center" | "right";
    color: string;
    scale?: number;
    maxLines?: number;
    balance?: boolean;
    weight?: number;
    id?: string;
    dataAttr?: string;
  },
): StaticText {
  const role = options.role ?? "body";
  const rt = roleType(ctx.style, role, ctx.canvas, {
    slot: options.slot,
    scale: options.scale,
    weight: options.weight,
  });
  const layout = layoutText({
    text,
    font: rt.font,
    sizePx: rt.sizePx,
    trackingEm: rt.trackingEm,
    leading: rt.leading,
    upper: ctx.style.type[role].case === "upper",
    maxWidth: options.maxWidth,
    maxLines: options.maxLines,
    balance: options.balance ?? false,
    fit: "shrink",
    align: options.align ?? "left",
  });
  ctx.usedFonts?.push(rt.font);
  const m = MeasuredFont.of(rt.font);
  const left =
    options.align === "center"
      ? options.x + (options.maxWidth - layout.width) / 2
      : options.align === "right"
        ? options.x + options.maxWidth - layout.width
        : options.x;
  const top = options.y;
  const inner = renderLines(layout, {
    baseColor: options.color,
    emphasisColor: options.color,
    wantWords: false,
    wantChars: false,
    tabularNumbers: false,
  });
  void m;
  const html = `<div class="tb"${options.dataAttr ? ` ${options.dataAttr}` : ""}${options.id ? ` id="${options.id}"` : ""} style="left:${px(left)};top:${px(top)};width:${px(layout.width)};height:${px(layout.height)};color:${options.color};${fontCss(rt.font, layout.sizePx, rt.trackingEm, layout.lineHeight)}">${inner}</div>`;
  return { html, width: layout.width, height: layout.height, layout };
}

export function roundedRect(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  style: string,
  attrs = "",
): string {
  return `<div ${attrs} style="position:absolute;left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};border-radius:${round(radius)}px;${style}"></div>`;
}

export { findFont };

import type { StylePack } from "@marketingagent/schema";
import { ICONS } from "../icons-data.js";
import { escapeHtml } from "../util.js";

/** An inline Lucide icon, or an empty string for an unknown name. */
export function iconSvg(
  name: string | undefined,
  size: number,
  color: string,
  at?: { left: number; top: number },
): string {
  const nodes = name ? ICONS[name] : undefined;
  if (!nodes) return "";
  const children = nodes
    .map(([tag, attributes]) => {
      const attrs = Object.entries(attributes)
        .map(([key, value]) => `${key}="${escapeHtml(value)}"`)
        .join(" ");
      return `<${tag} ${attrs}/>`;
    })
    .join("");
  const where = at ? `left:${round(at.left)}px;top:${round(at.top)}px;` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(size)}" height="${round(size)}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;${where}overflow:visible">${children}</svg>`;
}

/** The surface of a node or card in the pack's own shape language: radius, outline and depth. */
export function cardCss(
  style: StylePack,
  w: number,
  h: number,
  tone: "surface" | "accent" | "accent2" | "ink" = "surface",
  unit = 1,
): string {
  const c = style.colors;
  const fill = tone === "surface" ? c.surface : c[tone];
  const radius = Math.min(w, h) * style.shape.radius * 0.5;
  const stroke = style.shape.stroke * unit;
  const outlined = style.shape.depth === "hard" || stroke >= 4;
  const border = outlined
    ? `${round(Math.max(2, stroke))}px solid ${style.shape.depth === "hard" ? c.ink : c.line}`
    : `${round(unit * 1.5)}px solid ${c.line}`;
  const shadow =
    style.shape.depth === "hard"
      ? `box-shadow:${round(10 * unit)}px ${round(10 * unit)}px 0 ${c.ink};`
      : style.shape.depth === "soft"
        ? `box-shadow:0 ${round(14 * unit)}px ${round(30 * unit)}px rgba(0,0,0,${style.mode === "dark" ? 0.45 : 0.14});`
        : style.shape.depth === "glow"
          ? `box-shadow:0 0 ${round(26 * unit)}px ${c.accent}88;`
          : "";
  return `border-radius:${round(radius)}px;background:${fill};border:${border};${shadow}box-sizing:border-box;`;
}

/** The text color that reads on a card of a tone. */
export function onTone(style: StylePack, tone: "surface" | "accent" | "accent2" | "ink"): string {
  return tone === "surface" ? style.colors.ink : style.colors.ground;
}

import type { Layer } from "@marketingagent/schema";
import { type Built, px, round } from "../types.js";
import type { BuildContext } from "../util.js";
import { elementId, escapeHtml } from "../util.js";

type ImageLayer = Extract<Layer, { component: "image" }>;

/** An image filling its grid box. It is a CSS background, so the renderer treats it as plain styling. */
export function buildImage(layer: ImageLayer, ctx: BuildContext): Built {
  const props = layer.props;
  const rect = ctx.layout.rect;
  const id = elementId(ctx);
  const radius = ((props.radius ?? 0) * Math.min(rect.w, rect.h)) / 2;
  const src = ctx.asset(props.src);
  const html =
    `<div id="${id}" class="im" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)};` +
    `border-radius:${round(radius)}px;background-image:url('${escapeHtml(src)}');background-size:${props.fit ?? "cover"};` +
    `background-position:${escapeHtml(props.position ?? "center")}"></div>`;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics: [],
  };
}

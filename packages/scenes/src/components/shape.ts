import type { Layer } from "@marketingagent/schema";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";

type ShapeLayer = Extract<Layer, { component: "shape" }>;

/** Rectangles, ellipses, lines and paths. They fill their grid box and carry pathLength 1 so they can be drawn on. */
export function buildShape(layer: ShapeLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const strokeWidth = (props.strokeWidth ?? (props.kind === "line" ? 6 : 0)) * canvas.unit;
  const fill = props.fill ? resolveColor(props.fill, style, "ink") : "none";
  const stroke = props.stroke
    ? resolveColor(props.stroke, style, "ink")
    : props.kind === "line"
      ? resolveColor(undefined, style, "ink")
      : "none";
  if (fill === "none" && stroke === "none") {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "invisible-shape",
        "The shape has neither a fill nor a stroke, so nothing shows.",
        'Set "fill" or "stroke".',
      ),
    );
  }
  const half = strokeWidth / 2;
  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${round(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" data-p`;
  const w = rect.w;
  const h = rect.h;
  let body: string;
  let ink: Rect = rect;
  switch (props.kind) {
    case "rect": {
      const r = ((props.radius ?? 0) * Math.min(w, h)) / 2;
      body = `<rect x="${round(half)}" y="${round(half)}" width="${round(w - strokeWidth)}" height="${round(h - strokeWidth)}" rx="${round(r)}" ${common}/>`;
      break;
    }
    case "ellipse":
      body = `<ellipse cx="${round(w / 2)}" cy="${round(h / 2)}" rx="${round(w / 2 - half)}" ry="${round(h / 2 - half)}" ${common}/>`;
      break;
    case "line": {
      const horizontal = w >= h;
      if (horizontal) {
        const y = layout.valign === "start" ? half : layout.valign === "center" ? h / 2 : h - half;
        body = `<line x1="${round(half)}" y1="${round(y)}" x2="${round(w - half)}" y2="${round(y)}" ${common}/>`;
        ink = { x: rect.x, y: rect.y + y - half, w, h: strokeWidth };
      } else {
        const x = layout.align === "start" ? half : layout.align === "center" ? w / 2 : w - half;
        body = `<line x1="${round(x)}" y1="${round(half)}" x2="${round(x)}" y2="${round(h - half)}" ${common}/>`;
        ink = { x: rect.x + x - half, y: rect.y, w: strokeWidth, h };
      }
      break;
    }
    default: {
      // Path data is authored in a 0 to 100 box and fitted into the layer, keeping its shape.
      const scale = Math.min(w, h) / 100;
      const ox = (w - 100 * scale) / 2;
      const oy = (h - 100 * scale) / 2;
      body = `<g transform="translate(${round(ox)} ${round(oy)}) scale(${round(scale, 4)})"><path d="${(props.d ?? "").replace(/"/g, "")}" ${common} vector-effect="non-scaling-stroke"/></g>`;
      ink = { x: rect.x + ox, y: rect.y + oy, w: 100 * scale, h: 100 * scale };
    }
  }
  const html =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(w)};height:${px(h)}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(w)}" height="${round(h)}" viewBox="0 0 ${round(w)} ${round(h)}" overflow="visible">${body}</svg></div>`;
  return {
    html,
    box: rect,
    ink,
    size: { width: w, height: h },
    units: { paths: `#${id} [data-p]` },
    fonts: [],
    readWords: 0,
    diagnostics,
  };
}

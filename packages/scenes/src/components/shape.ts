import { blobPath } from "@marketingagent/motion";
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
  const strokeWidth =
    (props.strokeWidth ??
      (props.kind === "line"
        ? 6
        : props.stroke && props.kind !== "path"
          ? style.shape.stroke
          : 0)) * canvas.unit;
  const fill = props.fill ? resolveColor(props.fill, style, "ink") : "none";
  // A pack with hard, offset shadows draws filled shapes with an outline in its ink, the way a
  // sticker or a cartoon cel is drawn. Without a stroke width in the pack there is none.
  const outlined =
    !props.stroke &&
    fill !== "none" &&
    (props.kind === "rect" || props.kind === "ellipse") &&
    (props.depth ?? style.shape.depth) === "hard" &&
    style.shape.stroke > 0;
  const stroke = props.stroke
    ? resolveColor(props.stroke, style, "ink")
    : outlined
      ? style.colors.ink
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
      const r = ((props.radius ?? style.shape.radius) * Math.min(w, h)) / 2;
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
      const blob =
        props.kind === "blob"
          ? {
              seed: props.seed ?? 1,
              points: props.points ?? 8,
              irregularity: props.irregularity ?? 0.22,
            }
          : undefined;
      const d = blob ? blobPath(blob) : (props.d ?? "").replace(/"/g, "");
      const marker = blob ? ` data-blob="${blob.seed}|${blob.points}|${blob.irregularity}"` : "";
      body = `<g transform="translate(${round(ox)} ${round(oy)}) scale(${round(scale, 4)})"><path d="${d}"${marker} ${common} vector-effect="non-scaling-stroke"/></g>`;
      ink = { x: rect.x + ox, y: rect.y + oy, w: 100 * scale, h: 100 * scale };
    }
  }
  // Raised look of filled shapes comes from the pack unless the layer says otherwise.
  const depth = props.depth ?? style.shape.depth;
  const u = canvas.unit;
  const lift =
    fill === "none" || props.kind === "line"
      ? ""
      : depth === "hard"
        ? `filter:drop-shadow(${round(Math.min(18, Math.max(8, Math.min(w, h) * 0.03)) * u)}px ${round(Math.min(18, Math.max(8, Math.min(w, h) * 0.03)) * u)}px 0 ${style.colors.ink});`
        : depth === "soft"
          ? `filter:drop-shadow(0 ${round(16 * u)}px ${round(30 * u)}px rgba(0,0,0,${style.mode === "dark" ? 0.5 : 0.2}));`
          : depth === "glow"
            ? `filter:drop-shadow(0 0 ${round(28 * u)}px ${resolveColor("accent", style, "ink")}aa);`
            : "";
  const opacity =
    props.opacity !== undefined && props.opacity < 1 ? `opacity:${props.opacity};` : "";
  const html =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(w)};height:${px(h)};${lift}${opacity}">` +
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
    meta: {
      kind: props.kind,
      fill,
      stroke,
      radius:
        props.kind === "rect" ? ((props.radius ?? style.shape.radius) * Math.min(w, h)) / 2 : 0,
    },
  };
}

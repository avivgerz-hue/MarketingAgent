import {
  type Aspect,
  type Box,
  FRAME_FRACTION,
  type FrameName,
  GRID_COLUMNS,
  GRID_ROWS,
  type Layout,
  SOCIAL_SAFE,
  type StylePack,
} from "@marketingagent/schema";
import type { Canvas, Rect } from "./types.js";

/** Breathing room inside the social frame, as a share of the width. */
const SOCIAL_PAD = 0.012;

/** Pixel sizes of the short side for each render mode. */
export const SHORT_SIDE = { draft: 540, master: 1080, "master-4k": 2160 } as const;

export function canvasFor(aspect: Aspect, shortSide: number): Canvas {
  // an even number of pixels: H.264 cannot encode an odd width or height
  const long = Math.round((shortSide * 16) / 9 / 2) * 2;
  const [width, height] =
    aspect === "16:9"
      ? [long, shortSide]
      : aspect === "9:16"
        ? [shortSide, long]
        : [shortSide, shortSide];
  return { width, height, aspect, unit: shortSide / 1080 };
}

/** The safe frame, inset by the pack's margin. Everything laid out on the grid lives inside it. */
export function frameRect(canvas: Canvas, frame: FrameName, style: StylePack): Rect {
  const rect = frameRectInFrame(canvas, frame, style);
  const window = letterboxWindow(canvas);
  if (!window || frame === "full") return rect;
  // Inside a letterbox, the safe frame is the part of the window that is left after the margin.
  const margin = style.grid[canvas.aspect].margin * Math.min(canvas.width, canvas.height);
  const top = Math.max(rect.y, window.y + margin);
  const bottom = Math.min(rect.y + rect.h, window.y + window.h - margin);
  return { ...rect, y: top, h: Math.max(1, bottom - top) };
}

/** The visible band of a letterboxed frame, or undefined when the film has no letterbox. */
export function letterboxWindow(canvas: Canvas): Rect | undefined {
  if (!canvas.letterbox || canvas.width / canvas.height >= canvas.letterbox) return undefined;
  const h = Math.round(canvas.width / canvas.letterbox / 2) * 2;
  return { x: 0, y: (canvas.height - h) / 2, w: canvas.width, h };
}

function frameRectInFrame(canvas: Canvas, frame: FrameName, style: StylePack): Rect {
  if (frame === "social") {
    if (canvas.aspect !== "9:16") return frameRectInFrame(canvas, "title", style);
    // A hair inside the zone, so text that sits on the grid edge never touches the platform's.
    const pad = SOCIAL_PAD * canvas.width;
    return {
      x: SOCIAL_SAFE.left * canvas.width + pad,
      y: SOCIAL_SAFE.top * canvas.height + pad,
      w: (SOCIAL_SAFE.right - SOCIAL_SAFE.left) * canvas.width - 2 * pad,
      h: (SOCIAL_SAFE.bottom - SOCIAL_SAFE.top) * canvas.height - 2 * pad,
    };
  }
  const fraction = FRAME_FRACTION[frame];
  const w = canvas.width * fraction;
  const h = canvas.height * fraction;
  const inset =
    frame === "full" ? 0 : style.grid[canvas.aspect].margin * Math.min(canvas.width, canvas.height);
  return {
    x: (canvas.width - w) / 2 + inset,
    y: (canvas.height - h) / 2 + inset,
    w: w - 2 * inset,
    h: h - 2 * inset,
  };
}

export const FULL_BOX: Box = { col: 1, span: GRID_COLUMNS, row: 1, rows: GRID_ROWS };

/** The pixel rectangle of a block of grid cells. */
export function gridRect(frame: Rect, box: Box, gutter: number): Rect {
  const colW = (frame.w - (GRID_COLUMNS - 1) * gutter) / GRID_COLUMNS;
  const rowH = (frame.h - (GRID_ROWS - 1) * gutter) / GRID_ROWS;
  const span = Math.min(box.span, GRID_COLUMNS - box.col + 1);
  const rows = Math.min(box.rows, GRID_ROWS - box.row + 1);
  return {
    x: frame.x + (box.col - 1) * (colW + gutter),
    y: frame.y + (box.row - 1) * (rowH + gutter),
    w: span * colW + (span - 1) * gutter,
    h: rows * rowH + (rows - 1) * gutter,
  };
}

export interface ResolvedLayout {
  frame: FrameName;
  box: Box;
  rect: Rect;
  align: "start" | "center" | "end";
  valign: "start" | "center" | "end";
  overlap: boolean;
}

/** Applies defaults and the override for this aspect, then solves the grid to pixels. */
export function resolveLayout(
  layout: Layout | undefined,
  canvas: Canvas,
  style: StylePack,
): ResolvedLayout {
  const override = layout?.at?.[canvas.aspect];
  const frame = override?.frame ?? layout?.frame ?? "title";
  const base = { ...FULL_BOX, ...layout?.box };
  const box: Box = {
    col: override?.box?.col ?? base.col,
    span: override?.box?.span ?? base.span,
    row: override?.box?.row ?? base.row,
    rows: override?.box?.rows ?? base.rows,
  };
  const rect = gridRect(
    frameRect(canvas, frame, style),
    box,
    style.grid[canvas.aspect].gutter * canvas.unit,
  );
  return {
    frame,
    box,
    rect,
    align: override?.align ?? layout?.align ?? "start",
    valign: override?.valign ?? layout?.valign ?? "start",
    overlap: layout?.overlap ?? false,
  };
}

/** Places a block of the given size inside a rectangle by anchor. */
export function anchorIn(
  rect: Rect,
  width: number,
  height: number,
  align: "start" | "center" | "end",
  valign: "start" | "center" | "end",
): Rect {
  const x =
    align === "start"
      ? rect.x
      : align === "center"
        ? rect.x + (rect.w - width) / 2
        : rect.x + rect.w - width;
  const y =
    valign === "start"
      ? rect.y
      : valign === "center"
        ? rect.y + (rect.h - height) / 2
        : rect.y + rect.h - height;
  return { x, y, w: width, h: height };
}

export function intersection(a: Rect, b: Rect): Rect | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

export function contains(outer: Rect, inner: Rect, tolerance = 0.5): boolean {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.w <= outer.x + outer.w + tolerance &&
    inner.y + inner.h <= outer.y + outer.h + tolerance
  );
}

export function union(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}

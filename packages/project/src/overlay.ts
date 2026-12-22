/**
 * Captions and name plates for edited footage, as filled shapes in which every letter is an outline
 * taken from the style pack's own font. Nothing is looked up on the machine, so the type is the
 * pack's type everywhere and the same input gives the same pixels.
 */

import { contrastRatio, MeasuredFont, roleType } from "@marketingagent/scenes";
import type { StylePack } from "@marketingagent/schema";
import type { Cue } from "./cutlist.js";
import { contours, fillPath, type Pixels, transparent } from "./raster.js";

export interface OverlayCanvas {
  width: number;
  height: number;
}

export interface NamePlate {
  title: string;
  subtitle?: string | undefined;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** SVG path data from the font (y up) as a path on the frame (y down), moved by (dx, dy). */
export function framePath(d: string, dx: number, dy: number): string {
  return d.replace(/([MLQC])([^MLQCZ]*)/g, (_, command: string, rest: string) => {
    const a = rest.trim().split(/\s+/).map(Number);
    return `${command}${a.map((v, i) => round(i % 2 === 0 ? v + dx : dy - v)).join(" ")}`;
  });
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const k = r * 0.448;
  const [l, t, rt, b] = [round(x), round(y), round(x + w), round(y + h)];
  return (
    `M${round(x + r)} ${t}L${round(x + w - r)} ${t}C${round(x + w - k)} ${t} ${rt} ${round(y + k)} ${rt} ${round(y + r)}` +
    `L${rt} ${round(y + h - r)}C${rt} ${round(y + h - k)} ${round(x + w - k)} ${b} ${round(x + w - r)} ${b}` +
    `L${round(x + r)} ${b}C${round(x + k)} ${b} ${l} ${round(y + h - k)} ${l} ${round(y + h - r)}` +
    `L${l} ${round(y + r)}C${l} ${round(y + k)} ${round(x + k)} ${t} ${round(x + r)} ${t}Z`
  );
}

function mix(a: string, b: string, t: number): string {
  const part = (h: string, i: number) => Number.parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(part(a, i) + (part(b, i) - part(a, i)) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The pack's colors, arranged to read over any footage: light text on a dark plate. */
export function overlayColors(style: StylePack): {
  plate: string;
  text: string;
  highlight: string;
} {
  const { ink, ground, accent, accent2 } = style.colors;
  const [dark, light] =
    contrastRatio(ink, "#000000") < contrastRatio(ground, "#000000")
      ? [ink, ground]
      : [ground, ink];
  const plate = contrastRatio(dark, "#ffffff") < 7 ? mix(dark, "#000000", 0.6) : dark;
  const text = contrastRatio(light, plate) < 7 ? "#ffffff" : light;
  let highlight = contrastRatio(accent, plate) >= contrastRatio(accent2, plate) ? accent : accent2;
  // Lighten a highlight that is too quiet on the plate until the spoken word stands out.
  for (let i = 0; i < 8 && contrastRatio(highlight, plate) < 4.5; i += 1)
    highlight = mix(highlight, "#ffffff", 0.2);
  return { plate, text, highlight };
}

/** One filled path, on screen from `start` until `end` (seconds). Higher layers are on top. */
export interface Shape {
  layer: number;
  start: number;
  end: number;
  color: string;
  opacity: number;
  path: string;
}

function shape(
  layer: number,
  start: number,
  end: number,
  color: string,
  path: string,
  opacity = 1,
): Shape {
  return { layer, start, end, color, opacity, path };
}

interface Face {
  font: MeasuredFont;
  size: number;
}

function face(style: StylePack, role: "caption" | "headline", size: number, weight: number): Face {
  const canvas = { aspect: "16:9" as const, unit: 1 };
  return { font: MeasuredFont.of(roleType(style, role, canvas, { weight }).font), size };
}

function drawLine(f: Face, text: string) {
  const missing = new Set(f.font.covers(text));
  const clean = missing.size ? [...text].filter((c) => !missing.has(c)).join("") : text;
  return f.font.pathData(clean, f.size);
}

/** One caption: a plate, the words, and each word lit while it is spoken. */
function captionShapes(cue: Cue, style: StylePack, canvas: OverlayCanvas): Shape[] {
  const tall = canvas.height > canvas.width;
  const colors = overlayColors(style);
  let size = Math.round(Math.min(canvas.width, canvas.height) * (tall ? 0.068 : 0.052));
  const widest = () => {
    const f = face(style, "caption", size, 700);
    return Math.max(...cue.rows.map((r) => drawLine(f, r.map((w) => w.text).join(" ")).width));
  };
  const room = canvas.width * 0.86;
  const measured = widest();
  if (measured > room) size = Math.floor((size * room) / measured);
  const f = face(style, "caption", size, 700);
  const space = drawLine(f, "a a").width - drawLine(f, "aa").width;
  const rowHeight = size * 1.3;
  const rows = cue.rows.map((row) => {
    const words = row.map((w) => ({ w, path: drawLine(f, w.text) }));
    const width = words.reduce((n, x) => n + x.path.width, 0) + space * (words.length - 1);
    return { words, width };
  });
  const block = rowHeight * rows.length;
  // On a tall frame the captions sit above the app's own buttons and text.
  const bottom = canvas.height * (tall ? 0.74 : 0.92);
  const top = bottom - block;
  const padX = size * 0.45;
  const padY = size * 0.25;
  const plateWidth = Math.max(...rows.map((r) => r.width)) + padX * 2;
  const shapes = [
    shape(
      0,
      cue.start,
      cue.end,
      colors.plate,
      roundedRect(
        (canvas.width - plateWidth) / 2,
        top - padY,
        plateWidth,
        block + padY * 2,
        size * 0.3,
      ),
      0.81,
    ),
  ];
  const all = rows.flatMap((r) => r.words);
  rows.forEach((row, n) => {
    let x = (canvas.width - row.width) / 2;
    const capHeight = row.words[0]?.path.capHeight ?? size * 0.7;
    const baseline = top + rowHeight * (n + 0.5) + capHeight * 0.5;
    for (const { w, path } of row.words) {
      const letters = framePath(path.d, x, baseline);
      x += path.width + space;
      if (!letters) continue;
      shapes.push(shape(1, cue.start, cue.end, colors.text, letters));
      const i = all.findIndex((a) => a.w === w);
      const from = Math.max(cue.start, w.start);
      const to = Math.min(cue.end, all[i + 1]?.w.start ?? cue.end);
      if (to > from) shapes.push(shape(2, from, to, colors.highlight, letters));
    }
  });
  return shapes;
}

/**
 * A name plate in the lower third, above where the captions sit, for the first seconds. A face is
 * usually in the upper half of the picture, so the plate stays out of it.
 */
function plateShapes(plate: NamePlate, style: StylePack, canvas: OverlayCanvas, end: number) {
  const colors = overlayColors(style);
  const short = Math.min(canvas.width, canvas.height);
  const title = face(style, "headline", Math.round(short * 0.05), 700);
  const sub = face(style, "caption", Math.round(short * 0.03), 500);
  const head = drawLine(title, plate.title);
  const under = plate.subtitle ? drawLine(sub, plate.subtitle) : undefined;
  const pad = short * 0.022;
  const width = Math.max(head.width, under?.width ?? 0) + pad * 3;
  const height = title.size * 1.15 + (under ? sub.size * 1.4 : 0) + pad * 1.4;
  const x = canvas.width * 0.06;
  const y = canvas.height * (canvas.height > canvas.width ? 0.57 : 0.74) - height;
  const start = 0.4;
  const until = Math.min(end, 4.4);
  if (until <= start) return [];
  const left = x + pad * 1.6;
  const shapes = [
    shape(3, start, until, colors.plate, roundedRect(x, y, width, height, pad * 0.6), 0.87),
    shape(4, start, until, colors.highlight, roundedRect(x, y, pad * 0.45, height, pad * 0.2)),
    shape(4, start, until, colors.text, framePath(head.d, left, y + pad * 0.7 + head.capHeight)),
  ];
  if (under) {
    const top = y + pad * 0.7 + title.size * 1.15;
    shapes.push(
      shape(4, start, until, colors.text, framePath(under.d, left, top + under.capHeight)),
    );
  }
  return shapes;
}

export function overlayShapes(options: {
  style: StylePack;
  canvas: OverlayCanvas;
  cues: Cue[];
  namePlate?: NamePlate | undefined;
  seconds: number;
}): Shape[] {
  const { style, canvas, cues, namePlate, seconds } = options;
  const shapes = cues.flatMap((cue) => captionShapes(cue, style, canvas));
  if (namePlate) shapes.push(...plateShapes(namePlate, style, canvas, seconds));
  return shapes.sort((a, b) => a.layer - b.layer);
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the frame the shapes ever touch, on even pixels as 4:2:0 video needs. */
export function overlayBox(shapes: Shape[], canvas: OverlayCanvas): Box {
  let [left, top, right, bottom] = [canvas.width, canvas.height, 0, 0];
  for (const s of shapes)
    for (const contour of contours(s.path))
      for (const [x, y] of contour) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
  const x = Math.max(0, Math.floor(left / 2) * 2);
  const y = Math.max(0, Math.floor(top / 2) * 2);
  return {
    x,
    y,
    width: Math.max(2, Math.min(canvas.width, Math.ceil(right / 2) * 2) - x),
    height: Math.max(2, Math.min(canvas.height, Math.ceil(bottom / 2) * 2) - y),
  };
}

/** For each frame of the film, which shapes are on screen, as a key shared by identical frames. */
export function overlayFrames(shapes: Shape[], fps: number, seconds: number): Shape[][] {
  const states = new Map<string, Shape[]>();
  return Array.from({ length: Math.ceil(seconds * fps) }, (_, n) => {
    const t = n / fps;
    const on = shapes.flatMap((s, i) => (t >= s.start && t < s.end ? [i] : []));
    const key = on.join(",");
    let state = states.get(key);
    if (!state) {
      state = on.map((i) => shapes[i] as Shape);
      states.set(key, state);
    }
    return state;
  });
}

export function paintShapes(shapes: Shape[], box: Box): Pixels {
  const canvas = transparent(box.width, box.height);
  for (const s of shapes) fillPath(canvas, s.path, s.color, s.opacity, [box.x, box.y]);
  return canvas;
}

/**
 * Captions and name plates for edited footage, as an ASS subtitle file in which every letter is a
 * drawn outline taken from the style pack's own font. Nothing is looked up on the machine, so the
 * type is the pack's type everywhere and the same input gives the same file.
 */

import { contrastRatio, MeasuredFont, roleType } from "@marketingagent/scenes";
import type { StylePack } from "@marketingagent/schema";
import type { Cue } from "./cutlist.js";

export interface OverlayCanvas {
  width: number;
  height: number;
}

export interface NamePlate {
  title: string;
  subtitle?: string | undefined;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** SVG path data from the font (y up) as an ASS drawing (y down), moved by (dx, dy). */
export function assPath(d: string, dx: number, dy: number): string {
  const out: string[] = [];
  let x = 0;
  let y = 0;
  const px = (v: number) => round(v + dx);
  const py = (v: number) => round(dy - v);
  for (const [, command, rest] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const a = (rest ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
    if (command === "M" || command === "L") {
      [x, y] = a as [number, number];
      out.push(`${command === "M" ? "m" : "l"} ${px(x)} ${py(y)}`);
    } else if (command === "Q") {
      const [qx, qy, ex, ey] = a as [number, number, number, number];
      // The format has only cubic curves; a quadratic is one with its handles two thirds out.
      out.push(
        `b ${px(x + (2 / 3) * (qx - x))} ${py(y + (2 / 3) * (qy - y))} ${px(ex + (2 / 3) * (qx - ex))} ${py(ey + (2 / 3) * (qy - ey))} ${px(ex)} ${py(ey)}`,
      );
      x = ex;
      y = ey;
    } else if (command === "C") {
      const [ax, ay, bx, by, ex, ey] = a as [number, number, number, number, number, number];
      out.push(`b ${px(ax)} ${py(ay)} ${px(bx)} ${py(by)} ${px(ex)} ${py(ey)}`);
      x = ex;
      y = ey;
    }
  }
  return out.join(" ");
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const k = r * 0.448;
  const [l, t, rt, b] = [round(x), round(y), round(x + w), round(y + h)];
  return (
    `m ${round(x + r)} ${t} l ${round(x + w - r)} ${t} b ${round(x + w - k)} ${t} ${rt} ${round(y + k)} ${rt} ${round(y + r)} ` +
    `l ${rt} ${round(y + h - r)} b ${rt} ${round(y + h - k)} ${round(x + w - k)} ${b} ${round(x + w - r)} ${b} ` +
    `l ${round(x + r)} ${b} b ${round(x + k)} ${b} ${l} ${round(y + h - k)} ${l} ${round(y + h - r)} ` +
    `l ${l} ${round(y + r)} b ${l} ${round(y + k)} ${round(x + k)} ${t} ${round(x + r)} ${t}`
  );
}

/** "#rrggbb" as ASS writes a color: blue first. */
function assColor(hex: string): string {
  const full =
    hex.length === 4
      ? [...hex.slice(1)].map((c) => c + c).join("")
      : hex.slice(1, 7).padEnd(6, "0");
  return `&H${full.slice(4, 6)}${full.slice(2, 4)}${full.slice(0, 2)}&`.toUpperCase();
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

function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360_000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
}

function drawing(
  layer: number,
  start: number,
  end: number,
  color: string,
  path: string,
  alpha = 0,
): string {
  const a = alpha.toString(16).padStart(2, "0").toUpperCase();
  // "m 0 0" pins the drawing's box to the frame's corner, so every coordinate is a frame coordinate.
  return `Dialogue: ${layer},${assTime(start)},${assTime(end)},D,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0\\1c${assColor(color)}\\1a&H${a}&\\p1}m 0 0 ${path}{\\p0}`;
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

/** Events for one caption: a plate, the words, and each word lit while it is spoken. */
function captionEvents(cue: Cue, style: StylePack, canvas: OverlayCanvas): string[] {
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
  const events = [
    drawing(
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
      0x30,
    ),
  ];
  const all = rows.flatMap((r) => r.words);
  rows.forEach((row, n) => {
    let x = (canvas.width - row.width) / 2;
    const capHeight = row.words[0]?.path.capHeight ?? size * 0.7;
    const baseline = top + rowHeight * (n + 0.5) + capHeight * 0.5;
    for (const { w, path } of row.words) {
      const shape = assPath(path.d, x, baseline);
      x += path.width + space;
      if (!shape) continue;
      events.push(drawing(1, cue.start, cue.end, colors.text, shape));
      const i = all.findIndex((a) => a.w === w);
      const from = Math.max(cue.start, w.start);
      const to = Math.min(cue.end, all[i + 1]?.w.start ?? cue.end);
      if (to > from) events.push(drawing(2, from, to, colors.highlight, shape));
    }
  });
  return events;
}

/**
 * A name plate in the lower third, above where the captions sit, for the first seconds. A face is
 * usually in the upper half of the picture, so the plate stays out of it.
 */
function plateEvents(plate: NamePlate, style: StylePack, canvas: OverlayCanvas, end: number) {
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
  const events = [
    drawing(3, start, until, colors.plate, roundedRect(x, y, width, height, pad * 0.6), 0x20),
    drawing(4, start, until, colors.highlight, roundedRect(x, y, pad * 0.45, height, pad * 0.2)),
    drawing(
      4,
      start,
      until,
      colors.text,
      assPath(head.d, x + pad * 1.6, y + pad * 0.7 + head.capHeight),
    ),
  ];
  if (under)
    events.push(
      drawing(
        4,
        start,
        until,
        colors.text,
        assPath(under.d, x + pad * 1.6, y + pad * 0.7 + title.size * 1.15 + under.capHeight),
      ),
    );
  return events;
}

export function overlayAss(options: {
  style: StylePack;
  canvas: OverlayCanvas;
  cues: Cue[];
  namePlate?: NamePlate | undefined;
  seconds: number;
}): string {
  const { style, canvas, cues, namePlate, seconds } = options;
  const events = cues.flatMap((cue) => captionEvents(cue, style, canvas));
  if (namePlate) events.push(...plateEvents(namePlate, style, canvas, seconds));
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${canvas.width}`,
    `PlayResY: ${canvas.height}`,
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: D,Sans,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}

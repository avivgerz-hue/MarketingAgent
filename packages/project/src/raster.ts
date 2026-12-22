/**
 * Just enough of a 2D rasterizer to draw captions: filled paths with smooth edges on a transparent
 * canvas, saved as PNG. It exists so that burning captions in needs nothing from FFmpeg beyond the
 * `overlay` filter that every build has (libass is missing from several, Homebrew's among them).
 */

import { deflateSync } from "node:zlib";

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, not premultiplied. */
  data: Uint8Array;
}

export function transparent(width: number, height: number): Pixels {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

export type Point = [number, number];

const CURVE_STEPS = 12;
/** Scanlines per pixel row. Across the row, coverage is exact. */
const SAMPLES = 4;

/** Contours of a path made of absolute M, L, Q, C and Z commands, with curves cut into lines. */
export function contours(d: string): Point[][] {
  const out: Point[][] = [];
  let current: Point[] = [];
  let at: Point = [0, 0];
  for (const [, command, rest] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const a = (rest ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
    if (command === "M") {
      if (current.length > 2) out.push(current);
      at = [a[0] as number, a[1] as number];
      current = [at];
    } else if (command === "L") {
      at = [a[0] as number, a[1] as number];
      current.push(at);
    } else if (command === "Q" || command === "C") {
      const [x0, y0] = at;
      const handles: Point[] = [];
      for (let i = 0; i < a.length; i += 2) handles.push([a[i] as number, a[i + 1] as number]);
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        // De Casteljau: the same code draws both orders of curve.
        let points: Point[] = [[x0, y0], ...handles];
        const t = step / CURVE_STEPS;
        while (points.length > 1)
          points = points.slice(1).map((p, i) => {
            const q = points[i] as Point;
            return [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t];
          });
        current.push(points[0] as Point);
      }
      at = handles[handles.length - 1] as Point;
    }
  }
  if (current.length > 2) out.push(current);
  return out;
}

/** Fills a path (nonzero winding, as fonts are drawn) over what is already there. */
export function fillPath(
  canvas: Pixels,
  d: string,
  color: string,
  opacity: number,
  offset: Point = [0, 0],
): void {
  const edges: { top: number; bottom: number; x: number; slope: number; turn: 1 | -1 }[] = [];
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const contour of contours(d)) {
    for (let i = 0; i < contour.length; i += 1) {
      const [ax, ay] = contour[i] as Point;
      const [bx, by] = contour[(i + 1) % contour.length] as Point;
      if (ay === by) continue;
      const down = by > ay;
      const top = Math.min(ay, by) - offset[1];
      const bottom = Math.max(ay, by) - offset[1];
      edges.push({
        top,
        bottom,
        x: (down ? ax : bx) - offset[0],
        slope: (bx - ax) / (by - ay),
        turn: down ? 1 : -1,
      });
      low = Math.min(low, top);
      high = Math.max(high, bottom);
    }
  }
  const rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  const coverage = new Float32Array(canvas.width);
  const last = Math.min(canvas.height, Math.ceil(high));
  for (let row = Math.max(0, Math.floor(low)); row < last; row += 1) {
    coverage.fill(0);
    let from = canvas.width;
    let to = 0;
    for (let s = 0; s < SAMPLES; s += 1) {
      const y = row + (s + 0.5) / SAMPLES;
      const hits = edges
        .filter((e) => y >= e.top && y < e.bottom)
        .map((e) => ({ x: e.x + (y - e.top) * e.slope, turn: e.turn }))
        .sort((a, b) => a.x - b.x);
      let winding = 0;
      let start = 0;
      for (const hit of hits) {
        if (winding === 0) start = hit.x;
        winding += hit.turn;
        if (winding !== 0) continue;
        const left = Math.max(0, start);
        const right = Math.min(canvas.width, hit.x);
        if (right <= left) continue;
        from = Math.min(from, Math.floor(left));
        to = Math.max(to, Math.ceil(right));
        for (let x = Math.floor(left); x < right; x += 1)
          coverage[x] =
            (coverage[x] as number) + (Math.min(right, x + 1) - Math.max(left, x)) / SAMPLES;
      }
    }
    for (let x = from; x < to; x += 1) {
      const alpha = Math.min(1, coverage[x] as number) * opacity;
      if (alpha <= 0) continue;
      const i = (row * canvas.width + x) * 4;
      const under = ((canvas.data[i + 3] as number) / 255) * (1 - alpha);
      const total = alpha + under;
      for (let c = 0; c < 3; c += 1)
        canvas.data[i + c] = Math.round(
          ((rgb[c] as number) * alpha + (canvas.data[i + c] as number) * under) / total,
        );
      canvas.data[i + 3] = Math.round(total * 255);
    }
  }
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < body.length + 8; i += 1)
    crc = (CRC[(crc ^ (out[i] as number)) & 0xff] as number) ^ (crc >>> 8);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
  return out;
}

/** An 8 bit RGBA PNG. */
export function encodePng({ width, height, data }: Pixels): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  // Each row is preceded by its filter type, 0 for none.
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1)
    rows.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 3 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

import { px, round } from "../types.js";

/** Keyframe tracks for the `track` preset: a row is [t, x, y, scale, opacity, rotate]. */
export type Keyframe = [number, number, number, number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** A natural pointer move: quick away from rest, long soft arrival. */
export function pointerEase(u: number): number {
  const v = clamp01(u);
  const inOut = v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2;
  const out = 1 - (1 - v) ** 3;
  return 0.45 * inOut + 0.55 * out;
}

export interface CursorPoint {
  t: number;
  x: number;
  y: number;
  click?: boolean | undefined;
  hold?: number | undefined;
}

const HZ = 30;

/**
 * Dense samples of a cursor gliding through points. Each move leaves after the previous point's
 * hold, follows a gentle arc (a quadratic curve bent sideways by a tenth of the distance),
 * eases like a hand, and a click presses the cursor down for a moment.
 */
export function cursorTrack(points: CursorPoint[], w: number, h: number): Keyframe[] {
  const out: Keyframe[] = [];
  const first = points[0];
  if (!first) return out;
  const at = (p: CursorPoint) => [p.x * w, p.y * h] as const;
  const push = (t: number, x: number, y: number, scale = 1, opacity = 1) =>
    out.push([round(t, 3), round(x, 2), round(y, 2), scale, opacity, 0]);
  const [fx, fy] = at(first);
  push(0, fx, fy, 1, 0);
  push(Math.max(0, first.t - 0.2), fx, fy, 1, 0);
  push(first.t - 0.001 > 0 ? Math.max(0, first.t - 0.15) : 0, fx, fy, 1, 1);
  const press = (p: CursorPoint) => {
    if (!p.click) return;
    const [x, y] = at(p);
    push(p.t, x, y, 1);
    push(p.t + 0.05, x, y, 0.8);
    push(p.t + 0.16, x, y, 1);
  };
  press(first);
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as CursorPoint;
    const b = points[i] as CursorPoint;
    const depart = a.t + (a.hold ?? (a.click ? 0.3 : 0.12));
    const arrive = Math.max(depart + 0.12, b.t);
    const [x0, y0] = at(a);
    const [x1, y1] = at(b);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = dist * 0.1 * (i % 2 === 0 ? 1 : -1);
    const cx = (x0 + x1) / 2 + (-dy / dist) * bend;
    const cy = (y0 + y1) / 2 + (dx / dist) * bend;
    const steps = Math.max(2, Math.ceil((arrive - depart) * HZ));
    for (let k = 1; k <= steps; k += 1) {
      const u = pointerEase(k / steps);
      const v = 1 - u;
      push(
        depart + (arrive - depart) * (k / steps),
        v * v * x0 + 2 * v * u * cx + u * u * x1,
        v * v * y0 + 2 * v * u * cy + u * u * y1,
      );
    }
    press(b);
  }
  // Rest where it ended, then leave.
  const last = points[points.length - 1] as CursorPoint;
  const [lx, ly] = at(last);
  push(last.t + (last.hold ?? 0.6) + 0.3, lx, ly, 1, 1);
  push(last.t + (last.hold ?? 0.6) + 0.6, lx, ly, 1, 0);
  return out.sort((a, b) => a[0] - b[0]);
}

/** A click ripple: grows and fades from the point of the click. */
export function rippleTrack(p: CursorPoint, w: number, h: number): Keyframe[] {
  const x = p.x * w;
  const y = p.y * h;
  return [
    [0, x, y, 0.3, 0, 0],
    [round(p.t, 3), x, y, 0.3, 0, 0],
    [round(p.t + 0.01, 3), x, y, 0.3, 0.75, 0],
    [round(p.t + 0.6, 3), x, y, 1.5, 0, 0],
  ];
}

/** A highlight ring: draws in, holds, leaves. Position is the ring's centre. */
export function ringTrack(t: number, hold: number, x: number, y: number): Keyframe[] {
  return [
    [0, x, y, 0.94, 0, 0],
    [round(t, 3), x, y, 0.94, 0, 0],
    [round(t + 0.35, 3), x, y, 1, 1, 0],
    [round(t + 0.35 + hold, 3), x, y, 1, 1, 0],
    [round(t + 0.7 + hold, 3), x, y, 1.03, 0, 0],
  ];
}

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  duration?: number | undefined;
}

/** Camera keyframes inside a screen: zoom so a region fills it, hold, then the next move. */
export function zoomTrack(zooms: Region[], sw: number, sh: number): Keyframe[] {
  const out: Keyframe[] = [[0, 0, 0, 1, 1, 0]];
  let prev: [number, number, number] = [0, 0, 1];
  for (const z of [...zooms].sort((a, b) => a.t - b.t)) {
    const full = z.w >= 0.99 && z.h >= 0.99;
    const scale = full ? 1 : Math.min(3.4, Math.min(1 / z.w, 1 / z.h) * 0.94);
    const cx = (z.x + z.w / 2) * sw;
    const cy = (z.y + z.h / 2) * sh;
    const tx = full ? 0 : Math.min(0, Math.max(sw - sw * scale, sw / 2 - scale * cx));
    const ty = full ? 0 : Math.min(0, Math.max(sh - sh * scale, sh / 2 - scale * cy));
    out.push([round(z.t, 3), prev[0], prev[1], prev[2], 1, 0]);
    out.push([
      round(z.t + (z.duration ?? 0.9), 3),
      round(tx, 2),
      round(ty, 2),
      round(scale, 4),
      1,
      0,
    ]);
    prev = [round(tx, 2), round(ty, 2), round(scale, 4)];
  }
  return out;
}

/** The HTML attribute for a track. */
export function kfAttr(track: Keyframe[], linear = false): string {
  return `data-kf='${JSON.stringify(track)}'${linear ? ' data-ease="linear"' : ""}`;
}

export const CURSOR_SVG = (size: number, ink: string, edge: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${px(size)}" height="${px(size * 1.25)}" viewBox="0 0 16 20" style="position:absolute;left:0;top:0;overflow:visible"><path d="M1 1 L1 15.5 L5 12 L8 18.5 L10.6 17.3 L7.7 11 L13 11 Z" fill="${ink}" stroke="${edge}" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

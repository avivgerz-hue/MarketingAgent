/**
 * What a screen recording is doing, worked out from its pixels: where it changes, when nothing
 * happens, and where a camera should look. Pure functions over small grayscale frames, so they are
 * the same on every run and testable without a video.
 */

export interface GrayFrames {
  width: number;
  height: number;
  count: number;
  /** count * width * height bytes, one frame after another. */
  data: Uint8Array;
}

/** The part of a frame that changed since the one before, in shares of the frame. */
export interface Change {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Share of all pixels that changed. */
  share: number;
}

export interface Zoom {
  t: number;
  x: number;
  y: number;
  w: number;
  h: number;
  duration: number;
}

export const FOOTAGE_LIMITS = {
  /** Gray levels a pixel must move by to count: compression noise stays under it. */
  pixel: 24,
  /** Fewer changed pixels than this is a still frame. */
  minPixels: 3,
  /** A change over this share of the frame is a new page, not something to look closer at. */
  newPage: 0.3,
  /** The camera never goes closer than a view this wide (about 2.2 times). */
  minView: 0.42,
  /** A view wider than this is not worth a move: show the whole screen. */
  maxView: 0.75,
  /** Seconds the camera keeps a view before it may move again. */
  hold: 1.6,
  /** Seconds a camera move takes. */
  move: 0.7,
} as const;

/** What changed going into each frame. The first frame has nothing before it. */
export function changes(frames: GrayFrames): (Change | undefined)[] {
  const { width, height, count, data } = frames;
  const size = width * height;
  const out: (Change | undefined)[] = [undefined];
  for (let f = 1; f < count; f += 1) {
    const now = f * size;
    const before = now - size;
    let n = 0;
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    for (let p = 0; p < size; p += 1) {
      if (Math.abs((data[now + p] as number) - (data[before + p] as number)) < FOOTAGE_LIMITS.pixel)
        continue;
      n += 1;
      const x = p % width;
      const y = (p - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    out.push(
      n < FOOTAGE_LIMITS.minPixels
        ? undefined
        : {
            x0: x0 / width,
            y0: y0 / height,
            x1: (x1 + 1) / width,
            y1: (y1 + 1) / height,
            share: n / size,
          },
    );
  }
  return out;
}

/**
 * The frames worth keeping: every frame where something happens, and at most `keep` seconds of each
 * stretch where nothing does, so a recording full of loading and thinking plays briskly.
 */
export function trimIdle(activity: (Change | undefined)[], fps: number, keep = 0.4): number[] {
  const allowed = Math.max(1, Math.round(keep * fps));
  const out: number[] = [];
  let still = 0;
  for (let i = 0; i < activity.length; i += 1) {
    if (activity[i] || i === 0) still = 0;
    else still += 1;
    if (still <= allowed) out.push(i);
  }
  return out;
}

interface View {
  x: number;
  y: number;
  size: number;
}

const FULL: View = { x: 0.5, y: 0.5, size: 1 };

/** The view that shows a region with room around it, inside the frame. */
function viewOf(c: Change): View {
  const wanted = Math.max(c.x1 - c.x0, c.y1 - c.y0) * 1.35;
  if (wanted > FOOTAGE_LIMITS.maxView) return FULL;
  const size = Math.max(FOOTAGE_LIMITS.minView, wanted);
  const clamp = (v: number) => Math.min(1 - size / 2, Math.max(size / 2, v));
  return { x: clamp((c.x0 + c.x1) / 2), y: clamp((c.y0 + c.y1) / 2), size };
}

const near = (a: View, b: View) =>
  Math.hypot(a.x - b.x, a.y - b.y) < a.size * 0.22 &&
  Math.max(a.size, b.size) / Math.min(a.size, b.size) < 1.3;

const union = (a: Change, b: Change): Change => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
  share: Math.max(a.share, b.share),
});

/**
 * Camera moves that follow the action. The recording is read in stretches of `hold` seconds: the
 * camera looks at what changes in a stretch, stays while the next one is in the same place, and
 * pulls back for a new page or for action all over the screen.
 */
export function planZooms(activity: (Change | undefined)[], fps: number): Zoom[] {
  const step = Math.max(1, Math.round(FOOTAGE_LIMITS.hold * fps));
  const out: Zoom[] = [];
  let current = FULL;
  for (let start = 0; start < activity.length; start += step) {
    const part = activity.slice(start, start + step).filter((c): c is Change => c !== undefined);
    if (part.length === 0) continue;
    const view = part.some((c) => c.share > FOOTAGE_LIMITS.newPage)
      ? FULL
      : viewOf(part.reduce(union));
    if (near(view, current)) continue;
    const first = activity.slice(start, start + step).findIndex((c) => c !== undefined);
    // The camera leaves a moment before the action, so it is there when it happens.
    const t = Math.max(0, (start + first) / fps - 0.35);
    out.push({
      t: round(t),
      x: round(view.x - view.size / 2),
      y: round(view.y - view.size / 2),
      w: round(view.size),
      h: round(view.size),
      duration: FOOTAGE_LIMITS.move,
    });
    current = view;
  }
  return out;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

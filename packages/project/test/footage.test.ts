import { describe, expect, it } from "vitest";
import { changes, type GrayFrames, planZooms, trimIdle } from "../src/footage.js";

const W = 100;
const H = 60;

/** Frames of a blank screen with a bright square where each entry says, and nothing otherwise. */
function screen(squares: ({ x: number; y: number; side: number } | null)[]): GrayFrames {
  const data = new Uint8Array(W * H * squares.length);
  squares.forEach((s, f) => {
    if (!s) return;
    for (let y = s.y; y < s.y + s.side; y += 1) {
      for (let x = s.x; x < s.x + s.side; x += 1) data[f * W * H + y * W + x] = 200;
    }
  });
  return { width: W, height: H, count: squares.length, data };
}

const still = (n: number, s: { x: number; y: number; side: number } | null) =>
  Array.from({ length: n }, () => s);

describe("footage analysis", () => {
  it("finds where a frame changed, and ignores compression noise", () => {
    const frames = screen([null, { x: 10, y: 20, side: 10 }]);
    frames.data[W * H + 5] = 10;
    const [first, change] = changes(frames);
    expect(first).toBeUndefined();
    expect(change).toEqual({ x0: 0.1, y0: 20 / 60, x1: 0.2, y1: 0.5, share: 100 / (W * H) });
  });

  it("keeps a little of every pause and all of the action", () => {
    const a = { x: 0, y: 0, side: 5 };
    const b = { x: 20, y: 0, side: 5 };
    const activity = changes(screen([a, ...still(20, a), b, ...still(3, b)]));
    const kept = trimIdle(activity, 10, 0.4);
    expect(kept).toEqual([0, 1, 2, 3, 4, 21, 22, 23, 24]);
  });

  it("zooms to a small change and leaves the camera there while it stays in one place", () => {
    const spot = (n: number) => ({ x: 70 + (n % 2), y: 10, side: 6 });
    const activity = changes(screen([null, ...Array.from({ length: 60 }, (_, i) => spot(i))]));
    const zooms = planZooms(activity, 10);
    expect(zooms).toHaveLength(1);
    const z = zooms[0];
    expect(z?.t).toBe(0);
    expect(z?.w).toBeCloseTo(0.42, 3);
    expect((z?.x ?? 0) + (z?.w ?? 0)).toBeLessThanOrEqual(1);
    expect(z?.x ?? 0).toBeGreaterThan(0.5);
  });

  it("pulls back for a new page, and leaves a still recording alone", () => {
    const spot = (n: number) => ({ x: 4 + (n % 2), y: 4, side: 6 });
    const page = { x: 0, y: 0, side: 60 };
    const activity = changes(
      screen([null, ...Array.from({ length: 32 }, (_, i) => spot(i)), page, ...still(10, page)]),
    );
    const zooms = planZooms(activity, 10);
    expect(zooms.at(-1)).toMatchObject({ x: 0, y: 0, w: 1, h: 1 });
    expect(planZooms(changes(screen(still(30, page))), 10)).toEqual([]);
  });
});

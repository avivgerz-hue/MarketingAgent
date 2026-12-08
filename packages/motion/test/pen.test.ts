import { describe, expect, it } from "vitest";
import { handAt, type PenStroke, penSchedule, strokeProgress, wobble } from "../src/index.js";

describe("penSchedule", () => {
  it("fills the duration and gives every stroke time in proportion to its length", () => {
    const segs = penSchedule([100, 300], 1, 4, 0.2);
    expect(segs[0]?.from).toBe(1);
    expect(segs[1]?.to).toBeCloseTo(5, 6);
    const a = (segs[0]?.to ?? 0) - (segs[0]?.from ?? 0);
    const b = (segs[1]?.to ?? 0) - (segs[1]?.from ?? 0);
    expect(b / a).toBeCloseTo(3, 6);
  });

  it("moves at one speed across strokes", () => {
    const lengths = [120, 480, 240];
    const segs = penSchedule(lengths, 0, 3);
    const speeds = segs.map((s, i) => (lengths[i] as number) / (s.to - s.from));
    for (const speed of speeds) expect(speed).toBeCloseTo(speeds[0] as number, 4);
  });

  it("lifts the pen between strokes and never overlaps them", () => {
    const segs = penSchedule([1, 1, 1], 0, 3, 0.15);
    expect((segs[1]?.from ?? 0) - (segs[0]?.to ?? 0)).toBeCloseTo(0.15, 6);
    expect(penSchedule([5], 2, 1)).toEqual([{ from: 2, to: 3 }]);
    expect(penSchedule([], 0, 1)).toEqual([]);
  });
});

describe("strokeProgress", () => {
  it("is 0 before, 1 after and even in between", () => {
    const seg = { from: 1, to: 3 };
    expect(strokeProgress(seg, 0)).toBe(0);
    expect(strokeProgress(seg, 2)).toBe(0.5);
    expect(strokeProgress(seg, 9)).toBe(1);
  });
});

describe("wobble", () => {
  it("is seeded, smooth and bounded", () => {
    expect(wobble(3, 1.2, 4)).toEqual(wobble(3, 1.2, 4));
    expect(wobble(3, 1.2, 4)).not.toEqual(wobble(4, 1.2, 4));
    let jump = 0;
    for (let t = 0; t < 5; t += 1 / 30) {
      const a = wobble(2, t, 4);
      const b = wobble(2, t + 1 / 30, 4);
      expect(Math.abs(a.x)).toBeLessThanOrEqual(4);
      jump = Math.max(jump, Math.hypot(a.x - b.x, a.y - b.y));
    }
    expect(jump).toBeLessThan(0.6);
  });
});

describe("handAt", () => {
  const line = (x0: number, x1: number, y: number, from: number, to: number): PenStroke => ({
    from,
    to,
    tip: (p) => ({ x: x0 + (x1 - x0) * p, y }),
  });
  const strokes = [line(100, 300, 100, 1, 2), line(100, 300, 200, 2.5, 3.5)];
  const rest = { x: 900, y: 700 };

  it("is off screen long before and long after", () => {
    expect(handAt(strokes, 0, rest, 1, 0).presence).toBe(0);
    expect(handAt(strokes, 9, rest, 1, 0).presence).toBeLessThan(0.01);
  });

  it("puts the pen tip on the stroke while drawing, pen down", () => {
    const h = handAt(strokes, 1.5, rest, 1, 0);
    expect(h.down).toBe(true);
    expect(h.x).toBeCloseTo(200, 6);
    expect(h.y).toBeCloseTo(100, 6);
  });

  it("travels between strokes with the pen up", () => {
    const h = handAt(strokes, 2.25, rest, 1, 0);
    expect(h.down).toBe(false);
    expect(h.y).toBeGreaterThan(100);
    expect(h.y).toBeLessThan(200);
  });

  it("wobbles a little when asked to, and not at all when not", () => {
    const calm = handAt(strokes, 1.5, rest, 1, 0);
    const shaky = handAt(strokes, 1.5, rest, 1, 6);
    expect(Math.hypot(shaky.x - calm.x, shaky.y - calm.y)).toBeGreaterThan(0);
    expect(Math.hypot(shaky.x - calm.x, shaky.y - calm.y)).toBeLessThan(6 * 1.5);
  });
});

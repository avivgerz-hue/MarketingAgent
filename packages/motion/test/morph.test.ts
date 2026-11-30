import { describe, expect, it } from "vitest";
import { blobPath, blobPoints, morphPaths, parsePath, resample, signedArea } from "../src/index.js";

const square = "M10 10 L90 10 L90 90 L10 90 Z";
const circle = "M50 10 A40 40 0 1 1 49.99 10 Z";
const triangle = "M50 10 L90 90 L10 90 Z";

const numbers = (d: string) => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);

describe("path parsing", () => {
  it("flattens lines, horizontal and vertical moves and closes", () => {
    const [path] = parsePath("M0 0 H10 V10 h-10 z");
    expect(path?.closed).toBe(true);
    expect(path?.points.at(-1)).toEqual({ x: 0, y: 10 });
  });

  it("samples curves and arcs onto the curve", () => {
    const [curve] = parsePath("M0 0 C 0 50 100 50 100 0");
    expect(curve?.points.length).toBeGreaterThan(20);
    const mid = curve?.points[Math.floor((curve?.points.length ?? 0) / 2)];
    expect(mid?.x).toBeCloseTo(50, 0);
    expect(mid?.y).toBeCloseTo(37.5, 0);
    const [arc] = parsePath("M10 50 A40 40 0 0 1 90 50");
    for (const p of arc?.points ?? []) expect(Math.hypot(p.x - 50, p.y - 50)).toBeCloseTo(40, 0);
  });

  it("handles relative commands, smooth curves and several subpaths", () => {
    const paths = parsePath("m10 10 l10 0 l0 10 z m30 0 c0 10 10 10 10 0 s10 -10 10 0");
    expect(paths.length).toBe(2);
    expect(paths[0]?.closed).toBe(true);
    expect(paths[1]?.closed).toBe(false);
  });

  it("rejects data that is not a path", () => {
    expect(() => parsePath("10 10 L 5")).toThrow(/start with a command/);
  });
});

describe("resampling", () => {
  it("spaces points at equal arc length", () => {
    const [path] = parsePath(square);
    const points = resample(path?.points ?? [], 32, true);
    const gaps = points.map((p, i) => {
      const q = points[(i + 1) % points.length] as { x: number; y: number };
      return Math.hypot(p.x - q.x, p.y - q.y);
    });
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1.5);
  });

  it("winds a clockwise and a counter clockwise square the same way before blending", () => {
    const [cw] = parsePath("M0 0 L10 0 L10 10 L0 10 Z");
    const [ccw] = parsePath("M0 0 L0 10 L10 10 L10 0 Z");
    expect(signedArea(cw?.points ?? []) * signedArea(ccw?.points ?? [])).toBeLessThan(0);
  });
});

describe("morphPaths", () => {
  it("gives the original paths exactly at 0 and 1", () => {
    const morph = morphPaths(square, circle);
    expect(morph(0)).toBe(square);
    expect(morph(1)).toBe(circle);
  });

  it("stays between the two shapes and is the same every time", () => {
    const morph = morphPaths(square, triangle);
    const mid = morph(0.5);
    expect(mid).toBe(morphPaths(square, triangle)(0.5));
    for (const n of numbers(mid)) {
      expect(n).toBeGreaterThanOrEqual(-5);
      expect(n).toBeLessThanOrEqual(105);
    }
  });

  it("does not twist: a shape morphing into itself stays itself", () => {
    const [a] = parsePath(morphPaths(square, square)(0.5));
    const [b] = parsePath(square);
    const ratio = Math.abs(signedArea(a?.points ?? [])) / Math.abs(signedArea(b?.points ?? []));
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.05);
  });

  it("the middle of a circle and a square has an area between theirs", () => {
    const area = (d: string) => Math.abs(signedArea(parsePath(d)[0]?.points ?? []));
    const mid = area(morphPaths(square, circle)(0.5));
    const lo = Math.min(area(square), area(circle));
    const hi = Math.max(area(square), area(circle));
    expect(mid).toBeGreaterThan(lo * 0.95);
    expect(mid).toBeLessThan(hi * 1.05);
  });

  it("pairs subpaths by size and shrinks the one without a partner", () => {
    const two = `${square} M40 40 L60 40 L60 60 L40 60 Z`;
    const morph = morphPaths(two, triangle);
    const [big, small] = parsePath(morph(0.9));
    expect(parsePath(morph(0.9)).length).toBe(2);
    const spread = (pts: { x: number; y: number }[]) =>
      Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    expect(spread(small?.points ?? [])).toBeLessThan(5);
    expect(spread(big?.points ?? [])).toBeGreaterThan(40);
  });

  it("morphs open strokes without closing them", () => {
    const morph = morphPaths("M10 50 L90 50", "M10 50 Q50 0 90 50");
    expect(morph(0.5)).not.toMatch(/Z$/);
  });
});

describe("blobs", () => {
  it("are the same for the same seed and differ between seeds", () => {
    expect(blobPath({ seed: 4 })).toBe(blobPath({ seed: 4 }));
    expect(blobPath({ seed: 4 })).not.toBe(blobPath({ seed: 5 }));
  });

  it("stay inside the 0 to 100 box and wobble as a pure function of time", () => {
    for (let t = 0; t < 6; t += 0.37) {
      for (const p of blobPoints({ seed: 9, points: 9 }, { time: t, amount: 0.2 })) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(100);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(100);
      }
    }
    const a = blobPath({ seed: 9 }, { time: 1.3, amount: 0.15 });
    expect(blobPath({ seed: 9 }, { time: 1.3, amount: 0.15 })).toBe(a);
    expect(blobPath({ seed: 9 }, { time: 2.3, amount: 0.15 })).not.toBe(a);
  });
});

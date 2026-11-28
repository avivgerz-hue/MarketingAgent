import { describe, expect, it } from "vitest";
import { cubicBezier, eases, resolveEase, spring } from "../src/index.js";

describe("easing", () => {
  it("every named ease starts at 0 and ends exactly at 1", () => {
    for (const [name, ease] of Object.entries(eases)) {
      expect(ease(0), name).toBeCloseTo(0, 6);
      expect(ease(1), name).toBe(1);
    }
  });

  it("cubicBezier matches the CSS ease curve at known points", () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0.5)).toBeCloseTo(0.8024, 3);
    expect(ease(0.25)).toBeCloseTo(0.4085, 3);
  });

  it("out curves move fast first, in curves move slowly first", () => {
    expect(eases.out(0.2)).toBeGreaterThan(0.2);
    expect(eases.in(0.2)).toBeLessThan(0.2);
  });

  it("is monotonic for non-overshooting curves", () => {
    for (const name of ["standard", "out", "outExpo", "outQuart", "inOut", "in"] as const) {
      let previous = -1;
      for (let i = 0; i <= 100; i += 1) {
        const value = eases[name](i / 100);
        expect(value, name).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
    }
  });

  it("spring overshoots when bouncy and never when critically damped", () => {
    const peak = (fn: (t: number) => number) =>
      Math.max(...Array.from({ length: 101 }, (_, i) => fn(i / 100)));
    expect(peak(spring(0.6))).toBeGreaterThan(1.02);
    expect(peak(spring(0))).toBeLessThanOrEqual(1.0001);
  });

  it("constant velocity is only available as drift", () => {
    expect(eases.drift(0.37)).toBeCloseTo(0.37, 10);
    expect("linear" in eases).toBe(false);
    expect(() => resolveEase("linear" as never)).toThrow(/Unknown ease/);
  });

  it("resolveEase defaults to the standard curve and accepts functions", () => {
    expect(resolveEase(undefined)).toBe(eases.standard);
    const custom = (t: number) => t * t;
    expect(resolveEase(custom)).toBe(custom);
  });
});

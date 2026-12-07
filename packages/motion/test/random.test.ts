import { describe, expect, it } from "vitest";
import { createRandom, hashSeed, mulberry32 } from "../src/index.js";

describe("seeded random", () => {
  it("produces the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const first = Array.from({ length: 20 }, () => a());
    const second = Array.from({ length: 20 }, () => b());
    expect(first).toEqual(second);
  });

  it("produces a pinned sequence, so a change in the algorithm is caught", () => {
    const next = mulberry32(1);
    expect([next(), next(), next()].map((n) => Number(n.toFixed(6)))).toEqual([
      0.627074, 0.002736, 0.527447,
    ]);
  });

  it("differs between seeds and stays inside [0, 1)", () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
    const values = Array.from({ length: 1000 }, () => a());
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
  });

  it("hashSeed is stable", () => {
    expect(hashSeed("marketingagent")).toBe(hashSeed("marketingagent"));
    expect(hashSeed("a")).not.toBe(hashSeed("b"));
  });

  it("range, int, pick and shuffle behave", () => {
    const random = createRandom("test");
    for (let i = 0; i < 200; i += 1) {
      expect(random.range(5, 10)).toBeGreaterThanOrEqual(5);
      expect(random.range(5, 10)).toBeLessThan(10);
      const n = random.int(1, 3);
      expect([1, 2, 3]).toContain(n);
    }
    const items = [1, 2, 3, 4, 5, 6];
    const shuffled = random.shuffle(items);
    expect(shuffled).not.toBe(items);
    expect([...shuffled].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6]);
    expect(() => random.pick([])).toThrow();
  });

  it("forks are independent but reproducible", () => {
    const a = createRandom(7).fork("particles");
    const b = createRandom(7).fork("particles");
    const c = createRandom(7).fork("confetti");
    expect(a.next()).toBe(b.next());
    expect(createRandom(7).fork("particles").next()).not.toBe(c.next());
  });
});

import { describe, expect, it } from "vitest";
import { colorDistance, colorSignature, dhash, hamming, type Image } from "../src/index.js";

const picture = (fn: (x: number, y: number) => [number, number, number], w = 96, h = 54): Image => {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.set(fn(x, y), (y * w + x) * 3);
  return { width: w, height: h, channels: 3, data };
};
const scene = (shift = 0, noise = 0, accent: [number, number, number] = [220, 70, 40]) =>
  picture((x, y) => {
    const n = noise ? ((x * 31 + y * 17) % 7) - 3 : 0;
    const inBar = y > 20 && y < 30 && x + shift > 12 && x + shift < 70;
    const inDot = (x - 20) ** 2 + (y - 12) ** 2 < 25;
    const c = inBar ? ([30, 30, 30] as const) : inDot ? accent : ([240, 236, 230] as const);
    return [c[0] + n, c[1] + n, c[2] + n];
  });

describe("perceptual hash", () => {
  it("is stable under noise and a pixel of shift, and moves when the layout moves", () => {
    const base = dhash(scene());
    expect(hamming(base, dhash(scene(0, 1)))).toBeLessThanOrEqual(2);
    expect(hamming(base, dhash(scene(1)))).toBeLessThanOrEqual(4);
    expect(hamming(base, dhash(scene(34)))).toBeGreaterThan(3);
  });

  it("the color signature sees an accent change that the shape hash does not", () => {
    const a = scene();
    const b = scene(0, 0, [40, 90, 220]);
    expect(hamming(dhash(a), dhash(b))).toBeLessThanOrEqual(6);
    expect(colorDistance(colorSignature(a), colorSignature(b))).toBeGreaterThanOrEqual(2);
    expect(colorDistance(colorSignature(a), colorSignature(scene(0, 1)))).toBeLessThanOrEqual(1);
  });

  it("is sixteen hex digits", () => {
    expect(dhash(scene())).toMatch(/^[0-9a-f]{16}$/);
  });
});

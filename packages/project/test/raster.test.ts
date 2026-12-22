import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contours, encodePng, fillPath, transparent } from "../src/raster.js";

const alphaAt = (p: ReturnType<typeof transparent>, x: number, y: number) =>
  p.data[(y * p.width + x) * 4 + 3];

describe("fillPath", () => {
  it("fills inside, leaves outside, and grades the edge a path cuts through", () => {
    const canvas = transparent(8, 8);
    fillPath(canvas, "M1 1L5.5 1L5.5 6L1 6Z", "#ff0000", 1);
    expect(alphaAt(canvas, 3, 3)).toBe(255);
    expect(alphaAt(canvas, 7, 3)).toBe(0);
    expect(alphaAt(canvas, 5, 3)).toBe(128);
    expect([...canvas.data.subarray((3 * 8 + 3) * 4, (3 * 8 + 3) * 4 + 3)]).toEqual([255, 0, 0]);
  });

  it("keeps the hole in a letter, which fonts draw the other way round", () => {
    const canvas = transparent(10, 10);
    fillPath(canvas, "M0 0L10 0L10 10L0 10ZM3 3L3 7L7 7L7 3Z", "#ffffff", 1);
    expect(alphaAt(canvas, 1, 1)).toBe(255);
    expect(alphaAt(canvas, 5, 5)).toBe(0);
  });

  it("layers a solid color over a see through one", () => {
    const canvas = transparent(4, 4);
    fillPath(canvas, "M0 0L4 0L4 4L0 4Z", "#000000", 0.5);
    fillPath(canvas, "M0 0L2 0L2 4L0 4Z", "#ffffff", 1);
    expect([...canvas.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    expect(alphaAt(canvas, 3, 0)).toBe(128);
  });

  it("bends curves", () => {
    expect(contours("M0 0Q5 10 10 0Z")[0]).toContainEqual([5, 5]);
  });
});

describe("encodePng", () => {
  it("writes a PNG whose pixels are the ones given", () => {
    const canvas = transparent(3, 2);
    canvas.data.set([10, 20, 30, 40], 16);
    const png = encodePng(canvas);
    expect([...png.subarray(1, 4)]).toEqual([80, 78, 71]);
    expect(png.readUInt32BE(16)).toBe(3);
    const at = png.indexOf("IDAT");
    const rows = inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
    expect([...rows.subarray(13 + 1 + 4, 13 + 1 + 8)]).toEqual([10, 20, 30, 40]);
  });
});

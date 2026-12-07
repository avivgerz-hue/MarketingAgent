import { describe, expect, it } from "vitest";
import {
  bandingScore,
  type FrameStack,
  type Image,
  lintTemporal,
  PIXEL_LIMITS,
  shimmerResidual,
  temporalSeries,
  textContrast,
} from "../src/index.js";
import { bg, motionOf, title, video } from "./helpers.js";

const motion = motionOf(
  video([{ id: "s", duration: 8, layers: [bg, title("h", "Hi", { at: 0.1 })] }]),
);

function stack(
  frames: ((x: number, y: number, f: number) => number)[] | number,
  fn: (x: number, y: number, f: number) => number,
  w = 32,
  h = 18,
): FrameStack {
  const count = typeof frames === "number" ? frames : frames.length;
  const data = new Uint8Array(w * h * count);
  for (let f = 0; f < count; f += 1) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1)
        data[f * w * h + y * w + x] = Math.max(0, Math.min(255, Math.round(fn(x, y, f))));
    }
  }
  return { width: w, height: h, channels: 1, count, data };
}

describe("temporal pixel lint", () => {
  it("black-frame: a long flat dark run is reported, with scene and frame", () => {
    const s = stack(60, (x, y, f) => (f >= 15 && f < 40 ? 2 : 128 + ((x * 7 + y * 3 + f) % 50)));
    const found = lintTemporal(temporalSeries(s, 15), { motion, deadAirSeconds: 3 }).find(
      (f) => f.rule === "black-frame",
    );
    expect(found?.scene).toBe("s");
    expect(found?.frame).toBe(30);
    expect(found?.fix).toContain("in.at");
  });

  it("black-frame: a fade in from black at the start is allowed", () => {
    const s = stack(60, (x, y, f) => (f < 4 ? 1 : 128 + ((x + y + f) % 40)));
    expect(
      lintTemporal(temporalSeries(s, 15), { motion, deadAirSeconds: 3 }).map((f) => f.rule),
    ).not.toContain("black-frame");
  });

  it("frozen-frame: identical pictures for longer than the genre allows", () => {
    const s = stack(100, (x, _y, f) => (f < 10 ? 100 + ((x * 5 + f * 9) % 90) : 120 + (x % 5)));
    const found = lintTemporal(temporalSeries(s, 15), {
      motion: { ...motion, duration: 6.6 },
      deadAirSeconds: 2,
    }).find((f) => f.rule === "frozen-frame");
    expect(found).toBeDefined();
    expect(found?.message).toContain("does not change");
  });

  it("flicker: the whole picture alternating light and dark", () => {
    const s = stack(60, (x, y, f) =>
      f >= 20 && f < 36 ? (f % 2 === 0 ? 60 : 200) : 120 + ((x + y * 2 + f * 3) % 20),
    );
    const found = lintTemporal(temporalSeries(s, 15), { motion, deadAirSeconds: 3 }).find(
      (f) => f.rule === "flicker",
    );
    expect(found?.severity).toBe("error");
    expect(found?.message).toContain("oscillates");
  });

  it("a normal moving picture has no findings", () => {
    const s = stack(60, (x, y, f) => 100 + ((x * 5 + y * 3 + f * 4) % 80));
    expect(lintTemporal(temporalSeries(s, 15), { motion, deadAirSeconds: 3 })).toEqual([]);
  });
});

function rgb(w: number, h: number, fn: (x: number, y: number) => [number, number, number]): Image {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = fn(x, y);
      data.set([r, g, b], (y * w + x) * 3);
    }
  }
  return { width: w, height: h, channels: 3, data };
}

describe("text contrast", () => {
  const region = { x0: 0, y0: 0, x1: 60, y1: 30 };
  const word = (fg: [number, number, number], bgc: [number, number, number]) =>
    rgb(60, 30, (x, y) => (y > 10 && y < 20 && x % 6 < 4 && x > 8 && x < 52 ? fg : bgc));

  it("measures the real ratio against what is behind", () => {
    expect(
      textContrast(word([240, 240, 240], [20, 20, 20]), region, [240, 240, 240]).ratio,
    ).toBeGreaterThan(10);
    expect(
      textContrast(word([120, 120, 120], [136, 136, 136]), region, [120, 120, 120]).ratio,
    ).toBeLessThan(PIXEL_LIMITS.contrastError);
  });

  it("takes the worst case across a busy background, not the average", () => {
    const busy = rgb(60, 30, (x, y) =>
      y > 10 && y < 20 && x % 6 < 4 && x > 8 && x < 52
        ? [235, 235, 235]
        : x < 15
          ? [10, 10, 10]
          : [225, 225, 225],
    );
    expect(textContrast(busy, region, [235, 235, 235]).ratio).toBeLessThan(3);
  });
});

describe("banding", () => {
  it("a coarse 8 bit staircase scores high, a dithered ramp scores low", () => {
    const w = 640;
    const h = 90;
    const stairs = rgb(w, h, (x) => {
      const v = 10 + Math.floor(x / 40);
      return [v, v, v];
    });
    const dithered = rgb(w, h, (x, y) => {
      const v = 10 + Math.floor((x + ((x * 7 + y * 13) % 40)) / 40);
      return [v, v, v];
    });
    expect(bandingScore(stairs).score).toBeGreaterThan(0.5);
    expect(bandingScore(dithered).score).toBeLessThan(0.2);
  });
});

describe("shimmer", () => {
  const blob = (offset: (f: number) => number) =>
    stack(
      12,
      (x, y, f) => {
        const cx = 30 + offset(f);
        const d = Math.hypot(x - cx, y - 30);
        return 20 + Math.max(0, 200 - d * 25);
      },
      60,
      60,
    );
  const idx = Array.from({ length: 12 }, (_, i) => i);
  const region = { x0: 5, y0: 5, x1: 55, y1: 55 };

  it("a smooth drift has no residual, a snapped one does", () => {
    const smooth = shimmerResidual(
      blob((f) => f * 0.07),
      idx,
      region,
    );
    const snapped = shimmerResidual(
      blob((f) => Math.round(f * 0.35) * 0.2),
      idx,
      region,
    );
    expect(smooth.rms).toBeLessThan(0.05);
    expect(snapped.rms).toBeGreaterThan(smooth.rms * 2);
  });
});

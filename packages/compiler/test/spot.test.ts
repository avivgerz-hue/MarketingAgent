import { describe, expect, it } from "vitest";
import { buildMotion, compileFilm, spotEvents } from "../src/index.js";

const noAssets = (path: string): Uint8Array => {
  throw new Error(`no such file: ${path}`);
};

const video = {
  schema: 1,
  meta: { id: "spot", fps: 30, aspects: ["16:9"], seed: 1 },
  style: { pack: "soft-gradient-saas" },
  markers: { hits: { logo: 5.2, reveal: 3.1 } },
  scenes: [
    {
      id: "a",
      template: "hero-title",
      params: { title: "Stop **losing** streaks" },
      start: 0,
      duration: 3.5,
      transitionOut: { type: "push", duration: 0.5 },
    },
    {
      id: "b",
      template: "stat-proof",
      params: { value: 12, suffix: "x", decimals: 0, label: "faster" },
      start: 3,
      duration: 3.5,
    },
  ],
} as never;

describe("sound spotting events", () => {
  const film = compileFilm({ video, aspect: "16:9", shortSide: 540, fps: 30, readAsset: noAssets });
  const events = spotEvents(film, buildMotion(film), noAssets);

  it("reads entrances with their size, place and speed from the motion data", () => {
    const entrance = events.find((e) => e.kind === "entrance" && e.ref.startsWith("a/"));
    expect(entrance).toBeDefined();
    expect(entrance?.size).toBeGreaterThan(0);
    expect(entrance?.x).toBeGreaterThanOrEqual(-1);
    expect(entrance?.x).toBeLessThanOrEqual(1);
    expect(entrance?.velocity).toBeGreaterThan(0);
    expect(entrance?.scene).toBe("a");
  });

  it("puts a transition's sound on the cut: the middle of the overlap", () => {
    const t = events.find((e) => e.kind === "transition");
    expect(t?.ref).toBe("a>b");
    expect(t?.t).toBeCloseTo(3.25, 1);
    expect(t?.style).toBe("push");
  });

  it("makes one tick per step a counter takes, at the moment the number changes", () => {
    const counter = events.find((e) => e.kind === "counter");
    expect(counter?.times?.length).toBe(12);
    const times = counter?.times ?? [];
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times[0]).toBeGreaterThanOrEqual(3);
  });

  it("includes named hits and tells a logo from a hit", () => {
    expect(events.find((e) => e.ref === "hit:logo")?.kind).toBe("logo");
    expect(events.find((e) => e.ref === "hit:reveal")?.kind).toBe("hit");
    expect(events.map((e) => e.t)).toEqual([...events.map((e) => e.t)].sort((x, y) => x - y));
  });
});

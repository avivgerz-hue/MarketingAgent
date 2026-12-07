import { describe, expect, it } from "vitest";
import { lintPacing, pacingCurves } from "../src/index.js";
import { bg, dot, motionOf, title, video } from "./helpers.js";

/** A 20 second film: many moves in the second half, almost none in the first. */
function film(shape: "flat" | "late" | "early") {
  const scenes = [0, 1, 2, 3, 4].map((i) => {
    const busy = shape === "flat" ? 3 : shape === "late" ? (i >= 3 ? 8 : 1) : i <= 1 ? 8 : 1;
    return {
      id: `s${i}`,
      duration: 4,
      layers: [
        bg,
        title(`t${i}`, `Scene ${i}`),
        ...Array.from({ length: busy }, (_, k) => dot(`d${i}-${k}`, k, 0.3 + k * 0.35)),
      ],
    };
  });
  return video(scenes as never, { genre: "product-launch" });
}

describe("pacing", () => {
  it("measures the picture's energy against a target and mixes in loudness when there is a mix", () => {
    const motion = motionOf(film("late"));
    const c = pacingCurves(motion, "arc");
    expect(c?.motion.length).toBe(20);
    expect(c?.loudness).toEqual([]);
    const loud = Array.from({ length: 20 }, (_, i) => -30 + i);
    const withMix = pacingCurves(motion, "arc", loud);
    expect(withMix?.loudness.length).toBe(20);
    expect(withMix?.felt).not.toEqual(withMix?.motion);
  });

  it("calls a film that never changes gear flat", () => {
    const flat = lintPacing(motionOf(film("flat")), "steady");
    expect(flat.map((f) => f.rule)).toContain("pacing-flat");
    expect(flat[0]?.fix).toMatch(/quiet stretch/);
  });

  it("finds a peak in the wrong place", () => {
    const early = lintPacing(motionOf(film("early")), "build");
    const f = early.find((x) => x.rule === "pacing-peak-misplaced");
    expect(f?.message).toMatch(/peaks at/);
    expect(f?.fix).toMatch(/Move the biggest moment/);
    expect(lintPacing(motionOf(film("late")), "build").map((x) => x.rule)).not.toContain(
      "pacing-peak-misplaced",
    );
  });

  it("says nothing about short films", () => {
    const short = video([{ id: "a", duration: 3, layers: [bg, title("t", "Hi")] } as never]);
    expect(lintPacing(motionOf(short), "arc")).toEqual([]);
  });
});

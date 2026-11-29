import { describe, expect, it } from "vitest";
import {
  checkRubric,
  curveDistance,
  ENERGY_SHAPES,
  type EvalMetrics,
  maScore,
  RUBRIC,
  rubricTemplate,
  targetCurve,
} from "../src/index.js";

describe("rubric", () => {
  it("has ten dimensions with anchors for 4, 7 and 10", () => {
    expect(RUBRIC.length).toBe(10);
    for (const d of RUBRIC) {
      expect(d.anchors[4].length).toBeGreaterThan(20);
      expect(d.anchors[7].length).toBeGreaterThan(20);
      expect(d.anchors[10].length).toBeGreaterThan(20);
    }
  });

  it("an empty rubric lists every problem", () => {
    const check = checkRubric(rubricTemplate(), ["sheet.png"]);
    expect(check.ok).toBe(false);
    expect(check.problems.length).toBe(11);
  });

  it("scores under 9 must cite frames and say what was seen; all images must be viewed", () => {
    const t = rubricTemplate();
    for (const d of RUBRIC) t.scores[d.id] = { score: 9, frames: [], notes: "" };
    t.scores.motion = { score: 7, frames: [], notes: "" };
    t.viewed = ["sheet.png"];
    const check = checkRubric(t, ["sheet.png", "timeline.png"]);
    expect(check.problems.join("\n")).toContain(
      "motion: scored 7, so it must cite the frame numbers",
    );
    expect(check.problems.join("\n")).toContain("Image not opened: timeline.png");
    t.scores.motion = { score: 7, frames: [42], notes: "the arrive is abrupt at f42" };
    t.viewed = ["sheet.png", "timeline.png"];
    const done = checkRubric(t, ["sheet.png", "timeline.png"]);
    expect(done.ok).toBe(true);
    expect(done.average).toBeCloseTo(8.8, 5);
  });
});

const perfect: EvalMetrics = {
  checkErrors: 0,
  checkWarnings: 0,
  lintErrors: 0,
  lintWarnings: 0,
  readingMargin: 1.4,
  minContrast: 8,
  linearShare: 0,
  maxSimultaneous: 1,
  peakConcurrent: 2,
  concurrentLimit: 4,
  stillShare: 0.1,
  energyDistance: 0.2,
  lufsOff: 0.1,
  truePeakDb: -1.4,
  captionDriftMs: 20,
  cutOnBeatMs: 10,
  renderSecPerFilmSec: 1,
};

describe("MA Score", () => {
  it("a clean film scores near 100 and every defect lowers it", () => {
    const base = maScore(perfect).score;
    expect(base).toBeGreaterThan(95);
    expect(maScore({ ...perfect, lintErrors: 2 }).score).toBeLessThan(base - 10);
    expect(maScore({ ...perfect, minContrast: 3.4 }).score).toBeLessThan(base - 3);
    expect(maScore({ ...perfect, linearShare: 1 }).score).toBeLessThan(base - 4);
  });

  it("parts that do not apply are left out, not punished", () => {
    const silent = maScore({
      ...perfect,
      lufsOff: null,
      truePeakDb: null,
      captionDriftMs: null,
      cutOnBeatMs: null,
    });
    expect(silent.score).toBeGreaterThan(95);
    expect(silent.lines.filter((l) => l.score === null).length).toBe(3);
  });

  it("a true peak over the limit zeroes the loudness part", () => {
    const line = (m: EvalMetrics) => maScore(m).lines.find((l) => l.part === "loudness")?.score;
    expect(line({ ...perfect, truePeakDb: -0.2 })).toBe(0);
    expect(line(perfect)).toBe(1);
  });
});

describe("energy", () => {
  it("presets spread over the film and the distance is 0 for the same shape", () => {
    const target = targetCurve("build", 30, 30);
    expect(target.length).toBe(30);
    expect(target[29]).toBeGreaterThan(target[0] as number);
    expect(curveDistance(target, target)).toBeLessThan(0.05);
    expect(curveDistance(target, targetCurve("peak-early", 30, 30))).toBeGreaterThan(0.4);
    expect(Object.keys(ENERGY_SHAPES).sort()).toEqual([
      "arc",
      "build",
      "calm",
      "peak-early",
      "steady",
    ]);
  });

  it("explicit [seconds, level] points are read in seconds", () => {
    const t = targetCurve(
      [
        [0, 0],
        [10, 1],
      ],
      10,
      10,
    );
    expect(t[0]).toBeCloseTo(0.05, 5);
    expect(t[9]).toBeCloseTo(0.95, 5);
  });
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { maScore, TOLERANCES } from "@marketingagent/critique";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module shared with the runner
import { compareEntry, compareRun } from "../lib/ratchet.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baselineFile = `${root}baseline.json`;

const entry = (over: Record<string, unknown> = {}, metrics: Record<string, unknown> = {}) => ({
  score: 80,
  expectFailures: 0,
  metrics: {
    checkErrors: 0,
    checkWarnings: 0,
    lintErrors: 0,
    lintWarnings: 1,
    readingMargin: 1.2,
    minContrast: 6,
    energyDistance: 0.4,
    lufsOff: 0.1,
    captionDriftMs: null,
    cutOnBeatMs: 10,
    renderSecPerFilmSec: 2,
    ...metrics,
  },
  ...over,
});

describe("the ratchet", () => {
  it("accepts the same run and small noise", () => {
    expect(compareEntry(entry(), entry())).toEqual([]);
    expect(
      compareEntry(entry(), entry({ score: 79.4 }, { minContrast: 5.8, cutOnBeatMs: 15 })),
    ).toEqual([]);
  });

  it("fails on a lower score, a new finding, worse contrast or a missed expectation", () => {
    const names = (now: unknown) =>
      compareEntry(entry(), now).map((r: { metric: string }) => r.metric);
    expect(names(entry({ score: 78.5 }))).toEqual(["score"]);
    expect(names(entry({}, { lintWarnings: 2 }))).toEqual(["lintWarnings"]);
    expect(names(entry({}, { lintErrors: 1 }))).toEqual(["lintErrors"]);
    expect(names(entry({}, { minContrast: 5.5 }))).toEqual(["minContrast"]);
    expect(names(entry({}, { cutOnBeatMs: 25 }))).toEqual(["cutOnBeatMs"]);
    expect(names(entry({ expectFailures: 1 }))).toEqual(["expectFailures"]);
  });

  it("is not fooled by a slower machine, only by a much slower renderer", () => {
    expect(compareEntry(entry(), entry({}, { renderSecPerFilmSec: 4.5 }))).toEqual([]);
    expect(compareEntry(entry(), entry({}, { renderSecPerFilmSec: 9 })).length).toBe(1);
  });

  it("reports new briefs separately and improvements", () => {
    const out = compareRun({ a: entry() }, { a: entry({ score: 85 }), b: entry() });
    expect(out.regressions).toEqual([]);
    expect(out.fresh).toEqual(["b"]);
    expect(out.improved).toEqual([{ id: "a", was: 80, is: 85 }]);
  });

  it("documents tolerances that are not zero where noise is real", () => {
    expect(TOLERANCES.score).toBeGreaterThan(0);
    expect(TOLERANCES.lintErrors).toBe(0);
    expect(TOLERANCES.lintWarnings).toBe(0);
  });
});

describe("the committed baseline", () => {
  const briefs = readdirSync(`${root}briefs`).filter((f) => f.endsWith(".json")).length;

  it("has at least 40 briefs", () => {
    expect(briefs).toBeGreaterThanOrEqual(40);
  });

  it.skipIf(!existsSync(baselineFile))(
    "covers every brief and every score follows from its metrics",
    () => {
      const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
      const ids = Object.keys(baseline.briefs);
      expect(ids.length).toBe(briefs);
      for (const [id, e] of Object.entries(baseline.briefs) as [
        string,
        { score: number; metrics: never },
      ][]) {
        expect(maScore(e.metrics).score, `${id}: stored score matches its metrics`).toBeCloseTo(
          e.score,
          1,
        );
      }
    },
  );

  it("exists once the full eval has run (see pnpm eval --subset full)", () => {
    expect(existsSync(baselineFile)).toBe(true);
  });

  it.skipIf(!existsSync(`${root}results/latest.json`) || !existsSync(baselineFile))(
    "the latest run has not regressed",
    () => {
      const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
      const latest = JSON.parse(readFileSync(`${root}results/latest.json`, "utf8"));
      const { regressions } = compareRun(baseline.briefs, latest.results);
      expect(regressions).toEqual([]);
    },
  );
});

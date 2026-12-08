import { describe, expect, it } from "vitest";
import { lintTiming, type TimingInput } from "../src/index.js";

const words = [
  { start: 0.3, end: 0.7 },
  { start: 0.75, end: 1.2 },
  // a beat of 0.6 s, then the punchline line
  { start: 1.8, end: 2.1 },
  { start: 2.15, end: 2.6 },
];

const base = (over: Partial<TimingInput> = {}): TimingInput => ({
  timing: { beatBeforePunchline: 0.5, holdAfterPunchline: [0.6, 1], stingOnPunchline: true },
  fps: 30,
  duration: 6,
  hits: { "punchline-a": 2.6 },
  words,
  cuts: [{ time: 3.5, to: "tag" }],
  stung: new Set(["hit:punchline-a"]),
  ...over,
});

const rules = (input: TimingInput) => lintTiming(input).map((f) => f.rule);

describe("punchline timing", () => {
  it("passes a well timed joke", () => {
    expect(rules(base())).toEqual([]);
  });

  it("flags a punchline with no beat in front of it, from the voice lines", () => {
    const lines = [
      { id: "setup", start: 0.3, end: 1.2 },
      { id: "a", start: 1.35, end: 2.6 },
    ];
    const found = lintTiming(base({ lines })).find((f) => f.rule === "punchline-no-beat");
    expect(found?.details?.gap).toBeCloseTo(0.15, 2);
  });

  it("finds the line by its silence when there are no voice lines", () => {
    expect(
      rules(
        base({
          words: [
            { start: 0.3, end: 1.2 },
            { start: 1.8, end: 2.6 },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("flags a cut that arrives before the laugh has room", () => {
    const found = lintTiming(base({ cuts: [{ time: 2.9, to: "tag" }] })).filter(
      (f) => f.rule === "punchline-no-hold",
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("the cut to");
  });

  it("flags the next line starting too soon, and the end of the film", () => {
    expect(rules(base({ words: [...words, { start: 2.9, end: 3.2 }], cuts: [] }))).toContain(
      "punchline-no-hold",
    );
    expect(rules(base({ duration: 3, cuts: [] }))).toContain("punchline-no-hold");
  });

  it("flags a punchline with no sound on it, only when there is a plan", () => {
    expect(rules(base({ stung: new Set() }))).toContain("punchline-no-sting");
    expect(rules(base({ stung: undefined }))).not.toContain("punchline-no-sting");
    expect(
      rules(base({ timing: { holdAfterPunchline: [0.6, 1] }, stung: new Set() })),
    ).not.toContain("punchline-no-sting");
  });
});

describe("silence before a slam", () => {
  const level = (db: number) => ({ window: () => db, loudest: -10 });
  const input = (db: number): TimingInput => ({
    timing: { silenceBeforeHit: 0.3 },
    fps: 30,
    duration: 10,
    hits: { slam1: 4 },
    words: [],
    cuts: [],
    level: level(db),
  });

  it("passes when the window is far under the loudest second", () => {
    expect(rules(input(-40))).toEqual([]);
  });

  it("flags a hit that arrives on top of loud sound", () => {
    const found = lintTiming(input(-14));
    expect(found.map((f) => f.rule)).toEqual(["slam-no-silence"]);
    expect(found[0]?.details?.limit).toBe(-28);
  });

  it("does nothing without a mix", () => {
    expect(rules({ ...input(-5), level: undefined })).toEqual([]);
  });

  it("leaves punchlines and the logo mark alone", () => {
    expect(rules({ ...input(-5), hits: { logo: 4 } })).toEqual([]);
  });
});

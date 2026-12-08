import { describe, expect, it } from "vitest";
import { mixLevel } from "../src/audio.js";
import { punchlineHits, punchlineTiming, timePunchlines } from "../src/voice-timing.js";

const lines = [
  { id: "a", text: "One." },
  { id: "b", text: "Two.", pauseAfter: 1.2 },
  { id: "c", text: "Three.", punchline: true },
  { id: "d", text: "Four." },
];

describe("punchline timing", () => {
  const timing = punchlineTiming({ beatBeforePunchline: 0.5, holdAfterPunchline: [0.6, 1] });

  it("reads a genre's numbers, with the hold in the middle of its range", () => {
    expect(timing).toEqual({ beat: 0.5, hold: 0.8 });
    expect(punchlineTiming({})).toBeUndefined();
  });

  it("puts a beat before the punchline and a hold behind it", () => {
    const out = timePunchlines(
      [
        { id: "a", text: "One." },
        { id: "c", text: "Three.", punchline: true },
      ],
      timing as { beat: number; hold: number },
      0.3,
    );
    expect(out[0]?.pauseAfter).toBe(0.5);
    expect(out[1]?.pauseAfter).toBe(0.8);
  });

  it("never shortens a pause the author wrote", () => {
    const out = timePunchlines(lines, timing as { beat: number; hold: number }, 0.3);
    expect(out[1]?.pauseAfter).toBe(1.2);
    expect(out[0]?.pauseAfter).toBeUndefined();
    expect(out[3]?.pauseAfter).toBeUndefined();
  });

  it("does not change the lines it was given", () => {
    timePunchlines(lines, timing as { beat: number; hold: number }, 0.3);
    expect(lines[1]?.pauseAfter).toBe(1.2);
    expect(lines[0]).not.toHaveProperty("pauseAfter");
  });

  it("names a hit where the punchline ends", () => {
    expect(
      punchlineHits(lines, [
        { id: "a", start: 0, end: 1 },
        { id: "c", start: 3, end: 4.5004 },
      ]),
    ).toEqual({ "punchline-c": 4.5 });
  });
});

describe("mixLevel", () => {
  const stdout = (levels: number[]) =>
    levels
      .map(
        (v, i) =>
          `frame:${i} pts:${i * 400} pts_time:${i * 0.05}\nlavfi.astats.Overall.RMS_level=${v}`,
      )
      .join("\n");

  it("reads a level in a window and the loudest second", async () => {
    const quiet = Array(20).fill(-60);
    const loud = Array(20).fill(-12);
    const runner = async () => ({ stdout: stdout([...loud, ...quiet]), stderr: "", exitCode: 0 });
    const level = await mixLevel(import.meta.filename, { runner: runner as never });
    expect(level?.window(0, 1)).toBeCloseTo(-12, 0);
    expect(level?.window(1, 2)).toBeCloseTo(-60, 0);
    expect(level?.loudest).toBeCloseTo(-12, 0);
  });

  it("is undefined when the file is missing", async () => {
    expect(await mixLevel("/no/such/file.wav", {})).toBeUndefined();
  });
});

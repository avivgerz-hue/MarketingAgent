import { describe, expect, it } from "vitest";
import { captionCues, parseSelection, planCut, type Transcript, toSrt } from "../src/cutlist.js";

/** "Um, hello there. (long pause) we ship today." with a stray sound in the pause. */
const transcript: Transcript = {
  version: 1,
  duration: 12,
  words: [
    { id: "w1", text: "Um,", start: 0.5, end: 0.9, filler: true },
    { id: "w2", text: "hello", start: 1.2, end: 1.6 },
    { id: "w3", text: "there.", start: 1.65, end: 2.0 },
    { id: "w4", text: "we", start: 6.0, end: 6.2 },
    { id: "w5", text: "ship", start: 6.25, end: 6.6 },
    { id: "w6", text: "today.", start: 6.65, end: 7.2 },
  ],
  lines: [
    { id: "L1", start: 0.5, end: 0.9, first: 1, last: 1, text: "Um," },
    { id: "L2", start: 1.2, end: 2.0, first: 2, last: 3, text: "hello there." },
    { id: "L3", start: 6.0, end: 7.2, first: 4, last: 6, text: "we ship today." },
  ],
  sounds: [{ id: "s1", start: 3.5, end: 4.0 }],
};
const base = { maxPause: 0.5, pad: 0.1, fps: 30 };

describe("parseSelection", () => {
  it("reads lines, words, sounds and ranges in the order written", () => {
    expect(parseSelection("L3, w2-w3,s1", transcript)).toEqual({
      words: [3, 4, 5, 1, 2],
      sounds: new Set(["s1"]),
    });
    expect(parseSelection("L1-L2", transcript).words).toEqual([0, 1, 2]);
  });
  it("says what is wrong", () => {
    expect(() => parseSelection("L9", transcript)).toThrow(/no line L9/);
    expect(() => parseSelection("w7", transcript)).toThrow(/no word w7/);
    expect(() => parseSelection("s2", transcript)).toThrow(/no sound s2/);
    expect(() => parseSelection("hello", transcript)).toThrow(/not a line/);
    expect(() => parseSelection("L3-L1", transcript)).toThrow(/backwards/);
  });
});

describe("planCut", () => {
  it("drops fillers and shortens the long pause to the air around the words", () => {
    const plan = planCut(transcript, { ...base, fillers: true });
    expect(plan.pieces).toHaveLength(2);
    expect(plan.droppedWords).toBe(1);
    expect(plan.words.map((w) => w.text)).toEqual(["hello", "there.", "we", "ship", "today."]);
    // The second piece starts where the first ends, and its words moved with it.
    const [a, b] = plan.pieces;
    expect(b?.at).toBeCloseTo((a?.end ?? 0) - (a?.start ?? 0), 2);
    expect(plan.words[2]?.start).toBeGreaterThanOrEqual(b?.at ?? 0);
    expect(plan.seconds).toBeLessThan(2.6);
  });

  it("never lets the air reach into a removed word", () => {
    const plan = planCut(transcript, { ...base, pad: 0.25, drop: "w1" });
    expect(plan.pieces[0]?.start).toBeGreaterThanOrEqual(0.9 - 1 / 30);
  });

  it("puts highlights in the order asked for", () => {
    const plan = planCut(transcript, { ...base, keep: "L3,L2" });
    expect(plan.words.map((w) => w.text)).toEqual(["we", "ship", "today.", "hello", "there."]);
    expect(plan.pieces[0]?.start).toBeGreaterThan(plan.pieces[1]?.start ?? 99);
  });

  it("splits for a change of framing without repeating a frame", () => {
    const plan = planCut(transcript, { ...base, keep: "L3", splitBefore: new Set([4]) });
    expect(plan.pieces).toHaveLength(2);
    expect(plan.pieces[1]?.start).toBeGreaterThanOrEqual(plan.pieces[0]?.end ?? 99);
  });

  it("cuts on the frame grid", () => {
    for (const piece of planCut(transcript, base).pieces) {
      expect(piece.start * 30).toBeCloseTo(Math.round(piece.start * 30), 1);
      expect(piece.end * 30).toBeCloseTo(Math.round(piece.end * 30), 1);
    }
  });

  it("refuses an edit with nothing in it", () => {
    expect(() => planCut(transcript, { ...base, keep: "L1", fillers: true })).toThrow(/Nothing/);
  });
});

describe("captions", () => {
  const words = planCut(transcript, { ...base, fillers: true }).words;
  it("breaks at sentences and keeps rows within their width", () => {
    const cues = captionCues(words, 8);
    expect(cues.map((c) => c.rows.map((r) => r.map((w) => w.text).join(" ")))).toEqual([
      ["hello", "there."],
      ["we ship", "today."],
    ]);
    expect(cues[0]?.end).toBeLessThanOrEqual(cues[1]?.start ?? 0);
  });
  it("writes SubRip times", () => {
    expect(toSrt(captionCues(words, 34))).toMatch(
      /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\nhello there\.\n/,
    );
  });
});

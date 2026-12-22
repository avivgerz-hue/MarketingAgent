import { describe, expect, it } from "vitest";
import { keepSpans, parseSilences, tightenFilter } from "../src/tighten.js";

const LOG = `
[silencedetect @ 0x1] silence_start: 0
[silencedetect @ 0x1] silence_end: 1.5 | silence_duration: 1.5
[silencedetect @ 0x1] silence_start: 4
[silencedetect @ 0x1] silence_end: 6 | silence_duration: 2
[silencedetect @ 0x1] silence_start: 9
`;

describe("tighten", () => {
  it("reads the silences, closing one that runs to the end", () => {
    expect(parseSilences(LOG, 10)).toEqual([
      { start: 0, end: 1.5 },
      { start: 4, end: 6 },
      { start: 9, end: 10 },
    ]);
    expect(parseSilences("silence_start: -0.01\nsilence_end: 1", 5)).toEqual([
      { start: 0, end: 1 },
    ]);
  });
  it("keeps the speech with air on the sides that touch it", () => {
    expect(keepSpans(parseSilences(LOG, 10), 10, 0.1)).toEqual([
      { start: 1.4, end: 4.1 },
      { start: 5.9, end: 9.1 },
    ]);
  });
  it("keeps everything when nothing is silent, and nothing when all of it is", () => {
    expect(keepSpans([], 3, 0.1)).toEqual([{ start: 0, end: 3 }]);
    expect(keepSpans([{ start: 0, end: 3 }], 3, 0.1)).toEqual([]);
  });
  it("builds a graph that joins the pieces", () => {
    const keep = [
      { start: 0, end: 1 },
      { start: 2, end: 3 },
    ];
    const video = tightenFilter(keep, { video: true, vertical: true, loudness: -14 });
    expect(video).toContain("concat=n=2:v=1:a=1[vj][aj]");
    expect(video).toContain("scale=1080:1920");
    expect(video).toContain("loudnorm=I=-14");
    const audio = tightenFilter(keep, { video: false, vertical: false });
    expect(audio).toContain("concat=n=2:v=0:a=1[aj]");
    expect(audio).not.toContain("[0:v]");
    expect(audio).not.toContain("loudnorm");
  });
});

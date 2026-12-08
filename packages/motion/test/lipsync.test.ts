import { describe, expect, it } from "vitest";
import { lipSync, lipSyncError, type PhonemeSpan, visemeAt, visemeOf } from "../src/index.js";

/** "Hello there": roughly how Kokoro times it, 25 ms frames. */
const phonemes: PhonemeSpan[] = [
  { p: "h", start: 0.2, end: 0.275 },
  { p: "ə", start: 0.275, end: 0.325 },
  { p: "l", start: 0.325, end: 0.4 },
  { p: "o", start: 0.4, end: 0.6 },
  { p: " ", start: 0.6, end: 0.65 },
  { p: "ð", start: 0.65, end: 0.7 },
  { p: "ɛ", start: 0.7, end: 0.8 },
  { p: "ɹ", start: 0.8, end: 0.9 },
  { p: "m", start: 1.0, end: 1.1 },
];

describe("visemeOf", () => {
  it("maps lip closures, teeth on lip, rounded and open vowels", () => {
    expect(visemeOf("m")).toBe("mbp");
    expect(visemeOf("b")).toBe("mbp");
    expect(visemeOf("f")).toBe("fv");
    expect(visemeOf("o")).toBe("o");
    expect(visemeOf("ɑ")).toBe("a");
    expect(visemeOf("i")).toBe("i");
    expect(visemeOf(" ")).toBe("rest");
  });

  it("ignores stress and length marks", () => {
    expect(visemeOf("ˈ")).toBeUndefined();
    expect(visemeOf("ː")).toBeUndefined();
  });
});

describe("lipSync", () => {
  const options = { fps: 30 };

  it("puts every key on a frame", () => {
    for (const key of lipSync(phonemes, options)) {
      const frames = key.t * 30;
      expect(Math.abs(frames - Math.round(frames))).toBeLessThan(1e-6);
    }
  });

  it("moves the mouth before the sound", () => {
    const keys = lipSync(phonemes, options);
    const lead = keys.filter((k) => k.t < k.source);
    expect(lead.length).toBeGreaterThan(keys.length / 2);
  });

  it("shows the lip closure for the m", () => {
    const keys = lipSync(phonemes, options);
    expect(visemeAt(keys, 1.0)).toBe("mbp");
  });

  it("keeps mean error under one frame against the phoneme times", () => {
    const error = lipSyncError(lipSync(phonemes, options), options);
    expect(error.meanFrames).toBeLessThan(1);
  });

  it("never shows a shape for less than two frames, apart from closures", () => {
    const quick: PhonemeSpan[] = [
      { p: "a", start: 0, end: 0.2 },
      { p: "e", start: 0.2, end: 0.225 },
      { p: "a", start: 0.225, end: 0.4 },
    ];
    const keys = lipSync(quick, options);
    for (let i = 1; i < keys.length; i += 1) {
      expect(
        (keys[i] as { t: number }).t - (keys[i - 1] as { t: number }).t,
      ).toBeGreaterThanOrEqual(2 / 30 - 1e-9);
    }
  });

  it("is deterministic", () => {
    expect(lipSync(phonemes, options)).toEqual(lipSync(phonemes, options));
  });
});

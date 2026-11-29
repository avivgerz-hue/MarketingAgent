import { describe, expect, it } from "vitest";
import { isNarrated, narratedHoldSec } from "../src/index.js";

const words = [
  { text: "Meet", start: 3.5, end: 3.8 },
  { text: "Tessera.", start: 3.85, end: 4.4 },
  { text: "Forty", start: 8, end: 8.3 },
];

describe("isNarrated", () => {
  it("recognizes text that the voice says while it is on screen", () => {
    expect(isNarrated("Meet **Tessera**.", words, 3.6, 5.6)).toBe(true);
  });
  it("does not count words spoken elsewhere", () => {
    expect(isNarrated("Meet Tessera", words, 10, 12)).toBe(false);
  });
  it("needs most of the words, in order", () => {
    expect(isNarrated("Tessera Meet", words, 3.6, 5.6)).toBe(false);
    expect(isNarrated("Meet Tessera today", words, 3.6, 5.6)).toBe(false);
  });
  it("is false with no voice", () => {
    expect(isNarrated("Meet", undefined, 0, 3)).toBe(false);
  });
  it("needs less hold than reading twice", () => {
    expect(narratedHoldSec(3)).toBeCloseTo(1.21, 1);
    expect(narratedHoldSec(1)).toBe(0.9);
  });
});

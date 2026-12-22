import { contrastRatio, listBuiltInPacks, resolveStyle } from "@marketingagent/scenes";
import { describe, expect, it } from "vitest";
import { assPath, overlayAss, overlayColors } from "../src/overlay.js";

describe("overlayColors", () => {
  it.each(listBuiltInPacks())("reads over footage in %s", (id) => {
    const colors = overlayColors(resolveStyle(id));
    expect(contrastRatio(colors.text, colors.plate)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(colors.highlight, colors.plate)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("assPath", () => {
  it("turns font outlines (y up) into drawing commands (y down) with cubic curves", () => {
    expect(assPath("M0 0L10 0Q10 9 4 9Z", 100, 200)).toBe(
      "m 100 200 l 110 200 b 110 194 108 191 104 191",
    );
  });
});

describe("overlayAss", () => {
  const cues = [
    {
      start: 0,
      end: 1,
      rows: [
        [
          { text: "Hello", start: 0, end: 0.4, piece: 0 },
          { text: "there", start: 0.5, end: 0.9, piece: 0 },
        ],
      ],
    },
  ];
  const options = {
    style: resolveStyle("swiss-minimal"),
    canvas: { width: 1080, height: 1920 },
    cues,
    seconds: 5,
  };
  it("draws a plate, every word, and each word lit in turn, the same way twice", () => {
    const ass = overlayAss(options);
    const events = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    expect(events).toHaveLength(1 + 2 + 2);
    expect(events.filter((e) => e.startsWith("Dialogue: 2"))).toHaveLength(2);
    expect(overlayAss(options)).toBe(ass);
  });
  it("adds a name plate only when asked", () => {
    const ass = overlayAss({ ...options, cues: [], namePlate: { title: "Sam", subtitle: "Lead" } });
    expect(ass.split("\n").filter((l) => l.startsWith("Dialogue:"))).toHaveLength(4);
  });
});

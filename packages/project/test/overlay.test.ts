import { contrastRatio, listBuiltInPacks, resolveStyle } from "@marketingagent/scenes";
import { describe, expect, it } from "vitest";
import {
  framePath,
  overlayBox,
  overlayColors,
  overlayFrames,
  overlayShapes,
  paintShapes,
} from "../src/overlay.js";

describe("overlayColors", () => {
  it.each(listBuiltInPacks())("reads over footage in %s", (id) => {
    const colors = overlayColors(resolveStyle(id));
    expect(contrastRatio(colors.text, colors.plate)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(colors.highlight, colors.plate)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("framePath", () => {
  it("turns font outlines (y up) into frame coordinates (y down)", () => {
    expect(framePath("M0 0L10 0Q10 9 4 9Z", 100, 200)).toBe("M100 200L110 200Q110 191 104 191Z");
  });
});

describe("overlayShapes", () => {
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
    const shapes = overlayShapes(options);
    expect(shapes.map((s) => s.layer)).toEqual([0, 1, 1, 2, 2]);
    expect(overlayShapes(options)).toEqual(shapes);
  });
  it("adds a name plate only when asked", () => {
    const shapes = overlayShapes({
      ...options,
      cues: [],
      namePlate: { title: "Sam", subtitle: "Lead" },
    });
    expect(shapes).toHaveLength(4);
  });
  it("changes picture only when what is on screen changes", () => {
    const frames = overlayFrames(overlayShapes(options), 10, 1.2);
    expect(frames).toHaveLength(12);
    expect(frames[1]).toBe(frames[0]);
    expect(frames[5]).not.toBe(frames[4]);
    expect(frames[11]).toHaveLength(0);
  });
  it("paints only the part of the frame that is used, with the plate behind the words", () => {
    const shapes = overlayShapes(options);
    const box = overlayBox(shapes, options.canvas);
    expect([box.x % 2, box.y % 2, box.width % 2, box.height % 2]).toEqual([0, 0, 0, 0]);
    expect(box.height).toBeLessThan(options.canvas.height / 4);
    const painted = paintShapes(overlayFrames(shapes, 10, 1)[0] ?? [], box);
    const alpha = (x: number, y: number) => painted.data[(y * box.width + x) * 4 + 3];
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(box.width >> 1, 2)).toBeGreaterThan(150);
    expect(painted.data).toContain(255);
  });
});

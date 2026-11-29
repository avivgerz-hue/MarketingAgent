import { compileFilm } from "@marketingagent/compiler";
import type { VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { dropHiddenWords } from "../src/index.js";

const video: VideoJson = {
  schema: 1,
  meta: { id: "hidden", fps: 30, aspects: ["9:16"], seed: 1 },
  style: { pack: "swiss-minimal" },
  scenes: [
    {
      id: "s",
      duration: 6,
      layers: [
        { id: "bg", component: "background", props: {} },
        {
          id: "early",
          component: "title",
          props: { text: "First", fit: "shrink" },
          layout: { box: { col: 2, span: 10, row: 3, rows: 2 } },
          in: { preset: "rise", unit: "lines", at: 0.1, duration: 0.5 },
        },
        {
          id: "late",
          component: "title",
          props: { text: "Later", fit: "shrink" },
          layout: { box: { col: 2, span: 10, row: 7, rows: 2 } },
          in: { preset: "rise", unit: "lines", at: 3, duration: 0.5 },
        },
      ],
    },
  ],
} as VideoJson;

const film = compileFilm({
  video,
  aspect: "9:16",
  shortSide: 540,
  fps: 30,
  readAsset: () => new Uint8Array(),
});
const finding = (word: string, timeSec: number) => ({
  section: "layout" as const,
  severity: "warning" as const,
  code: "outside_safe_zone",
  message: `<span> "${word}" is outside the safe area: TikTok (bottom edge).`,
  timeSec,
});

describe("dropHiddenWords", () => {
  it("ignores a word of a layer that has not arrived, keeps it once it is in", () => {
    const report = {
      ok: true,
      errors: [],
      warnings: [finding("Later", 1), finding("Later", 4), finding("First", 1)],
    };
    const out = dropHiddenWords(report, film);
    expect(out.warnings.map((w) => `${w.message.match(/"(.+?)"/)?.[1]}@${w.timeSec}`)).toEqual([
      "Later@4",
      "First@1",
    ]);
  });

  it("leaves findings of other codes alone", () => {
    const report = {
      ok: false,
      errors: [{ ...finding("Later", 1), code: "text_box_overflow" }],
      warnings: [],
    };
    expect(dropHiddenWords(report, film).errors).toHaveLength(1);
  });
});

import type { VideoJson } from "@marketingagent/schema";

export const noAssets = (path: string): Uint8Array => {
  throw new Error(`no such file: ${path}`);
};

const bg = { id: "bg", component: "background" as const, props: {} };

/** Three scenes, a push and a wipe between them. Fits all three aspects. */
export function film(overrides: { textB?: string } = {}): VideoJson {
  const headline = (text: string) => ({
    id: "headline",
    component: "title" as const,
    props: { text, fit: "shrink" as const },
    layout: {
      box: { col: 1, span: 12, row: 3, rows: 8 },
      valign: "center" as const,
      at: { "9:16": { box: { row: 4, rows: 6 } }, "1:1": { box: { row: 3, rows: 7 } } },
    },
    in: { preset: "rise" as const, unit: "words" as const, at: 0.2 },
  });
  return {
    schema: 1,
    meta: { id: "fixture", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 3 },
    style: { pack: "swiss-minimal" },
    markers: { tempo: { bpm: 120 }, hits: { drop: 2 } },
    scenes: [
      {
        id: "one",
        duration: 3.2,
        layers: [bg, headline("One idea.")],
        transitionOut: { type: "push", direction: "left", duration: 0.5 },
      },
      {
        id: "two",
        duration: 3.2,
        layers: [bg, headline(overrides.textB ?? "Then **another**.")],
        transitionOut: { type: "wipe", direction: "right", duration: 0.4 },
      },
      { id: "three", duration: 3.2, layers: [bg, headline("The point.")] },
    ],
  };
}

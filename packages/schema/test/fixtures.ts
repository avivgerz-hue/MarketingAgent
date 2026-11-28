import type { VideoJson } from "../src/index.js";

/** A small, valid film used across tests. */
export function sampleVideo(): VideoJson {
  return {
    schema: 1,
    meta: { id: "sample", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 7 },
    style: { pack: "editorial-warm" },
    markers: {
      tempo: { bpm: 120, offset: 0 },
      words: [
        { text: "Make", start: 0.2, end: 0.5 },
        { text: "it", start: 0.5, end: 0.7 },
        { text: "move", start: 0.7, end: 1.2 },
      ],
      hits: { drop: 3 },
    },
    scenes: [
      {
        id: "hook",
        duration: 3,
        layers: [
          { id: "bg", component: "background", props: {} },
          {
            id: "headline",
            component: "title",
            props: { text: "Make it **move**" },
            layout: { box: { col: 2, span: 10, row: 4, rows: 5 } },
            in: { preset: "rise", unit: "words", stagger: 0.08 },
          },
        ],
        transitionOut: { type: "push", direction: "left", duration: 0.5 },
      },
      {
        id: "proof",
        duration: 3,
        layers: [
          { id: "bg", component: "background", props: {} },
          { id: "line", component: "text", props: { text: "Pure functions of time." } },
        ],
      },
    ],
  };
}

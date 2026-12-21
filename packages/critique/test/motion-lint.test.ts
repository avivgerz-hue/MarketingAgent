import { describe, expect, it } from "vitest";
import { DEFAULT_PACE, lintMotion } from "../src/index.js";
import { bg, dot, motionOf, title, video } from "./helpers.js";

const rules = (v: ReturnType<typeof video>, opts = {}) =>
  lintMotion(motionOf(v), opts).map((f) => f.rule);

const clean = video([
  {
    id: "a",
    duration: 3.2,
    layers: [
      bg,
      title("head", "One clear idea", { at: 0.1 }),
      title("sub", "Said once.", { row: 8, rows: 2, at: 0.6 }),
    ],
  },
]);

describe("motion lint", () => {
  it("passes a plain, eased, staggered scene", () => {
    expect(lintMotion(motionOf(clean))).toEqual([]);
  });

  it("simultaneous-starts: names the scene, the frame and the fix", () => {
    const v = video([
      {
        id: "pile",
        duration: 3,
        layers: [bg, ...[0, 1, 2, 3, 4].map((i) => dot(`d${i}`, i, 0.5))],
      },
    ]);
    const found = lintMotion(motionOf(v)).find((f) => f.rule === "simultaneous-starts");
    expect(found).toBeDefined();
    expect(found?.scene).toBe("pile");
    expect(found?.frame).toBe(15);
    expect(found?.message).toContain("frame 15");
    expect(found?.fix).toMatch(/stagger|in\.at/);
  });

  it("simultaneous-starts: spread starts are fine", () => {
    const v = video([
      {
        id: "ok",
        duration: 3,
        layers: [bg, ...[0, 1, 2, 3, 4].map((i) => dot(`d${i}`, i, 0.5 + i * 0.1))],
      },
    ]);
    expect(rules(v)).not.toContain("simultaneous-starts");
  });

  it("linear-easing: constant speed on a rise is flagged, an ambient push is not", () => {
    const linear = (id: string, at: number) =>
      title(id, "Go", {
        at,
        extra: { in: { preset: "rise", unit: "lines", at, duration: 0.6, ease: "drift" } } as never,
      });
    const v = video([
      { id: "lin", duration: 4, layers: [bg, linear("a", 0.1), linear("b", 0.5), linear("c", 1)] },
    ]);
    const found = lintMotion(motionOf(v)).filter((f) => f.rule === "linear-easing");
    expect(found.length).toBe(3);
    expect(found[0]?.severity).toBe("error");
    expect(found[0]?.layer).toBe("a");
    expect(rules(clean)).not.toContain("linear-easing");
  });

  it("dead-air: a still stretch is reported, a deliberate hold is not", () => {
    const still = video(
      [{ id: "wait", duration: 9, layers: [bg, title("head", "Wait for it", { at: 0.1 })] }],
      { genre: "product-launch" },
    );
    const found = lintMotion(motionOf(still), {
      pace: { ...DEFAULT_PACE, deadAirSeconds: 2.6 },
    }).find((f) => f.rule === "dead-air");
    expect(found?.severity).toBe("error");
    expect(found?.scene).toBe("wait");
    expect(found?.fix).toContain('"hold": true');
    const held = video([
      {
        id: "wait",
        duration: 9,
        hold: true,
        layers: [bg, title("head", "Wait for it", { at: 0.1 })],
      },
    ]);
    expect(lintMotion(motionOf(held)).map((f) => f.rule)).not.toContain("dead-air");
  });

  it("nothing-new: a feed film that stops giving is reported, a steady stream is not", () => {
    const pace = { ...DEFAULT_PACE, freshSeconds: 3.5 };
    const stalled = video([
      { id: "stall", duration: 7, layers: [bg, title("head", "Wait for it", { at: 0.1 })] },
    ]);
    const found = lintMotion(motionOf(stalled), { pace }).find((f) => f.rule === "nothing-new");
    expect(found?.scene).toBe("stall");
    expect(found?.severity).toBe("warning");
    const fed = video([
      {
        id: "fed",
        duration: 7,
        layers: [
          bg,
          title("a", "First", { at: 0.1 }),
          title("b", "Then", { row: 6, rows: 2, at: 2.6 }),
          title("c", "Last", { row: 9, rows: 2, at: 4.8 }),
        ],
      },
    ]);
    expect(lintMotion(motionOf(fed), { pace }).map((f) => f.rule)).not.toContain("nothing-new");
    // Without a freshness limit (a genre that is not watched in a feed) the rule stays quiet.
    expect(rules(stalled)).not.toContain("nothing-new");
  });

  it("too-busy: counts things, not pieces: a group of tiles is one", () => {
    const tiles = video([
      {
        id: "t",
        duration: 3,
        layers: [bg, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => dot(`t${i}`, i, 0.5 + i * 0.05))],
      },
    ]);
    expect(rules(tiles)).not.toContain("too-busy");
    const mixed = video([
      {
        id: "busy",
        duration: 3,
        layers: [
          bg,
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
            i % 2 === 0
              ? title(`x${i}`, "Word", {
                  row: 1 + i,
                  rows: 1,
                  at: 0.5 + i * 0.03,
                  extra: {
                    in: {
                      preset: i % 4 === 0 ? "slide" : "rise",
                      at: 0.5 + i * 0.03,
                      duration: 0.7,
                    },
                  } as never,
                })
              : ({
                  id: `y${i}`,
                  component: "icon",
                  props: { name: "star" },
                  layout: { box: { col: 1 + i, span: 1, row: 1 + i, rows: 1 } },
                  in: { preset: i % 3 === 0 ? "wipe" : "grow", at: 0.5 + i * 0.03, duration: 0.7 },
                } as never),
          ),
        ],
      },
    ]);
    expect(rules(mixed)).toContain("too-busy");
  });

  it("missing-exit: text that was read and never leaves while more arrives", () => {
    const stack = (id: string, at: number, row: number) =>
      title(id, "These are five whole words", {
        at,
        row,
        rows: 2,
        extra: { in: { preset: "rise", unit: "lines", at, duration: 0.5 } } as never,
      });
    const v = video([
      {
        id: "pile",
        duration: 12,
        layers: [bg, stack("one", 0.1, 1), stack("two", 4, 4), stack("three", 8, 7)],
      },
      { id: "next", duration: 3, layers: [bg, title("end", "Done", { at: 0.1 })] },
    ]);
    const found = lintMotion(motionOf(v)).find((f) => f.rule === "missing-exit");
    expect(found?.scene).toBe("pile");
    expect(found?.fix).toContain('"out"');
  });

  it("overlapping-tweens: found without rendering, with the layer and the property", () => {
    const l = {
      id: "pulse",
      component: "shape",
      props: { shape: "circle", fill: "accent" },
      layout: { box: { col: 5, span: 2, row: 5, rows: 2 } },
      in: { preset: "pop", at: 0.2, duration: 0.8 },
      during: [{ preset: "bump", at: 0.5, duration: 0.5 }],
    } as never;
    const v = video([{ id: "clash", duration: 3, layers: [bg, l] }]);
    const found = lintMotion(motionOf(v)).find((f) => f.rule === "overlapping-tweens");
    expect(found?.severity).toBe("error");
    expect(found?.layer).toBe("pulse");
    expect(found?.message).toContain('"scale"');
    expect(found?.scene).toBe("clash");
  });

  it("direction-inconsistency: opposite slides in one scene", () => {
    const slide = (id: string, direction: "left" | "right", row: number) =>
      title(id, "Slide", {
        row,
        rows: 2,
        extra: {
          in: { preset: "slide", direction, unit: "block", at: 0.3, duration: 0.6 },
        } as never,
      });
    const v = video([
      { id: "d", duration: 3, layers: [bg, slide("a", "left", 1), slide("b", "right", 6)] },
    ]);
    expect(rules(v)).toContain("direction-inconsistency");
  });

  it("focal-conflict: two headlines sliding in together", () => {
    const slide = (id: string, row: number, at: number) =>
      title(id, `Big ${id}`, {
        row,
        rows: 4,
        at,
        extra: {
          in: { preset: "slide", direction: "left", unit: "block", at, duration: 0.7 },
        } as never,
      });
    // Lead and follow (R1) would stagger them; with it off the critic must still catch the pair.
    const v = video([
      {
        id: "f",
        duration: 3,
        choreography: { follow: false },
        layers: [bg, slide("one", 1, 0.3), slide("two", 7, 0.35)],
      },
    ]);
    const found = lintMotion(motionOf(v)).find((f) => f.rule === "focal-conflict");
    expect(found?.message).toContain("one");
    expect(found?.message).toContain("two");
    // With the pack's lead and follow on, the same scene is sequenced and the finding is gone.
    const followed = video([
      { id: "f", duration: 3, layers: [bg, slide("one", 1, 0.3), slide("two", 7, 0.35)] },
    ]);
    expect(rules(followed)).not.toContain("focal-conflict");
    const sequenced = video([
      { id: "f", duration: 3, layers: [bg, slide("one", 1, 0.3), slide("two", 7, 1.4)] },
    ]);
    expect(rules(sequenced)).not.toContain("focal-conflict");
  });

  it("focal-conflict: two masked rises are a quiet reveal, not a conflict", () => {
    const v = video([
      {
        id: "f",
        duration: 3,
        layers: [
          bg,
          title("one", "Big one", { row: 1, rows: 4, at: 0.3 }),
          title("two", "Big two", { row: 7, rows: 4, at: 0.35 }),
        ],
      },
    ]);
    expect(rules(v)).not.toContain("focal-conflict");
  });

  it("off-beat-cut: only for genres that cut on the beat, with music", () => {
    const v = video(
      [
        { id: "a", duration: 3.07, layers: [bg, title("h", "A", { at: 0.1 })] },
        { id: "b", duration: 3.07, layers: [bg, title("h", "B", { at: 0.1 })] },
      ],
      { markers: { tempo: { bpm: 120 } } },
    );
    const m = motionOf(v);
    const on = lintMotion(m, { pace: { ...DEFAULT_PACE, cutsOnBeat: true }, hasMusic: true });
    const hit = on.find((f) => f.rule === "off-beat-cut");
    expect(hit?.scene).toBe("b");
    expect(hit?.fix).toContain("snap");
    expect(
      lintMotion(m, { pace: { ...DEFAULT_PACE, cutsOnBeat: false } }).map((f) => f.rule),
    ).not.toContain("off-beat-cut");
  });

  it("energy-curve-mismatch: a film that front loads everything against a build", () => {
    const layers = [
      bg,
      ...[0, 1, 2, 3].map((i) =>
        title(`h${i}`, "Word", { row: 1 + i * 2, rows: 2, at: 0.2 + i * 0.5 }),
      ),
    ];
    const v = video([{ id: "all", duration: 20, hold: true, layers }]);
    const m = motionOf(v);
    const hit = lintMotion(m, { energyTarget: "build" }).find(
      (f) => f.rule === "energy-curve-mismatch",
    );
    expect(hit).toBeDefined();
    expect(hit?.message).toContain("scene");
    expect(lintMotion(m, { energyTarget: undefined }).map((f) => f.rule)).not.toContain(
      "energy-curve-mismatch",
    );
  });
});

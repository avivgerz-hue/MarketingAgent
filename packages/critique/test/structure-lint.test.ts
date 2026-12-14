import { describe, expect, it } from "vitest";
import { lintStructure } from "../src/index.js";
import { bg, compile, dot, motionOf, title, video } from "./helpers.js";

const lint = (v: ReturnType<typeof video>, opts = {}) => {
  const film = compile(v);
  return lintStructure(film, motionOf(v), opts);
};
const find = (found: ReturnType<typeof lint>, rule: string) => found.find((f) => f.rule === rule);

describe("structure lint", () => {
  it("wall-of-text: a paragraph is reported with its scene and layer", () => {
    const text = "word ".repeat(30).trim();
    const v = video([
      {
        id: "wall",
        duration: 8,
        layers: [
          bg,
          title("para", text, {
            rows: 6,
            extra: { props: { text, role: "body", fit: "shrink" } } as never,
          }),
        ],
      },
    ]);
    const f = find(lint(v), "wall-of-text");
    expect(f?.scene).toBe("wall");
    expect(f?.layer).toBe("para");
    expect(f?.fix).toContain("one idea");
  });

  it("scene-too-short: one short scene, but a run of three is a rapid cut", () => {
    const s = (id: string, d: number) => ({
      id,
      duration: d,
      layers: [bg, title("h", "Go", { at: 0.05 })],
    });
    expect(find(lint(video([s("a", 3), s("b", 0.8), s("c", 3)])), "scene-too-short")?.scene).toBe(
      "b",
    );
    expect(
      find(lint(video([s("a", 3), s("b", 0.8), s("c", 0.8), s("d", 0.8)])), "scene-too-short"),
    ).toBeUndefined();
  });

  it("scene-too-short: a genre whose beats are shorter allows them", () => {
    const s = (id: string, d: number) => ({
      id,
      duration: d,
      layers: [bg, title("h", "Go", { at: 0.05 })],
    });
    const v = video([s("a", 3), s("b", 0.6), s("c", 3)]);
    expect(find(lint(v), "scene-too-short")?.scene).toBe("b");
    expect(find(lint(v, { minSceneSeconds: 0.5 }), "scene-too-short")).toBeUndefined();
  });

  it("missing-cta only when the genre needs one", () => {
    const v = video([
      { id: "a", duration: 4, layers: [bg, title("h", "Plan your week", { at: 0.1 })] },
      { id: "b", duration: 4, layers: [bg, title("h", "Calm calendars", { at: 0.1 })] },
    ]);
    expect(find(lint(v, { needsCta: true }), "missing-cta")?.severity).toBe("error");
    expect(find(lint(v), "missing-cta")).toBeUndefined();
    const withCta = video([
      { id: "a", duration: 4, layers: [bg, title("h", "Plan your week", { at: 0.1 })] },
      { id: "b", duration: 4, layers: [bg, title("h", "Try it free at tessera.app", { at: 0.1 })] },
    ]);
    expect(find(lint(withCta, { needsCta: true }), "missing-cta")).toBeUndefined();
  });

  it("no-hook: nothing moves for a second, or the words come late", () => {
    const late = video([
      { id: "a", duration: 4, layers: [bg, title("h", "Hello there", { at: 1.6 })] },
    ]);
    const f = find(lint(late), "no-hook");
    expect(f?.severity).toBe("error");
    expect(f?.scene).toBe("a");
    const fine = video([
      { id: "a", duration: 4, layers: [bg, title("h", "Hello there", { at: 0.1 })] },
    ]);
    expect(find(lint(fine), "no-hook")).toBeUndefined();
  });

  it("no-hook: a 3D scene moves from frame 0, so a quiet cold open is not a dead start", () => {
    const world = {
      id: "world",
      component: "scene3d",
      props: { objects: [{ id: "s", kind: "sphere", radius: 1 }] },
      layout: { default: { x: 1, y: 1, w: 12, h: 12 } },
    } as never;
    const v = video([
      { id: "a", duration: 5, layers: [bg, world, title("h", "Hello there", { at: 1.4 })] },
    ]);
    expect(find(lint(v), "no-hook")).toBeUndefined();
  });

  it("text-over-media: a 3D world behind the type is the setting, not a picture", () => {
    const world = {
      id: "world",
      component: "scene3d",
      props: { objects: [{ id: "s", kind: "sphere", radius: 1 }] },
      layout: { default: { x: 1, y: 1, w: 12, h: 12 } },
    } as never;
    const v = video([
      { id: "a", duration: 5, layers: [bg, world, title("h", "Hello there", { at: 0.4 })] },
    ]);
    expect(find(lint(v), "text-over-media")).toBeUndefined();
  });

  it("no-hook: a character on screen from the start is the hook", () => {
    const who = {
      id: "who",
      component: "character",
      props: { character: "mo" },
      layout: { default: { x: 4, y: 2, w: 4, h: 9 } },
    } as never;
    const v = video([{ id: "a", duration: 5, layers: [bg, who] }]);
    expect(find(lint(v), "no-hook")).toBeUndefined();
  });

  it("transition-speed-mismatch", () => {
    const v = video([
      {
        id: "a",
        duration: 3,
        layers: [bg, title("h", "A", { at: 0.1 })],
        transitionOut: { type: "push", duration: 0.25 } as never,
      },
      {
        id: "b",
        duration: 3,
        layers: [bg, title("h", "B", { at: 0.1 })],
        transitionOut: { type: "push", duration: 1.2 } as never,
      },
      { id: "c", duration: 3, layers: [bg, title("h", "C", { at: 0.1 })] },
    ]);
    const f = find(lint(v), "transition-speed-mismatch");
    expect(f?.severity).toBe("error");
    expect(f?.scene).toBe("c");
  });

  it("too-many-colors: loose hex values outside the palette", () => {
    const colored = (id: string, color: string, row: number) =>
      title(id, "Color", {
        row,
        rows: 1,
        extra: { props: { text: "Color", color, fit: "shrink" } } as never,
      });
    const v = video([
      {
        id: "a",
        duration: 3,
        layers: [
          bg,
          colored("a1", "#ff0000", 1),
          colored("a2", "#00ff00", 3),
          colored("a3", "#0000ff", 5),
          colored("a4", "#ff00ff", 7),
          colored("a5", "#00ffff", 9),
          colored("a6", "#ffff00", 11),
        ],
      },
    ]);
    const f = find(lint(v), "too-many-colors");
    expect(f?.severity).toBe("error");
    expect(f?.fix).toContain("tokens");
  });

  it("orphan-word: the last line is a single short word", () => {
    const v = video([
      {
        id: "a",
        duration: 4,
        layers: [
          bg,
          title("h", "Plan the whole of your week in one", {
            span: 5,
            rows: 6,
            extra: {
              props: {
                text: "Plan the whole of your week in one go",
                role: "body",
                balance: false,
                fit: "shrink",
                scale: 2,
              },
            } as never,
          }),
        ],
      },
    ]);
    const found = lint(v).find((f) => f.rule === "orphan-word");
    if (found) {
      expect(found.layer).toBe("h");
      expect(found.fix).toContain("balance");
    }
  });

  it("a clean scene has nothing to say", () => {
    const v = video([
      {
        id: "a",
        duration: 4,
        layers: [bg, title("h", "One clear idea", { at: 0.1 }), dot("d", 0, 0.5)],
      },
    ]);
    expect(lint(v)).toEqual([]);
  });

  describe("repeated-copy", () => {
    const scene = (id: string, text: string) => ({
      id,
      duration: 3,
      layers: [bg, title("h", text, { at: 0.1 })],
    });
    it("the same line in three scenes is an error that names them", () => {
      const v = video([
        scene("a", "It is one query"),
        scene("b", "Something **else** here"),
        scene("c", "It is one query."),
        scene("d", "it is ONE query"),
        scene("e", "The end of it"),
      ]);
      const f = find(lint(v), "repeated-copy");
      expect(f?.severity).toBe("error");
      expect(f?.scene).toBe("c");
      expect(f?.details).toMatchObject({ count: 3, scenes: ["a", "c", "d"] });
      expect(f?.fix).toContain("--items");
    });
    it("twice in the middle is a warning", () => {
      const v = video([
        scene("a", "Open on this"),
        scene("b", "It hides in averages"),
        scene("c", "It hides in averages"),
        scene("d", "Close on that"),
      ]);
      expect(find(lint(v), "repeated-copy")?.severity).toBe("warning");
    });
    it("a bookend (first and last scene) and short labels are fine", () => {
      const v = video([
        scene("a", "Your week, fitted"),
        scene("b", "Feature 01"),
        scene("c", "Feature 01"),
        scene("d", "Your week, fitted"),
      ]);
      expect(find(lint(v), "repeated-copy")).toBeUndefined();
    });
  });

  it("accent-overload: half a line in the accent points at nothing", () => {
    const v = video([
      {
        id: "loud",
        duration: 4,
        layers: [bg, title("h", "**Every** **word** **is** loud here")],
      },
      { id: "calm", duration: 4, layers: [bg, title("h", "One **word** matters here")] },
      { id: "pair", duration: 4, layers: [bg, title("h", "Find it. **Fix it.**")] },
    ]);
    const found = lint(v).filter((f) => f.rule === "accent-overload");
    expect(found).toHaveLength(1);
    expect(found[0]?.scene).toBe("loud");
    expect(found[0]?.details).toMatchObject({ accent: 3, words: 5 });
  });

  it("text-over-media: a title over a screenshot with nothing between them", () => {
    const shot = {
      id: "shot",
      component: "device",
      props: { kind: "laptop", screen: "dashboard" },
      layout: { box: { col: 1, span: 12, row: 1, rows: 12 } },
    } as never;
    const v = video([
      { id: "over", duration: 4, layers: [bg, shot, title("h", "Read me if you can")] },
    ]);
    const f = find(lint(v), "text-over-media");
    expect(f?.scene).toBe("over");
    expect(f?.details).toMatchObject({ media: "shot" });
    // A pack that protects its text does not need the warning.
    const y2k = video(
      [{ id: "over", duration: 4, layers: [bg, shot, title("h", "Read me if you can")] }],
      {
        pack: "y2k-chrome",
      },
    );
    expect(find(lint(y2k), "text-over-media")).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { type PlanAnimation, type PlanLayer, runScene, type ScenePlan } from "../src/index.js";

function el() {
  const css = new Map<string, string>();
  return {
    css,
    textContent: "" as string | null,
    style: {
      setProperty: (n: string, v: string) => void css.set(n, v),
      getPropertyValue: (n: string) => css.get(n) ?? "",
    },
  };
}

const GREY = (_target: unknown, property: string) => (property === "color" ? "#808080" : undefined);

function setup(
  layerExtra: Partial<PlanLayer>,
  unitCounts = { lines: 1, words: 3, chars: 6 },
  readInitial?: (target: unknown, property: string) => string | undefined,
) {
  const els = {
    layer: el(),
    lines: Array.from({ length: unitCounts.lines }, el),
    words: Array.from({ length: unitCounts.words }, el),
    chars: Array.from({ length: unitCounts.chars }, el),
    counter: el(),
    world: el(),
  };
  const lookup: Record<string, unknown[]> = {
    "#l": [els.layer],
    "#l [data-l]": els.lines,
    "#l [data-w]": els.words,
    "#l [data-c]": els.chars,
    "#l [data-n]": [els.counter],
    "#world": [els.world],
  };
  const layer: PlanLayer = {
    id: "l",
    selector: "#l",
    size: { width: 800, height: 200 },
    units: {
      lines: "#l [data-l]",
      words: "#l [data-w]",
      chars: "#l [data-c]",
      counter: "#l [data-n]",
    },
    ...layerExtra,
  };
  const build = (extra: Partial<ScenePlan> = {}) =>
    runScene(
      { duration: 5, offset: 0, layers: [layer], ...extra },
      { resolve: (s) => lookup[s] ?? [], readInitial },
    );
  return { els, build };
}

const anim = (over: Partial<PlanAnimation>): PlanAnimation => ({
  preset: "rise",
  at: 1,
  duration: 1,
  ease: "drift",
  unit: "words",
  ...over,
});

describe("runScene", () => {
  it("rise moves units up through the mask, then out the top on exit", () => {
    const { els, build } = setup({
      in: anim({ preset: "rise", unit: "words", stagger: 0.2, mask: true }),
      out: anim({ preset: "rise", unit: "words", at: 3, stagger: 0.2, mask: true }),
    });
    const tl = build();
    tl.time(0);
    expect(els.words[0]?.css.get("transform")).toBe("translate(0%, 165%)");
    tl.time(2.5);
    expect(els.words.map((w) => w.css.get("transform"))).toEqual(["none", "none", "none"]);
    tl.time(3.5);
    expect(els.words[0]?.css.get("transform")).toBe("translate(0%, -67.5%)");
    tl.time(4.6);
    expect(els.words[2]?.css.get("transform")).toBe("translate(0%, -135%)");
  });

  it("drop enters from above and rise with direction down matches", () => {
    const { els, build } = setup({
      in: anim({ preset: "drop", unit: "chars", direction: "down", mask: true }),
    });
    build().time(0);
    expect(els.chars[0]?.css.get("transform")).toBe("translate(0%, -135%)");
  });

  it("an unmasked rise adds a short opacity fade so nothing shows early", () => {
    const { els, build } = setup({ in: anim({ preset: "rise", unit: "block", mask: false }) });
    const tl = build();
    tl.time(0);
    expect(els.layer.css.get("opacity")).toBe("0");
    tl.time(2);
    expect(els.layer.css.get("opacity")).toBe("1");
  });

  it("slide offsets by a share of the layer size from the entry side", () => {
    const { els, build } = setup({
      in: anim({ preset: "slide", unit: "block", direction: "left", distance: 0.25 }),
    });
    build().time(0);
    expect(els.layer.css.get("transform")).toBe("translate(200px, 0px)");
  });

  it("pop scales from nothing with a spring and wipe clips in the travel direction", () => {
    const pop = setup({
      in: anim({ preset: "pop", unit: "block", ease: "spring", overshoot: 0.2 }),
    });
    const tl = pop.build();
    tl.time(0);
    expect(pop.els.layer.css.get("transform")).toBe("scale(0)");
    let peak = 0;
    for (let t = 1; t <= 2; t += 0.02) {
      tl.time(t);
      peak = Math.max(
        peak,
        Number(/scale\(([\d.]+)\)/.exec(pop.els.layer.css.get("transform") ?? "")?.[1] ?? 0),
      );
    }
    expect(peak).toBeGreaterThan(1.1);

    const wipe = setup({
      in: anim({ preset: "wipe", unit: "block", direction: "right" }),
      out: anim({ preset: "wipe", unit: "block", direction: "right", at: 3 }),
    });
    const wtl = wipe.build();
    wtl.time(0);
    expect(wipe.els.layer.css.get("clip-path")).toBe("inset(0% 100% 0% 0%)");
    wtl.time(2);
    expect(wipe.els.layer.css.get("clip-path")).toBe("inset(0% 0% 0% 0%)");
    wtl.time(3.5);
    expect(wipe.els.layer.css.get("clip-path")).toBe("inset(0% 0% 0% 50%)");
  });

  it("grow scales along the axis from the near edge", () => {
    const { els, build } = setup({
      in: anim({ preset: "grow", unit: "block", direction: "right" }),
    });
    const tl = build();
    tl.time(0);
    expect(els.layer.css.get("transform-origin")).toBe("0% 50%");
    expect(els.layer.css.get("transform")).toBe("scale(0, 1)");
    tl.time(1.5);
    expect(els.layer.css.get("transform")).toBe("scale(0.5, 1)");
  });

  it("count runs the number while the line rises", () => {
    const { els, build } = setup({
      in: anim({ preset: "count", unit: "lines", count: { from: 0, to: 80, suffix: "%" } }),
    });
    const tl = build();
    tl.time(0);
    expect(els.counter.textContent).toBe("0%");
    expect(els.lines[0]?.css.get("transform")).toBe("translate(0%, 165%)");
    tl.time(2);
    expect(els.counter.textContent).toBe("80%");
    expect(els.lines[0]?.css.get("transform")).toBe("none");
  });

  it("ambient presets: push-in, drift, bump and tween", () => {
    const { els, build } = setup({
      during: [
        anim({ preset: "push-in", unit: "block", at: 0, duration: 4, scale: 1.1 }),
        anim({ preset: "drift", unit: "block", at: 0, duration: 4, to: { y: -0.5 } }),
      ],
    });
    const tl = build();
    tl.time(2);
    const transform = els.layer.css.get("transform") ?? "";
    expect(transform).toContain("translate(0px, -50px)");
    expect(transform).toContain("scale(1.05)");
    const bump = setup({
      during: [
        anim({ preset: "bump", unit: "block", at: 1, duration: 0.8, ease: "spring", scale: 1.2 }),
      ],
    });
    const btl = bump.build();
    btl.time(1.14);
    expect(bump.els.layer.css.get("transform")).toBe("scale(1.2)");
    btl.time(4);
    expect(bump.els.layer.css.get("transform")).toBe("none");
    const tween = setup({
      during: [
        anim({ preset: "tween", unit: "block", at: 0, duration: 2, to: { scale: 2, rotate: 90 } }),
      ],
    });
    const ttl = tween.build();
    ttl.time(2);
    expect(tween.els.layer.css.get("transform")).toBe("rotate(90deg) scale(2)");
  });

  it("drives a scene camera", () => {
    const { els, build } = setup({}, undefined);
    const tl = build({
      camera: {
        world: "#world",
        size: { width: 1000, height: 500 },
        moves: [{ at: 0, duration: 2, to: { zoom: 2 }, ease: "drift" }],
      },
    });
    tl.time(2);
    expect(els.world.css.get("transform")).toBe(
      "translate(500px, 250px) rotate(0deg) scale(2) translate(-500px, -250px)",
    );
  });

  it("explains a preset that found nothing to move", () => {
    const { build } = setup(
      { in: anim({ preset: "rise", unit: "chars" }) },
      { lines: 1, words: 1, chars: 0 },
    );
    expect(() => build()).toThrow(/found no chars/);
    const noCounter = setup({
      in: anim({ preset: "count", unit: "lines", count: { from: 0, to: 1 } }),
      units: { lines: "#l [data-l]" },
    });
    expect(() => noCounter.build()).toThrow(/Put \{n\} in its text/);
  });
});

describe("hidden means hidden", () => {
  it("travels far enough through a padded mask that no glyph top is left showing", () => {
    // The mask is padded 14 percent above and 32 percent below a line. A unit that only travels 110
    // percent would still have its top 22 percent inside the bottom pad: small dashes at rest.
    const bottomPad = 0.32 * 100;
    const topPad = 0.14 * 100;
    const { els, build } = setup({
      in: anim({ preset: "rise", unit: "words", direction: "up", mask: true }),
      out: anim({ preset: "rise", unit: "words", direction: "up", mask: true, at: 3 }),
    });
    const tl = build();
    tl.time(0);
    const entering = Number(/(-?[\d.]+)%\)$/.exec(els.words[0]?.css.get("transform") ?? "")?.[1]);
    expect(entering).toBeGreaterThan(100 + bottomPad);
    tl.time(5);
    const leaving = Number(/(-?[\d.]+)%\)$/.exec(els.words[0]?.css.get("transform") ?? "")?.[1]);
    expect(leaving).toBeLessThan(-(100 + topPad - 1) + 0);
  });
});

describe("highlight", () => {
  const during = (extra: Partial<PlanAnimation>) =>
    anim({ preset: "highlight", unit: "words", at: 1, duration: 0.1, ease: "out", ...extra });
  const color = (w: ReturnType<typeof el> | undefined) => w?.css.get("color");

  it("lights each unit at its own time, and only that unit", () => {
    const { els, build } = setup(
      { during: [during({ times: [1, 2, 3.5], to: { color: "#ff0000" } })] },
      undefined,
      GREY,
    );
    const tl = build();
    tl.time(0.5);
    expect(els.words.map(color)).toEqual(["#808080", "#808080", "#808080"]);
    tl.time(1.5);
    expect(color(els.words[0])).toBe("#ff0000");
    expect(color(els.words[1])).toBe("#808080");
    tl.time(4);
    expect(els.words.map(color)).toEqual(["#ff0000", "#ff0000", "#ff0000"]);
  });

  it("can lift the unit a little as it lights up, and sets it back", () => {
    const { els, build } = setup(
      {
        during: [during({ duration: 0.2, times: [1, 2, 3], scale: 1.1, to: { color: "#00ff00" } })],
      },
      undefined,
      GREY,
    );
    const tl = build();
    tl.time(1.08);
    expect(els.words[0]?.css.get("transform")).toMatch(/scale\(1\.\d+\)/);
    tl.time(2.6);
    expect(els.words[0]?.css.get("transform")).toBe("none");
  });
});

describe("text presets of the design system", () => {
  const at = (build: ReturnType<typeof setup>["build"], t: number) => build().time(t);

  it("reveal opens a clip along the direction and settles the unit", () => {
    const { els, build } = setup({
      in: anim({ at: 0, preset: "reveal", unit: "words", direction: "right", duration: 1 }),
    });
    at(build, 0);
    expect(els.words[0]?.css.get("clip-path")).toContain("100%");
    at(build, 1);
    expect(els.words[0]?.css.get("clip-path")).toBe("inset(-20% -5% -40% -5%)");
  });

  it("punch comes in large and lands at scale 1 with a quick fade", () => {
    const { els, build } = setup({
      in: anim({ at: 0, preset: "punch", unit: "words", scale: 1.8, duration: 0.6 }),
    });
    at(build, 0);
    expect(els.words[0]?.css.get("transform")).toContain("scale(1.8)");
    expect(els.words[0]?.css.get("opacity")).toBe("0");
    at(build, 2);
    expect(els.words[0]?.css.get("opacity")).toBe("1");
  });

  it("blur clears from a blurred, transparent start", () => {
    const { els, build } = setup({
      in: anim({ at: 0, preset: "blur", unit: "lines", blur: 30, duration: 1 }),
    });
    at(build, 0);
    expect(els.lines[0]?.css.get("filter")).toBe("blur(30px)");
    at(build, 1);
    expect(els.lines[0]?.css.get("filter")).toBe("blur(0px)");
  });

  it("type makes units appear one by one with no easing", () => {
    const { els, build } = setup({
      in: anim({ at: 0, preset: "type", unit: "chars", stagger: 0.1 }),
    });
    const tl = build();
    tl.time(0.05);
    const shown = els.chars.filter((c) => c.css.get("opacity") === "1").length;
    expect(shown).toBe(1);
    tl.time(0.35);
    expect(els.chars.filter((c) => c.css.get("opacity") === "1").length).toBe(4);
  });

  it("swap raises each item through its mask and sends the previous one away", () => {
    const { els, build } = setup(
      { in: anim({ at: 0, preset: "swap", unit: "words", stagger: 1, duration: 0.4 }) },
      { lines: 1, words: 3, chars: 1 },
    );
    const tl = build();
    tl.time(0.5);
    expect(els.words[0]?.css.get("transform")).toBe("none");
    expect(els.words[1]?.css.get("transform")).toContain("%");
    tl.time(1.6);
    expect(els.words[0]?.css.get("transform")).toContain("-135%");
    expect(els.words[1]?.css.get("transform")).toBe("none");
  });

  it("axis animates font-variation-settings between two settings", () => {
    const { els, build } = setup({
      during: [
        anim({
          at: 0,
          preset: "axis",
          unit: "block",
          duration: 1,
          axes: { from: '"wght" 200', to: '"wght" 800' },
        }),
      ],
    });
    const tl = build();
    tl.time(0);
    expect(els.layer.css.get("font-variation-settings")).toBe('"wght" 200');
    tl.time(1);
    expect(els.layer.css.get("font-variation-settings")).toBe('"wght" 800');
  });

  it("a layer farther back follows less of the camera move than one up close", () => {
    const near = el();
    const far = el();
    const lookup: Record<string, unknown[]> = {
      "#l": [el()],
      "#w": [el()],
      "#near": [near],
      "#far": [far],
    };
    const tl = runScene(
      {
        duration: 4,
        offset: 0,
        layers: [],
        camera: {
          world: "#w",
          layers: [
            { world: "#near", factor: 1.5 },
            { world: "#far", factor: 0.5 },
          ],
          size: { width: 1000, height: 500 },
          moves: [{ at: 0, duration: 2, to: { zoom: 1.2, x: 0.1 } }],
        },
      },
      { resolve: (s) => lookup[s] ?? [] },
    );
    tl.time(2);
    expect(near.css.get("transform")).toContain("scale(1.3)");
    expect(far.css.get("transform")).toContain("scale(1.1)");
  });
});

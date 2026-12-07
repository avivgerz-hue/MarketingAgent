import { describe, expect, it } from "vitest";
import {
  type PlanAnimation,
  runScene,
  type ScenePlan,
  TEXT_ANIMATOR_LIST,
  TEXT_ANIMATORS,
} from "../src/index.js";

function piece(text: string, left: number) {
  const css = new Map<string, string>([["left", `${left}px`]]);
  return {
    css,
    text,
    textContent: text as string | null,
    style: {
      setProperty: (n: string, v: string) => void css.set(n, v),
      getPropertyValue: (n: string) => css.get(n) ?? "",
    },
  };
}

const letters = Array.from("Make it move", (ch, i) => piece(ch, i * 30));
const words = [piece("Make", 0), piece("it", 150), piece("move", 220)];
const root = piece("", 0);

function plan(
  animator: string,
  slot: "in" | "out" | "during",
  extra: Partial<PlanAnimation> = {},
): ScenePlan {
  const meta = TEXT_ANIMATORS[animator] as (typeof TEXT_ANIMATORS)[string];
  const anim: PlanAnimation = {
    preset: "animate",
    animator,
    at: 0.2,
    duration: 0.9,
    ease: meta.ease === "spring" ? "spring" : "out",
    unit: meta.unit,
    stagger: 0.04,
    seed: 11,
    to: { color: "#ff5a2c" },
    ...extra,
  };
  return {
    duration: 3,
    offset: 0,
    layers: [
      {
        id: "t",
        selector: "#t",
        size: { width: 1000, height: 200 },
        units: { chars: ".ch", words: ".wd", lines: ".ln" },
        ...(slot === "during" ? { during: [anim] } : { [slot]: anim }),
      },
    ],
  };
}

const resolve = (selector: string): unknown[] => {
  if (selector === "#t") return [root];
  if (selector === ".ch") return letters;
  if (selector === ".wd") return words;
  if (selector === ".ln") return [root];
  return [];
};

/** The animators that run themselves; the rest are aliases of base presets, built by the compiler. */
const OWN = TEXT_ANIMATOR_LIST.filter((m) => !m.alias);

describe("kinetic typography library", () => {
  it("has forty or more animators", () => {
    expect(TEXT_ANIMATOR_LIST.length).toBeGreaterThanOrEqual(40);
  });

  it("describes every animator: unit, slots, reading time, properties", () => {
    for (const meta of TEXT_ANIMATOR_LIST) {
      expect(meta.description.length, meta.id).toBeGreaterThan(20);
      expect(meta.slots.length, meta.id).toBeGreaterThan(0);
      expect(meta.properties.length, meta.id).toBeGreaterThan(0);
      expect(meta.readyShare, meta.id).toBeGreaterThanOrEqual(0);
      expect(meta.readyShare, meta.id).toBeLessThanOrEqual(1);
      expect(meta.durationShare, meta.id).toBeGreaterThan(0);
    }
  });

  for (const meta of OWN) {
    for (const slot of meta.slots) {
      it(`${meta.id} runs in ${slot} without a browser and is a pure function of time`, () => {
        const run = () => {
          for (const l of letters) {
            l.css.clear();
            l.css.set("left", "0px");
            l.textContent = l.text;
          }
          const tl = runScene(plan(meta.id, slot), { resolve, readInitial: () => "#202020" });
          const frames: string[] = [];
          for (const t of [0, 0.3, 0.6, 1.0, 1.5, 2.9, 0.6]) {
            tl.time(t);
            frames.push(
              [...letters, ...words, root]
                .map(
                  (e) =>
                    `${[...e.css.entries()].filter(([k]) => k !== "left").join(";")}|${e.textContent}`,
                )
                .join("/"),
            );
          }
          return frames;
        };
        const first = run();
        expect(first).toEqual(run());
        // Seeking back to an earlier time gives the same frame as the first time.
        expect(first[2]).toBe(first[6]);
        expect(first.join("")).not.toMatch(/NaN|undefined/);
      });
    }
  }

  it("seeded animators change with the seed and the others do not", () => {
    const frame = (id: string, seed: number) => {
      for (const l of letters) l.textContent = l.text;
      const tl = runScene(plan(id, "in", { seed }), { resolve, readInitial: () => "#202020" });
      tl.time(0.5);
      return letters
        .map(
          (l) =>
            `${l.textContent}${l.css.get("opacity")}${l.css.get("filter")}${l.css.get("transform")}`,
        )
        .join();
    };
    expect(frame("scramble", 1)).not.toBe(frame("scramble", 2));
    expect(frame("random-fade", 1)).not.toBe(frame("random-fade", 2));
    expect(frame("cascade", 1)).toBe(frame("cascade", 2));
  });

  it("scramble and split flap end on the real letters", () => {
    for (const id of ["scramble", "split-flap"]) {
      for (const l of letters) l.textContent = l.text;
      const tl = runScene(plan(id, "in"), { resolve, readInitial: () => "#202020" });
      tl.time(2.9);
      expect(letters.map((l) => l.textContent).join("")).toBe("Make it move");
      expect(letters.every((l) => l.css.get("opacity") === "1" || l.text === " ")).toBe(true);
    }
  });

  it("typewriter shows the caret on the last typed character only", () => {
    const tl = runScene(plan("typewriter", "in", { stagger: 0.08, duration: 0.3 }), {
      resolve,
      readInitial: () => 1,
    });
    tl.time(0.2 + 0.08 * 3 + 0.01);
    const carets = letters.map((l) => l.css.get("box-shadow")).filter((s) => s && s !== "none");
    expect(carets.length).toBe(1);
  });
});

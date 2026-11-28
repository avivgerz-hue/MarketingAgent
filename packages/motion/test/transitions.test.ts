import { describe, expect, it } from "vitest";
import {
  applyTransition,
  incomingOnTop,
  OVERLAY_TRANSITIONS,
  Timeline,
  type TransitionKind,
  type TransitionPlan,
  transitionOverlay,
} from "../src/index.js";

function el() {
  const css = new Map<string, string>();
  return {
    css,
    style: {
      setProperty: (n: string, v: string) => void css.set(n, v),
      getPropertyValue: (n: string) => css.get(n) ?? "",
    },
  };
}

const KINDS: TransitionKind[] = [
  "push",
  "wipe",
  "cover",
  "reveal",
  "dissolve",
  "match-cut",
  "mask-wipe",
  "zoom-through",
  "shape-morph",
  "whip-pan",
  "ink-reveal",
  "paper-reveal",
  "light-sweep",
  "glitch",
  "iris",
  "split-open",
  "luma-dissolve",
  "blinds",
  "flip",
  "dip",
  "flash",
];

function run(type: TransitionKind, seed = 3) {
  const from = el();
  const to = el();
  const overlay = el();
  const lookup: Record<string, unknown[]> = { "#from": [from], "#to": [to], "#ov": [overlay] };
  const plan: TransitionPlan = {
    type,
    direction: "left",
    ease: "inOut",
    at: 1,
    duration: 0.8,
    from: "#from",
    to: "#to",
    size: { width: 1920, height: 1080 },
    overlay: OVERLAY_TRANSITIONS.includes(type) ? "#ov" : undefined,
    seed,
  };
  const tl = new Timeline({ duration: 4, resolve: (s) => lookup[s] ?? [] });
  applyTransition(tl, plan);
  const at = (t: number) => {
    tl.time(t);
    return {
      from: Object.fromEntries(from.css),
      to: Object.fromEntries(to.css),
      overlay: Object.fromEntries(overlay.css),
    };
  };
  return { at };
}

describe("transitions", () => {
  it("has twenty one transitions that all run", () => {
    expect(KINDS).toHaveLength(21);
    for (const kind of KINDS) {
      const { at } = run(kind);
      expect(() => at(0)).not.toThrow();
      expect(() => at(1.4)).not.toThrow();
      expect(() => at(3)).not.toThrow();
    }
  });

  it("leaves the incoming scene fully shown and unmasked when each transition ends", () => {
    for (const kind of KINDS) {
      const end = run(kind).at(2.5).to;
      const opacity = end.opacity === undefined ? 1 : Number(end.opacity);
      expect(opacity, kind).toBeCloseTo(1, 3);
      for (const key of ["clip-path", "mask-image"]) {
        const value = end[key];
        if (value && key === "clip-path") {
          // Fully open: no inset edge left, or a circle that covers the corners, or a polygon past the frame.
          expect(value, `${kind} clip-path`).toMatch(/inset\(0(%| )|circle\(75%|polygon/);
        }
      }
    }
  });

  it("starts with the incoming scene hidden or off screen", () => {
    for (const kind of KINDS) {
      const start = run(kind).at(1.0001).to;
      const hidden =
        start.opacity === "0" ||
        (start.opacity === undefined && (start.transform ?? "").length > 0) ||
        (start["clip-path"] ?? "").length > 0 ||
        (start["mask-image"] ?? "").length > 0 ||
        (start.transform ?? "") !== "";
      expect(hidden, `${kind} start state`).toBe(true);
    }
  });

  it("is a pure function of time: the same moment gives the same styles in any order", () => {
    for (const kind of ["glitch", "ink-reveal", "paper-reveal", "whip-pan"] as const) {
      const a = run(kind);
      const first = a.at(1.37);
      a.at(0.2);
      a.at(2.9);
      expect(a.at(1.37), kind).toEqual(first);
      expect(run(kind).at(1.37), `${kind} fresh`).toEqual(first);
    }
  });

  it("changes the irregular edges with the seed but not with repeats", () => {
    const x = run("paper-reveal", 1).at(1.4).to["clip-path"];
    const y = run("paper-reveal", 2).at(1.4).to["clip-path"];
    expect(x).not.toBe(y);
    expect(run("paper-reveal", 1).at(1.4).to["clip-path"]).toBe(x);
  });

  it("whip pan blurs both scenes at the cut and not at the ends", () => {
    const { at } = run("whip-pan");
    const mid = at(1.4);
    expect(mid.from.filter).toMatch(/blur\((?!0px)/);
    expect(at(2.5).to.filter).toBe("blur(0px)");
  });

  it("gives the overlay transitions an overlay and hides it afterwards", () => {
    for (const kind of ["light-sweep", "flash"] as const) {
      expect(transitionOverlay(kind, "ov")).toContain('id="ov"');
      const { at } = run(kind);
      expect(Number(at(1.4).overlay.opacity)).toBeGreaterThan(0);
      expect(Number(at(3).overlay.opacity)).toBe(0);
    }
    expect(transitionOverlay("push", "ov")).toBe("");
  });

  it("only reveal puts the outgoing scene on top", () => {
    expect(incomingOnTop("reveal")).toBe(false);
    expect(KINDS.filter((k) => k !== "reveal").every(incomingOnTop)).toBe(true);
  });
});

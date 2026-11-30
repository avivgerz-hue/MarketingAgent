import { describe, expect, it } from "vitest";
import {
  addArc,
  addIdle,
  addSquashStretch,
  anticipate,
  easeFromName,
  eases,
  handheldNoise,
  type MotionVector,
  principlesFromVector,
  runScene,
  type ScenePlan,
  Timeline,
  withAnticipation,
} from "../src/index.js";

function fakeElement() {
  const css = new Map<string, string>();
  return {
    css,
    style: {
      setProperty: (n: string, v: string) => void css.set(n, v),
      getPropertyValue: (n: string) => css.get(n) ?? "",
    },
  };
}

const none = () => [] as unknown[];

describe("anticipation", () => {
  it("dips below the start, then lands exactly on 1", () => {
    const ease = anticipate(0.25);
    const dip = Math.min(...Array.from({ length: 50 }, (_, i) => ease(i / 49)));
    expect(dip).toBeCloseTo(-0.25, 2);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it("is continuous where the pull back hands over to the move", () => {
    const ease = withAnticipation(eases.out, 0.3, 0.2);
    expect(Math.abs(ease(0.2 - 1e-6) - ease(0.2 + 1e-6))).toBeLessThan(1e-3);
  });

  it("is rebuilt from its name so graphs can draw it", () => {
    const ease = easeFromName("anticipate:0.2:out");
    expect(ease(0.1)).toBeLessThan(0);
    expect(ease(1)).toBe(1);
  });
});

describe("motion vector", () => {
  const dead: MotionVector = { energy: 0.5, bounce: 0, precision: 1, weight: 0.3, rhythm: 0.3 };
  const rubber: MotionVector = {
    energy: 0.6,
    bounce: 0.9,
    precision: 0.2,
    weight: 0.25,
    rhythm: 0.5,
  };

  it("a precise pack has no overshoot, arcs, drift or squash", () => {
    const p = principlesFromVector(dead);
    expect([p.overshoot, p.arc, p.secondary, p.squash, p.handheld]).toEqual([0, 0, 0, 0, 0]);
    expect(p.spring.dampingRatio).toBe(1);
  });

  it("a loose bouncy pack overshoots, arcs, squashes and idles", () => {
    const p = principlesFromVector(rubber);
    expect(p.overshoot).toBeGreaterThan(0.4);
    expect(p.arc).toBeGreaterThan(0.08);
    expect(p.squash).toBeGreaterThan(0.1);
    expect(p.secondary).toBeGreaterThan(5);
    expect(p.anticipation).toBeGreaterThan(0.2);
    expect(p.spring.dampingRatio).toBeLessThan(0.4);
  });

  it("more energy means faster durations and stiffer springs", () => {
    const slow = principlesFromVector({ ...dead, energy: 0.1 });
    const fast = principlesFromVector({ ...dead, energy: 0.9 });
    expect(fast.baseDuration).toBeLessThan(slow.baseDuration);
    expect(fast.settleSec).toBeLessThan(slow.settleSec);
    expect(fast.spring.stiffness).toBeGreaterThan(slow.spring.stiffness);
  });

  it("only a heavy, loose pack gets handheld shake", () => {
    expect(principlesFromVector({ ...dead, weight: 0.9, precision: 0.6 }).handheld).toBeGreaterThan(
      0,
    );
    expect(principlesFromVector({ ...dead, weight: 0.9, precision: 0.9 }).handheld).toBe(0);
  });
});

describe("effects", () => {
  it("an arc leaves the straight line and returns to it", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 2, resolve: none });
    tl.fromTo([el], { x: 0 }, { x: 100 }, { at: 0, duration: 1, ease: "out" });
    addArc(tl, [el], { starts: [0], duration: 1, peak: { x: 0, y: 30 } });
    tl.time(0.5);
    expect(el.css.get("transform")).toMatch(/^translate\(0px, 29\.\d+px\)/);
    tl.time(0);
    expect(el.css.get("transform")).toBe("none");
    tl.time(1.2);
    expect(el.css.get("transform")).toBe("translate(100px, 0px)");
  });

  it("squash and stretch lengthens along the motion and is identity at rest", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 2, resolve: none });
    tl.fromTo([el], { x: 0 }, { x: 800 }, { at: 0, duration: 0.6, ease: "inOut" });
    addSquashStretch(tl, [el], { amount: 0.3, size: { width: 1920, height: 1080 } });
    tl.time(0.3);
    expect(el.css.get("transform")).toMatch(/scale\(1\.[1-3]/);
    tl.time(1.5);
    expect(el.css.get("transform")).toBe("translate(800px, 0px)");
  });

  it("idle drift is seeded: same seed, same frames; another seed, other frames", () => {
    const run = (seed: number) => {
      const el = fakeElement();
      const tl = new Timeline({ duration: 6, resolve: none });
      addIdle(tl, [el], { seed, amplitude: 8, from: 0.5, to: 5.5 });
      tl.time(3);
      return el.css.get("transform");
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
    expect(run(7)).not.toBe("none");
  });

  it("idle fades in and out so it never jumps", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 6, resolve: none });
    addIdle(tl, [el], { seed: 1, amplitude: 8, from: 1, to: 5 });
    tl.time(1.001);
    expect(el.css.get("transform")).toMatch(/^translate\(-?0(\.\d+)?px, -?0(\.\d+)?px\)/);
    tl.time(5.5);
    expect(el.css.get("transform")).toBe("none");
  });

  it("handheld noise wanders, is bounded and repeats exactly", () => {
    const noise = handheldNoise(3, 0.01);
    const a = noise(2.34);
    expect(noise(2.34)).toEqual(a);
    const xs = Array.from({ length: 200 }, (_, i) => noise(i / 10).x);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(0.01);
    expect(new Set(xs.map((x) => x.toFixed(5))).size).toBeGreaterThan(150);
  });
});

describe("presets with principles", () => {
  const base = (extra: Record<string, unknown>): ScenePlan => ({
    duration: 3,
    offset: 0,
    layers: [
      {
        id: "a",
        selector: "#a",
        size: { width: 1000, height: 400 },
        units: {},
        in: {
          preset: "slide",
          at: 0,
          duration: 1,
          ease: "out",
          unit: "block",
          direction: "left",
          ...extra,
        },
      },
    ],
  });
  const el = fakeElement();
  const resolve = (s: string) => (s === "#a" ? [el] : []);

  it("slide with arc bulges sideways mid move and ends at rest", () => {
    runScene(base({ arc: 0.2, distance: 0.2 }), { resolve }).time(0.5);
    const mid = el.css.get("transform") ?? "";
    expect(mid).toMatch(/^translate\(0px, 3\d\.\d+px\)/);
    const tl = runScene(base({ arc: 0.2, distance: 0.2 }), { resolve });
    tl.time(2);
    expect(el.css.get("transform")).toBe("none");
  });

  it("anticipation pulls an entrance back before it goes", () => {
    const tl = runScene(base({ anticipate: 0.3, distance: 0.2 }), { resolve });
    tl.time(0.1);
    // direction left starts at +x; pulling back means a larger x than the start
    const x = Number(/translate\(([-\d.]+)px/.exec(el.css.get("transform") ?? "")?.[1]);
    expect(x).toBeGreaterThan(200);
  });

  it("the idle preset needs no fixed target and is a pure function of time", () => {
    const plan: ScenePlan = {
      duration: 4,
      offset: 0,
      layers: [
        {
          id: "a",
          selector: "#a",
          size: { width: 1000, height: 400 },
          units: {},
          during: [
            {
              preset: "idle",
              at: 0.2,
              duration: 3.5,
              ease: "drift",
              unit: "block",
              amplitude: 9,
              seed: 5,
            },
          ],
        },
      ],
    };
    const one = runScene(plan, { resolve });
    one.time(2);
    const first = el.css.get("transform");
    one.time(3);
    one.time(2);
    expect(el.css.get("transform")).toBe(first);
  });

  it("a pop never anticipates: scale would go negative and mirror the element", () => {
    const tl = runScene(base({ preset: "pop", anticipate: 0.4, overshoot: 0.2 }), { resolve });
    for (let t = 0; t <= 1.5; t += 0.02) {
      tl.time(t);
      const scale = Number(/scale\(([-\d.]+)\)/.exec(el.css.get("transform") ?? "")?.[1] ?? 1);
      expect(scale).toBeGreaterThanOrEqual(0);
    }
  });
});

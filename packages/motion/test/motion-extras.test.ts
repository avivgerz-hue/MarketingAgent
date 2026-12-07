import { describe, expect, it } from "vitest";
import {
  Camera,
  cameraTransform,
  formatNumber,
  groupByLine,
  springByOvershoot,
  springPhysics,
  staggerDelays,
  Timeline,
} from "../src/index.js";

const none = () => [] as unknown[];

function fakeElement() {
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

describe("spring physics", () => {
  it("an underdamped spring overshoots and settles on 1", () => {
    const curve = springPhysics({ stiffness: 170, damping: 8 });
    expect(curve.dampingRatio).toBeLessThan(1);
    expect(curve.peak).toBeGreaterThan(1.1);
    expect(curve.ease(0)).toBe(0);
    expect(curve.ease(1)).toBe(1);
    const peak = Math.max(...Array.from({ length: 201 }, (_, i) => curve.ease(i / 200)));
    expect(peak).toBeCloseTo(curve.peak, 1);
  });

  it("critical and overdamped springs never overshoot", () => {
    const critical = springPhysics({ stiffness: 100, damping: 20 });
    const heavy = springPhysics({ stiffness: 100, damping: 60 });
    for (const curve of [critical, heavy]) {
      expect(curve.peak).toBeLessThanOrEqual(1.0001);
      const values = Array.from({ length: 101 }, (_, i) => curve.ease(i / 100));
      expect(Math.max(...values)).toBeLessThanOrEqual(1.0001);
    }
    expect(heavy.settleSec).toBeGreaterThan(critical.settleSec);
  });

  it("more mass or less stiffness takes longer to settle", () => {
    const quick = springPhysics({ stiffness: 400, damping: 20 });
    const slow = springPhysics({ stiffness: 100, damping: 10, mass: 2 });
    expect(slow.settleSec).toBeGreaterThan(quick.settleSec);
  });

  it("springByOvershoot lands near the requested overshoot and settle time", () => {
    for (const overshoot of [0.05, 0.15, 0.3]) {
      const curve = springByOvershoot(overshoot, 0.8);
      expect(curve.peak - 1).toBeCloseTo(overshoot, 1);
      expect(curve.settleSec).toBeGreaterThan(0.4);
      expect(curve.settleSec).toBeLessThan(1.3);
    }
    expect(springByOvershoot(0).peak).toBeLessThanOrEqual(1.0001);
  });

  it("rejects impossible physics", () => {
    expect(() => springPhysics({ stiffness: 0, damping: 1 })).toThrow(RangeError);
    expect(() => springPhysics({ stiffness: 1, damping: -1 })).toThrow(RangeError);
  });
});

describe("stagger", () => {
  it("spreads delays from the start, end, centre or an index", () => {
    expect(staggerDelays(4, 0.1).map((d) => Number(d.toFixed(3)))).toEqual([0, 0.1, 0.2, 0.3]);
    expect(staggerDelays(4, { each: 0.1, from: "end" }).map((d) => Number(d.toFixed(3)))).toEqual([
      0.3, 0.2, 0.1, 0,
    ]);
    expect(
      staggerDelays(5, { each: 0.1, from: "center" }).map((d) => Number(d.toFixed(3))),
    ).toEqual([0.4, 0.2, 0, 0.2, 0.4]);
    expect(staggerDelays(5, { each: 0.1, from: 1 })[1]).toBe(0);
  });

  it("can shape the spacing with an ease, keeping the total span", () => {
    const eased = staggerDelays(5, { each: 0.1, ease: (t) => t * t });
    expect(eased[0]).toBe(0);
    expect(eased[4]).toBeCloseTo(0.4);
    expect(eased[1]).toBeLessThan(0.1);
  });

  it("handles one unit and none", () => {
    expect(staggerDelays(1, 0.5)).toEqual([0]);
    expect(staggerDelays(0, 0.5)).toEqual([]);
    expect(staggerDelays(3, undefined)).toEqual([0, 0, 0]);
  });
});

describe("formatNumber", () => {
  it("formats without depending on locale", () => {
    expect(formatNumber(1234567.891, { decimals: 1, separator: true })).toBe("1,234,567.9");
    expect(formatNumber(42, { prefix: "$", suffix: "k" })).toBe("$42k");
    expect(formatNumber(-3.5, { decimals: 1 })).toBe("-3.5");
    expect(formatNumber(-0.001, { decimals: 1 })).toBe("0.0");
    expect(formatNumber(999.5)).toBe("1000");
  });
});

describe("counters and path drawing", () => {
  it("counter writes a formatted value that is a pure function of time", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 4, resolve: none });
    tl.counter(el, {
      from: 0,
      to: 100,
      at: 1,
      duration: 2,
      ease: "drift",
      format: { suffix: "%" },
    });
    tl.time(0);
    expect(el.textContent).toBe("0%");
    tl.time(2);
    expect(el.textContent).toBe("50%");
    tl.time(3);
    expect(el.textContent).toBe("100%");
    tl.time(1.5);
    expect(el.textContent).toBe("25%");
  });

  it("draw maps 0 to 1 onto the dash offset and hides the stroke at zero", () => {
    const path = fakeElement();
    const tl = new Timeline({ duration: 2, resolve: none });
    tl.fromTo(path, { draw: 0 }, { draw: 1 }, { at: 0, duration: 1, ease: "drift" });
    tl.time(0);
    expect(path.css.get("visibility")).toBe("hidden");
    tl.time(0.25);
    expect(path.css.get("stroke-dashoffset")).toBe("0.75");
    expect(path.css.get("stroke-dasharray")).toBe("1 1");
    expect(path.css.get("visibility")).toBe("visible");
    tl.time(2);
    expect(path.css.get("stroke-dashoffset")).toBe("0");
  });
});

describe("time offset", () => {
  it("a timeline with an offset equals the matching slice of the full timeline", () => {
    const build = (offset: number, duration: number) => {
      const target = { x: 0 };
      const tl = new Timeline({ duration, offset, resolve: none });
      tl.fromTo(target, { x: 0 }, { x: 100 }, { at: 1, duration: 2, ease: "out" });
      tl.fromTo(target, { x: 100 }, { x: 40 }, { at: 3.5, duration: 1, ease: "in" });
      return { target, tl };
    };
    const full = build(0, 5);
    const slice = build(2.5, 2);
    for (const t of [0, 0.25, 0.5, 1, 1.5, 2]) {
      full.tl.time(2.5 + t);
      slice.tl.time(t);
      expect(slice.target.x).toBe(full.target.x);
    }
  });
});

describe("camera", () => {
  it("identity is none and zoom pivots on the focus point", () => {
    expect(cameraTransform({ x: 0, y: 0, zoom: 1, rotate: 0, fx: 0.5, fy: 0.5 }, 1000, 500)).toBe(
      "none",
    );
    const css = cameraTransform({ x: 0, y: 0, zoom: 2, rotate: 0, fx: 0.5, fy: 0.5 }, 1000, 500);
    expect(css).toBe("translate(500px, 250px) rotate(0deg) scale(2) translate(-500px, -250px)");
  });

  it("pans in canvas shares and moves content the opposite way", () => {
    const css = cameraTransform({ x: 0.1, y: 0, zoom: 1, rotate: 0, fx: 0.5, fy: 0.5 }, 1000, 500);
    expect(css).toContain("translate(-600px, -250px)");
  });

  it("animates through a timeline and is the same whichever way you seek", () => {
    const world = fakeElement();
    const tl = new Timeline({ duration: 4, resolve: none });
    const camera = new Camera(tl, world, { width: 1000, height: 500 });
    camera.move({ at: 1, duration: 2, to: { zoom: 2, x: 0.1 }, ease: "drift" });
    tl.time(2);
    const mid = world.css.get("transform");
    tl.time(4);
    tl.time(0);
    expect(world.css.get("transform")).toBe("none");
    tl.time(2);
    expect(world.css.get("transform")).toBe(mid);
    expect(world.css.get("transform-origin")).toBe("0 0");
    expect(mid).toContain("scale(1.5)");
    expect(camera.state.zoom).toBe(1.5);
  });
});

describe("groupByLine", () => {
  it("groups items that share a top edge", () => {
    expect(groupByLine([0, 0, 1, 40, 40, 80])).toEqual([[0, 1, 2], [3, 4], [5]]);
    expect(groupByLine([])).toEqual([]);
    expect(groupByLine([10, 14, 15], 5)).toEqual([[0, 1, 2]]);
  });
});

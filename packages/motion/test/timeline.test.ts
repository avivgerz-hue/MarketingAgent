import { describe, expect, it } from "vitest";
import { createRandom, shutterTime, Timeline } from "../src/index.js";

/** A stand in for a DOM element that records the CSS it is given. */
function fakeElement() {
  const style = new Map<string, string>();
  return {
    style: {
      setProperty: (name: string, value: string) => void style.set(name, value),
      getPropertyValue: (name: string) => style.get(name) ?? "",
    },
    css: style,
  };
}

const none = () => [] as unknown[];

describe("Timeline values", () => {
  it("holds the start value before a tween, interpolates during, holds the end after", () => {
    const target = { x: 0 };
    const tl = new Timeline({ duration: 10, resolve: none });
    tl.fromTo(target, { x: 100 }, { x: 200 }, { at: 2, duration: 4, ease: "drift" });
    tl.time(0);
    expect(target.x).toBe(100);
    tl.time(2);
    expect(target.x).toBe(100);
    tl.time(4);
    expect(target.x).toBe(150);
    tl.time(6);
    expect(target.x).toBe(200);
    tl.time(9);
    expect(target.x).toBe(200);
  });

  it("to() starts from the property's current value and chains from the previous end", () => {
    const target = { x: 10 };
    const tl = new Timeline({ duration: 10, resolve: none });
    tl.to(target, { x: 20 }, { at: 0, duration: 2, ease: "drift" });
    tl.to(target, { x: 40 }, { at: 3, duration: 2, ease: "drift" });
    tl.time(1);
    expect(target.x).toBe(15);
    tl.time(2.5);
    expect(target.x).toBe(20);
    tl.time(4);
    expect(target.x).toBe(30);
  });

  it("set() steps at an instant", () => {
    const target = { opacity: 0 };
    const tl = new Timeline({ duration: 5, resolve: none });
    tl.set(target, { opacity: 1 }, 2);
    tl.time(1.99);
    expect(target.opacity).toBe(0);
    tl.time(2);
    expect(target.opacity).toBe(1);
  });

  it("is a pure function of time: seeking in any order gives the same result", () => {
    const build = () => {
      const target = { x: 0, y: 0 };
      const tl = new Timeline({ duration: 8, resolve: none });
      tl.fromTo(target, { x: 0, y: 5 }, { x: 100, y: -5 }, { at: 1, duration: 3, ease: "out" });
      tl.to(target, { x: 300 }, { at: 5, duration: 2, ease: "inOut" });
      return { target, tl };
    };
    const reference = build();
    const shuffled = build();
    const random = createRandom("seek-order");
    const times = Array.from({ length: 60 }, () => Number(random.range(0, 8).toFixed(3)));

    const expected = new Map<number, { x: number; y: number }>();
    for (const t of times) {
      reference.tl.time(t);
      expected.set(t, { ...reference.target });
    }
    for (const t of random.shuffle(times)) {
      shuffled.tl.time(t);
      expect({ ...shuffled.target }).toEqual(expected.get(t));
    }
  });

  it("staggers targets", () => {
    const targets = [{ v: 0 }, { v: 0 }, { v: 0 }];
    const tl = new Timeline({ duration: 5, resolve: none });
    tl.fromTo(targets, { v: 0 }, { v: 1 }, { at: 0, duration: 1, ease: "drift", stagger: 0.5 });
    tl.time(1);
    expect(targets.map((t) => t.v)).toEqual([1, 0.5, 0]);
    const reversed = [{ v: 0 }, { v: 0 }];
    const tl2 = new Timeline({ duration: 5, resolve: none });
    tl2.fromTo(
      reversed,
      { v: 0 },
      { v: 1 },
      {
        at: 0,
        duration: 1,
        ease: "drift",
        stagger: { each: 0.5, from: "end" },
      },
    );
    tl2.time(0.5);
    expect(reversed.map((t) => t.v)).toEqual([0, 0.5]);
  });

  it("rejects overlapping tweens on the same property of the same target", () => {
    const target = { x: 0 };
    const tl = new Timeline({ duration: 5, resolve: none });
    tl.fromTo(target, { x: 0 }, { x: 1 }, { at: 0, duration: 2 });
    expect(() => tl.fromTo(target, { x: 0 }, { x: 1 }, { at: 1, duration: 2 })).toThrow(
      /same time/,
    );
    expect(() => tl.fromTo(target, { x: 1 }, { x: 2 }, { at: 2, duration: 1 })).not.toThrow();
  });

  it("rejects bad input with clear messages", () => {
    expect(() => new Timeline({ duration: 0 })).toThrow(/greater than 0/);
    const tl = new Timeline({ duration: 5, resolve: none });
    expect(() => tl.to({}, { x: 1 }, { at: 0, duration: 1 })).toThrow(/no starting value/);
    expect(() => tl.fromTo({}, { x: 0 }, { x: 1 }, { at: 0, duration: 0 })).toThrow(/duration/);
  });
});

describe("Timeline on elements", () => {
  it("writes css properties with units and composes transforms into one value", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 4, resolve: none });
    tl.fromTo(
      el,
      { x: 0, yPercent: 100, scale: 1 },
      { x: 40, yPercent: 0, scale: 2 },
      {
        at: 0,
        duration: 2,
        ease: "drift",
      },
    );
    tl.fromTo(
      el,
      { opacity: 0, width: 100 },
      { opacity: 1, width: 200 },
      {
        at: 0,
        duration: 2,
        ease: "drift",
      },
    );
    tl.time(1);
    expect(el.css.get("transform")).toBe("translate(20px, 0px) translate(0%, 50%) scale(1.5)");
    expect(el.css.get("opacity")).toBe("0.5");
    expect(el.css.get("width")).toBe("150px");
    tl.time(4);
    expect(el.css.get("transform")).toBe("translate(40px, 0px) scale(2)");
  });

  it("returns transform to none at identity", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 2, resolve: none });
    tl.fromTo(el, { x: 10 }, { x: 0 }, { at: 0, duration: 1, ease: "drift" });
    tl.time(2);
    expect(el.css.get("transform")).toBe("none");
  });

  it("blends string values such as filters and colours", () => {
    const el = fakeElement();
    const tl = new Timeline({ duration: 2, resolve: none });
    tl.fromTo(
      el,
      { filter: "blur(10px)", color: "#000000" },
      { filter: "blur(0px)", color: "#ffffff" },
      {
        at: 0,
        duration: 1,
        ease: "drift",
      },
    );
    tl.time(0.5);
    expect(el.css.get("filter")).toBe("blur(5px)");
    tl.time(1);
    expect(el.css.get("color")).toBe("#ffffff");
  });

  it("resolves selectors through the supplied resolver", () => {
    const el = fakeElement();
    const tl = new Timeline({
      duration: 2,
      resolve: (selector) => (selector === "#title" ? [el] : []),
    });
    tl.fromTo("#title", { opacity: 0 }, { opacity: 1 }, { at: 0, duration: 1, ease: "drift" });
    tl.time(0.5);
    expect(el.css.get("opacity")).toBe("0.5");
  });

  it("reads initial values through readInitial for to()", () => {
    const el = fakeElement();
    const tl = new Timeline({
      duration: 2,
      resolve: none,
      readInitial: (_target, property) => (property === "opacity" ? 0.2 : undefined),
    });
    tl.to(el, { opacity: 1 }, { at: 0, duration: 1, ease: "drift" });
    tl.time(0);
    expect(el.css.get("opacity")).toBe("0.2");
  });
});

describe("Timeline adapter surface used by the HyperFrames runtime", () => {
  it("exposes duration, time, seek, progress and inert play controls", () => {
    const tl = new Timeline({ duration: 4, resolve: none });
    expect(tl.duration()).toBe(4);
    expect(tl.totalDuration()).toBe(4);
    expect(tl.seek(1)).toBe(tl);
    expect(tl.time()).toBe(1);
    expect(tl.totalTime(3)).toBe(tl);
    expect(tl.progress()).toBe(0.75);
    tl.progress(0.5);
    expect(tl.time()).toBe(2);
    expect(tl.time(99).time()).toBe(4);
    expect(tl.time(-5).time()).toBe(0);
    expect(tl.play()).toBe(tl);
    expect(tl.pause()).toBe(tl);
    expect(tl.paused()).toBe(true);
    expect(tl.getChildren()).toEqual([]);
    expect(tl.isActive()).toBe(false);
    expect(tl.timeScale()).toBe(1);
  });
});

describe("the open shutter", () => {
  it("squeezes the captured sub-frames into the open part of each output frame", () => {
    // 30 fps with 2 captures per frame, 180 degrees: the second one is taken an eighth of a frame in.
    const shutter = { fps: 30, ratio: 0.5 };
    const times = [0, 1, 2, 3].map((i) => shutterTime(Number((i / 60).toFixed(6)), shutter));
    expect(times[0]).toBeCloseTo(0, 5);
    expect(times[1]).toBeCloseTo(1 / 120, 5);
    expect(times[2]).toBeCloseTo(1 / 30, 5);
    expect(times[3]).toBeCloseTo(1 / 30 + 1 / 120, 5);
  });

  it("never steps back a frame when the capture clock is rounded", () => {
    const shutter = { fps: 30, ratio: 0.5 };
    for (let frame = 0; frame < 900; frame += 1) {
      const time = Number((frame / 30).toFixed(6));
      expect(shutterTime(time, shutter)).toBeCloseTo(frame / 30, 4);
    }
  });
});

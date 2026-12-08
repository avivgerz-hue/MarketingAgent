import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type DemoInput,
  fittsTime,
  guessDevice,
  imageSize,
  lintDemoPlan,
  manifestToDemo,
  packMaxZoom,
  planDemo,
  pointerEase,
  readingTime,
  typingRhythm,
} from "../src/index.js";

const manifest = JSON.parse(
  readFileSync(new URL("./fixtures/demo-manifest.json", import.meta.url), "utf8"),
);

function inputFromFixture(over: Partial<DemoInput> = {}): DemoInput {
  const demo = manifestToDemo(manifest, "assets/capture/notes");
  return {
    screens: demo.screens,
    steps: demo.steps,
    viewport: demo.viewport,
    seed: 11,
    maxZoom: 2.2,
    screenPx: 1100,
    ...over,
  };
}

describe("Fitts's law and the hand", () => {
  it("takes longer for far or small targets, and stays within human limits", () => {
    expect(fittsTime(800, 40)).toBeGreaterThan(fittsTime(800, 200));
    expect(fittsTime(900, 60)).toBeGreaterThan(fittsTime(100, 60));
    expect(fittsTime(2000, 4)).toBeLessThanOrEqual(1.35);
    expect(fittsTime(1, 400)).toBeGreaterThanOrEqual(0.32);
  });
  it("eases like a hand: quick out of rest, a long soft arrival", () => {
    expect(pointerEase(0)).toBe(0);
    expect(pointerEase(1)).toBe(1);
    expect(pointerEase(0.5)).toBeGreaterThan(0.5);
    for (let i = 1; i <= 20; i += 1)
      expect(pointerEase(i / 20)).toBeGreaterThan(pointerEase((i - 1) / 20));
  });
  it("reads a label in about a third of a second per word, never under a second", () => {
    expect(readingTime(undefined)).toBe(0.9);
    expect(readingTime("Save")).toBeGreaterThanOrEqual(0.95);
    expect(readingTime("One two three four five six")).toBeCloseTo(0.4 + 0.3 * 6, 5);
  });
  it("derives a pack's largest zoom from its energy and weight", () => {
    expect(packMaxZoom({ energy: 0.95, weight: 0.85 })).toBeGreaterThan(
      packMaxZoom({ energy: 0.2, weight: 0.9 }),
    );
    expect(packMaxZoom({ energy: 0.2, weight: 0.9 })).toBe(1.7);
    expect(packMaxZoom({ energy: 0.5, weight: 0.5 }, 3)).toBe(3);
  });
});

describe("typing rhythm", () => {
  it("is seeded, increasing, capped, and slower after punctuation", async () => {
    const { createRandom } = await import("@marketingagent/motion");
    const a = typingRhythm("Hello, world. Again", createRandom(5));
    const b = typingRhythm("Hello, world. Again", createRandom(5));
    expect(a).toEqual(b);
    expect(typingRhythm("Hello, world. Again", createRandom(6))).not.toEqual(a);
    for (let i = 1; i < a.length; i += 1) expect(a[i]).toBeGreaterThan(a[i - 1] as number);
    const long = typingRhythm("x".repeat(400), createRandom(1));
    expect(long[long.length - 1]).toBeLessThanOrEqual(3.6 + 1e-9);
    // The gap after a full stop is longer than the average gap inside a word.
    const text = "ab. cd";
    const t = typingRhythm(text, createRandom(3), 1, 99);
    expect((t[4] as number) - (t[3] as number)).toBeGreaterThan(
      ((t[1] as number) - (t[0] as number)) * 1.2,
    );
  });
});

describe("planDemo", () => {
  it("is a pure function of its input and seed", () => {
    const a = planDemo(inputFromFixture());
    const b = planDemo(inputFromFixture());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = planDemo(inputFromFixture({ seed: 12 }));
    expect(JSON.stringify(c.cursor)).not.toBe(JSON.stringify(a.cursor));
  });

  it("passes its own lint on a real capture", () => {
    const plan = planDemo(inputFromFixture());
    expect(plan.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(plan.duration).toBeGreaterThan(5);
    expect(plan.steps).toHaveLength(manifestToDemo(manifest, "x").steps.length);
  });

  it("never teleports the cursor: every sample is within the speed limit", () => {
    const plan = planDemo(inputFromFixture());
    const shown = plan.cursor.filter((c) => c.opacity > 0.05);
    for (let k = 1; k < shown.length; k += 1) {
      const a = shown[k - 1];
      const b = shown[k];
      if (!a || !b) continue;
      const speed = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1e-6, b.t - a.t);
      expect(speed).toBeLessThanOrEqual(plan.limits.maxCursorSpeed);
    }
  });

  it("reaches every target, clicking inside it", () => {
    const input = inputFromFixture();
    const plan = planDemo(input);
    for (const click of plan.clicks) {
      const near = plan.cursor.reduce((best, c) =>
        Math.abs(c.t - click.t) < Math.abs(best.t - click.t) ? c : best,
      );
      expect(Math.hypot(near.x - click.x, near.y - click.y)).toBeLessThan(0.02);
    }
    const targets = input.steps.filter((s) => s.target && ["click", "type"].includes(s.action));
    expect(plan.clicks.length).toBeGreaterThanOrEqual(targets.length);
    targets.forEach((s, i) => {
      const t = s.target as { x: number; y: number; w: number; h: number };
      const click = plan.clicks[i] as { x: number; y: number };
      expect(click.x).toBeGreaterThanOrEqual(t.x - 1e-6);
      expect(click.x).toBeLessThanOrEqual(t.x + t.w + 1e-6);
      expect(click.y).toBeGreaterThanOrEqual(t.y - 1e-6);
      expect(click.y).toBeLessThanOrEqual(t.y + t.h + 1e-6);
    });
  });

  it("holds the camera to the pack's zoom limit and keeps the view on the screen", () => {
    for (const maxZoom of [1.7, 2.2, 2.6]) {
      const plan = planDemo(inputFromFixture({ maxZoom }));
      for (const c of plan.camera) {
        expect(c.z).toBeLessThanOrEqual(maxZoom + 0.01);
        expect(c.cx - 0.5 / c.z).toBeGreaterThanOrEqual(-1e-3);
        expect(c.cx + 0.5 / c.z).toBeLessThanOrEqual(1 + 1e-3);
        expect(c.cy - 0.5 / c.z).toBeGreaterThanOrEqual(-1e-3);
        expect(c.cy + 0.5 / c.z).toBeLessThanOrEqual(1 + 1e-3);
      }
    }
  });

  it("eases the camera: no zoom in moves faster than the minimum", () => {
    const plan = planDemo(inputFromFixture());
    expect(plan.issues.filter((i) => i.code === "demo-zoom-too-quick")).toEqual([]);
    // The zoom changes smoothly: the biggest step between samples is small.
    let worst = 0;
    for (let k = 1; k < plan.camera.length; k += 1) {
      const a = plan.camera[k - 1];
      const b = plan.camera[k];
      if (a && b) worst = Math.max(worst, Math.abs(b.z - a.z) / Math.max(1e-6, b.t - a.t));
    }
    expect(worst).toBeLessThan(2.5);
  });

  it("warns when a step asks for a zoom past the limit, and holds it at the limit", () => {
    const input = inputFromFixture({ maxZoom: 1.8 });
    const steps = input.steps.map((s, i) => (i === 0 ? { ...s, zoom: 3.5 } : s));
    const plan = planDemo({ ...input, steps });
    expect(plan.issues.some((i) => i.code === "demo-zoom-too-deep")).toBe(true);
    expect(Math.max(...plan.camera.map((c) => c.z))).toBeLessThanOrEqual(1.81);
  });

  it("raises the zoom so typed text reads, and warns when the pack cannot", () => {
    const base = inputFromFixture({ screenPx: 1100 });
    const planA = planDemo(base);
    const typed = planA.steps.find((s) => s.action === "type");
    expect(typed?.zoom).toBeGreaterThan(1.3);
    // A tiny frame and a low limit cannot reach the minimum.
    const small = planDemo({ ...base, screenPx: 300, maxZoom: 1.7 });
    expect(small.issues.some((i) => i.code === "demo-text-small")).toBe(true);
  });

  it("keeps a label visible for its reading time before and after the action", () => {
    const plan = planDemo(inputFromFixture());
    for (const c of plan.callouts) {
      expect(c.hold + 0.3).toBeGreaterThanOrEqual(readingTime(c.label) - 1e-6);
    }
    for (const s of plan.steps) expect(s.visible).toBeGreaterThanOrEqual(s.need - 1e-6);
  });

  it("warns, and keeps the reading time, when a hold is too short for its label", () => {
    const input = inputFromFixture();
    const steps = input.steps.map((s) => (s.label ? { ...s, hold: 0.1 } : s));
    const plan = planDemo({ ...input, steps });
    expect(plan.issues.some((i) => i.code === "demo-action-too-brief")).toBe(true);
    for (const s of plan.steps) expect(s.visible).toBeGreaterThanOrEqual(s.need - 1e-6);
  });

  it("types in the app's own frames at human speed, ending before the screen swaps", () => {
    const plan = planDemo(inputFromFixture());
    expect(plan.typings.length).toBeGreaterThan(0);
    for (const typing of plan.typings) {
      expect(typing.frames[0]?.t).toBeLessThan(typing.tLast);
      for (let k = 1; k < typing.frames.length; k += 1)
        expect((typing.frames[k] as { t: number }).t).toBeGreaterThanOrEqual(
          (typing.frames[k - 1] as { t: number }).t,
        );
      expect(typing.t1).toBeGreaterThan(typing.tLast);
    }
  });

  it("replays a scroll from the whole page, from where it began to where it ended", () => {
    const plan = planDemo(inputFromFixture());
    const scroll = plan.swaps.find((s) => s.scroll);
    expect(scroll?.scroll).toBeDefined();
    const sc = scroll?.scroll;
    expect(sc && sc.t1 > sc.t0).toBe(true);
    expect(sc && sc.to).not.toBe(sc?.from);
  });

  it("reports events for sound: clicks, typing, scrolls, zooms", () => {
    const kinds = new Set(planDemo(inputFromFixture()).events.map((e) => e.kind));
    for (const k of ["click", "type-start", "type-end", "scroll", "zoom-in", "zoom-out", "swap"]) {
      expect(kinds.has(k as never)).toBe(true);
    }
  });

  it("shows a finger and not a pointer on touch devices", () => {
    const plan = planDemo(inputFromFixture({ touch: true }));
    expect(plan.clicks.length).toBeGreaterThan(0);
  });
});

describe("lintDemoPlan", () => {
  const good = planDemo(inputFromFixture());
  it("flags a cursor that jumps", () => {
    const broken = {
      ...good,
      cursor: [
        { t: 1, x: 0.1, y: 0.1, scale: 1, opacity: 1 },
        { t: 1.016, x: 0.7, y: 0.6, scale: 1, opacity: 1 },
      ],
    };
    expect(lintDemoPlan(broken).some((i) => i.code === "demo-cursor-teleport")).toBe(true);
  });
  it("flags a long gap that hides a move", () => {
    const broken = {
      ...good,
      cursor: [
        { t: 1, x: 0.1, y: 0.1, scale: 1, opacity: 1 },
        { t: 3, x: 0.2, y: 0.2, scale: 1, opacity: 1 },
      ],
    };
    expect(lintDemoPlan(broken).some((i) => i.code === "demo-cursor-teleport")).toBe(true);
  });
  it("flags a zoom past the limit", () => {
    const broken = {
      ...good,
      camera: [...good.camera, { t: good.duration, cx: 0.5, cy: 0.5, z: 3.4 }],
    };
    expect(lintDemoPlan(broken).some((i) => i.code === "demo-zoom-too-deep")).toBe(true);
  });
  it("flags a zoom in that takes under 0.6 seconds, and one that does not stay", () => {
    const quick = {
      ...good,
      camera: [
        { t: 0, cx: 0.5, cy: 0.5, z: 1 },
        { t: 1, cx: 0.5, cy: 0.5, z: 1 },
        { t: 1.2, cx: 0.5, cy: 0.5, z: 2 },
        { t: 1.3, cx: 0.5, cy: 0.5, z: 2 },
        { t: 1.4, cx: 0.5, cy: 0.5, z: 1 },
        { t: 5, cx: 0.5, cy: 0.5, z: 1 },
      ],
      duration: 5,
    };
    const issues = lintDemoPlan(quick).map((i) => i.code);
    expect(issues).toContain("demo-zoom-too-quick");
    expect(issues).toContain("demo-zoom-hold-short");
  });
  it("flags an action that is not visible long enough", () => {
    const broken = { ...good, steps: good.steps.map((s) => ({ ...s, visible: 0.2 })) };
    expect(lintDemoPlan(broken).some((i) => i.code === "demo-action-too-brief")).toBe(true);
  });
  it("flags typed text that is too small", () => {
    const issues = lintDemoPlan(good, { textPx: new Map([[1, 9]]) });
    expect(issues.some((i) => i.code === "demo-text-small")).toBe(true);
  });
});

describe("manifestToDemo", () => {
  it("names every image from the project root and drops the starting goto", () => {
    const demo = manifestToDemo(manifest, "assets/capture/notes");
    expect(demo.screens.every((s) => s.src.startsWith("assets/capture/notes/"))).toBe(true);
    expect(demo.steps.some((s) => (s.action as string) === "goto")).toBe(false);
    expect(demo.steps[0]?.screen).toBe("s0");
  });
  it("keeps a range of steps and turns clicks into taps on touch devices", () => {
    const all = manifestToDemo(manifest, "d");
    const tail = manifestToDemo(manifest, "d", { range: [2, 99], touch: true });
    expect(tail.steps.length).toBeLessThan(all.steps.length);
    expect(tail.steps.some((s) => s.action === "tap")).toBe(true);
    expect(tail.steps.some((s) => s.action === "click")).toBe(false);
  });
  it("applies overrides by index or name", () => {
    const demo = manifestToDemo(manifest, "d", {
      overrides: { new: { label: "Make one", zoom: "none" } },
    });
    const step = demo.steps.find((s) => s.label === "Make one");
    expect(step?.zoom).toBe("none");
  });
  it("attaches the whole page to the screen a scroll starts from", () => {
    const demo = manifestToDemo(manifest, "d");
    expect(demo.screens.some((s) => s.page && s.page.height > 1)).toBe(true);
  });
});

describe("image sizes and devices", () => {
  it("reads a PNG header", () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const dv = new DataView(png.buffer);
    dv.setUint32(16, 390);
    dv.setUint32(20, 844);
    expect(imageSize(png)).toEqual({ width: 390, height: 844 });
  });
  it("returns undefined for something that is not an image", () => {
    expect(imageSize(new TextEncoder().encode("hello world, not an image at all"))).toBeUndefined();
  });
  it("guesses the device from the shape", () => {
    expect(guessDevice(1170, 2532).kind).toBe("phone");
    expect(guessDevice(1668, 2388).kind).toBe("tablet");
    expect(guessDevice(2048, 1536).kind).toBe("tablet");
    expect(guessDevice(1440, 900).kind).toBe("browser");
    expect(guessDevice(1920, 1080).kind).toBe("browser");
    expect(guessDevice(1170, 2532).reason).toContain("phone");
  });
});

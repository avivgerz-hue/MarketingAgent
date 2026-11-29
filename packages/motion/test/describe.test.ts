import { describe, expect, it } from "vitest";
import { describeScene, easeFromName, easeNameOf, eases, type ScenePlan } from "../src/index.js";

const layer = (
  id: string,
  extra: Partial<ScenePlan["layers"][number]> = {},
): ScenePlan["layers"][number] => ({
  id,
  selector: `#${id}`,
  size: { width: 400, height: 100 },
  units: { words: `#${id} .w` },
  ...extra,
});

const plan = (layers: ScenePlan["layers"]): ScenePlan => ({ duration: 4, offset: 0, layers });

describe("describeScene", () => {
  it("lists every track of every piece with its keyframes and ease name", () => {
    const d = describeScene(
      plan([
        layer("a", {
          in: {
            preset: "rise",
            at: 0.2,
            duration: 0.6,
            ease: "outExpo",
            unit: "words",
            stagger: 0.1,
          },
        }),
      ]),
      { a: { words: 3 } },
    );
    const y = d.tracks.filter((t) => t.property === "yPercent");
    expect(y.length).toBe(3);
    expect(y[1]?.segments[0]?.start).toBeCloseTo(0.3, 6);
    expect(y[0]?.segments[0]?.ease).toBe("outExpo");
    expect(d.conflicts).toEqual([]);
  });

  it("finds two animations on one property at once, naming the layer", () => {
    const d = describeScene(
      plan([
        layer("pulse", {
          in: { preset: "pop", at: 0.2, duration: 0.8, ease: "spring", unit: "block" },
          during: [{ preset: "bump", at: 0.5, duration: 0.5, ease: "out", unit: "block" }],
        }),
      ]),
    );
    expect(d.conflicts.length).toBe(1);
    expect(d.conflicts[0]?.layer).toBe("pulse");
    expect(d.conflicts[0]?.message).toContain('"scale"');
  });

  it("names the springs that an overshoot makes, and can draw them again from the name", () => {
    const d = describeScene(
      plan([
        layer("p", {
          in: {
            preset: "pop",
            at: 0,
            duration: 0.5,
            ease: "spring",
            unit: "block",
            overshoot: 0.2,
          },
        }),
      ]),
    );
    const name = d.tracks[0]?.segments[0]?.ease ?? "";
    expect(name).toBe("spring:0.2");
    const f = easeFromName(name);
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => f(i / 49)))).toBeGreaterThan(1.05);
    expect(easeNameOf(eases.outExpo)).toBe("outExpo");
  });

  it("follows the camera as one track set", () => {
    const d = describeScene({
      duration: 4,
      offset: 0,
      layers: [],
      camera: {
        world: "#w",
        layers: [{ world: "#w2", factor: 1.3 }],
        size: { width: 100, height: 100 },
        moves: [{ at: 0, duration: 4, to: { zoom: 1.04 }, ease: "drift" }],
      },
    });
    const zoom = d.tracks.filter((t) => t.unit === "camera" && t.property === "zoom");
    expect(zoom.length).toBe(1);
    expect(zoom[0]?.segments[0]?.to).toBeCloseTo(1.04, 6);
  });
});

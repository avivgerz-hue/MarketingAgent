import { describe, expect, it } from "vitest";
import { formatColor, interpolate, mixColors, parseColor, planSplit } from "../src/index.js";

describe("interpolate", () => {
  it("blends numbers", () => {
    expect(interpolate(0, 10, 0.25)).toBe(2.5);
  });

  it("blends numbers inside matching strings", () => {
    expect(interpolate("blur(8px)", "blur(0px)", 0.5)).toBe("blur(4px)");
    expect(interpolate("inset(0% 100% 0% 0%)", "inset(0% 0% 0% 0%)", 0.25)).toBe(
      "inset(0% 75% 0% 0%)",
    );
  });

  it("blends colours", () => {
    expect(interpolate("#000000", "#ffffff", 0)).toBe("rgb(0, 0, 0)");
    expect(interpolate("#000000", "#ffffff", 1)).toBe("rgb(255, 255, 255)");
    expect(interpolate("#ff0000", "#0000ff", 0.5)).not.toBe("rgb(128, 0, 128)");
  });

  it("switches at the halfway point when shapes differ", () => {
    expect(interpolate("auto", "10px", 0.4)).toBe("auto");
    expect(interpolate("auto", "10px", 0.6)).toBe("10px");
  });
});

describe("colour", () => {
  it("parses hex and rgb forms", () => {
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#ff5a2c")).toEqual({ r: 255, g: 90, b: 44, a: 1 });
    expect(parseColor("rgba(10, 20, 30, 0.5)")).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor("#00000080")?.a).toBeCloseTo(0.502, 2);
    expect(parseColor("not a colour")).toBeUndefined();
  });

  it("round trips through OKLab without drifting", () => {
    const start = parseColor("#ff5a2c");
    expect(start).toBeDefined();
    if (!start) return;
    expect(formatColor(mixColors(start, start, 0.5))).toBe("rgb(255, 90, 44)");
  });
});

describe("planSplit", () => {
  it("splits words and characters", () => {
    const plan = planSplit("Hello big world");
    expect(plan.words.map((w) => w.text)).toEqual(["Hello", "big", "world"]);
    expect(plan.words[0]?.chars).toEqual(["H", "e", "l", "l", "o"]);
  });

  it("keeps accents and emoji clusters whole", () => {
    expect(planSplit("éa").words[0]?.chars).toEqual(["é", "a"]);
    expect(planSplit("hi 👍🏽").words[1]?.chars).toEqual(["👍🏽"]);
  });
});

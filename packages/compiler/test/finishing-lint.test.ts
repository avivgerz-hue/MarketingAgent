import type { VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { compileFilm } from "../src/index.js";
import { film, noAssets } from "./fixtures.js";

const compile = (video: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9") =>
  compileFilm({ video, aspect, shortSide: 540, fps: 15, readAsset: noAssets });

const withFinish = (finish: Record<string, number>): VideoJson => ({
  ...film(),
  style: { pack: "cinematic-dark", overrides: { finish } },
});

describe("grain limit", () => {
  it("passes the pack's own grain", () => {
    const codes = compile(withFinish({})).diagnostics.map((d) => d.code);
    expect(codes).not.toContain("grain-over-limit");
  });

  it("errors on grain above the pack's ceiling, and says the number to use", () => {
    const found = compile(withFinish({ grain: 0.9 })).diagnostics.find(
      (d) => d.code === "grain-over-limit",
    );
    expect(found?.severity).toBe("error");
    expect(found?.message).toContain("0.9");
    expect(found?.fix).toContain("0.3");
  });

  it("takes grain exactly at the ceiling", () => {
    const codes = compile(withFinish({ grain: 0.3 })).diagnostics.map((d) => d.code);
    expect(codes).not.toContain("grain-over-limit");
  });
});

describe("letterbox", () => {
  const boxed = (): VideoJson => {
    const v = withFinish({ letterbox: 2.39 });
    return v;
  };

  it("keeps the canvas ratio and reports the window", () => {
    const result = compile(boxed());
    expect(result.canvas.letterbox).toBeCloseTo(2.39);
    expect(result.canvas.width / result.canvas.height).toBeCloseTo(16 / 9, 2);
  });

  it("flags text that sits in a bar instead of the window", () => {
    const v = boxed();
    v.scenes[0]?.layers?.push({
      id: "low",
      component: "text",
      props: { text: "Under the bar" },
      layout: { frame: "full", box: { col: 1, span: 12, row: 12, rows: 1 } },
    });
    const codes = compile(v).diagnostics.map((d) => d.code);
    expect(codes).toContain("outside-safe");
  });

  it("keeps template text inside the window", () => {
    const v = boxed();
    expect(compile(v).diagnostics.filter((d) => d.code === "outside-safe")).toEqual([]);
  });
});

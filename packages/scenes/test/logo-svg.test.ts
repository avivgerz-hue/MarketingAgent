import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  analyzeLogo,
  bakeParts,
  chooseReveal,
  circleIn,
  parseSvgLogo,
  parseTransform,
} from "../src/index.js";

const dir = fileURLToPath(new URL("../../../examples/logos/", import.meta.url));
const load = (name: string) => parseSvgLogo(readFileSync(`${dir}${name}.svg`, "utf8"));

/** The reveal each example logo is meant to get (see examples/logos/README.md). */
const EXPECTED: Record<string, string> = {
  orbit: "stroke",
  pulse: "stroke",
  bloom: "assemble",
  stack: "assemble",
  kite: "morph",
  leaf: "morph",
  wave: "sweep",
  gear: "sweep",
  ripple: "mask",
};

describe("svg logos", () => {
  it("covers every example logo", () => {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".svg"))
      .map((f) => f.replace(".svg", ""))
      .sort();
    expect(files).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const [name, style] of Object.entries(EXPECTED)) {
    it(`${name} is parsed into parts and gets the ${style} reveal`, () => {
      const parsed = load(name);
      expect(parsed.parts.length).toBeGreaterThan(0);
      for (const part of parsed.parts) {
        expect(part.d.length).toBeGreaterThan(0);
        expect(part.bbox.w).toBeGreaterThanOrEqual(0);
      }
      const analysis = analyzeLogo(parsed);
      expect(analysis.kind).toBe("vector");
      expect(chooseReveal(analysis).style).toBe(style);
    });
  }

  it("bakes every part into one path string and a circle to morph from", () => {
    const parsed = load("kite");
    expect(bakeParts(parsed.parts)).toMatch(/^M/);
    expect(circleIn(parsed.viewBox)).toMatch(/^M/);
  });

  it("applies nested transforms", () => {
    const m = parseTransform("translate(10 20) scale(2)");
    expect(m).toHaveLength(6);
    expect(parseTransform(undefined)).toEqual([1, 0, 0, 1, 0, 0]);
  });
});

describe("choosing a reveal for a bitmap or a wordmark", () => {
  it("never draws or takes apart a bitmap", () => {
    const square = analyzeLogo({ raster: { width: 400, height: 400 } });
    expect(square.kind).toBe("raster");
    expect(["mask", "sweep"]).toContain(chooseReveal(square, 0.9).style);
    expect(chooseReveal(square, 0.2).style).toBe("mask");
    const wide = analyzeLogo({ raster: { width: 900, height: 200 } });
    expect(chooseReveal(wide, 0.9).style).toBe("mask");
  });

  it("wipes a calm wordmark in and pops a lively one", () => {
    const word = analyzeLogo({ wordmark: true });
    expect(chooseReveal(word, 0.3).style).toBe("mask");
    expect(chooseReveal(word, 0.9).style).toBe("assemble");
  });

  it("always explains itself", () => {
    expect(chooseReveal(analyzeLogo(load("orbit"))).reason.length).toBeGreaterThan(10);
  });
});

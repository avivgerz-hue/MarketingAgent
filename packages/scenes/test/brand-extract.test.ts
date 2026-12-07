import { describe, expect, it } from "vitest";
import {
  buildColorSet,
  clusterPixels,
  colorDistance,
  contrastRatio,
  hexToOklch,
  hexToRgb,
  listBuiltInPacks,
  listFontFamilies,
  mapFont,
  nearestPack,
  nearestWeight,
  pickBrandColors,
  toneFrom,
} from "../src/index.js";

function pixels(parts: [string, number][]): Uint8Array {
  const total = parts.reduce((s, [, n]) => s + n, 0);
  const out = new Uint8Array(total * 4);
  let i = 0;
  for (const [hex, n] of parts) {
    const [r, g, b] = hexToRgb(hex);
    for (let k = 0; k < n; k++) out.set([r, g, b, 255], i++ * 4);
  }
  return out;
}

describe("mapFont", () => {
  it("keeps a bundled family as it is", () => {
    const m = mapFont('"Inter", sans-serif', 500, "text");
    expect(m).toMatchObject({ family: "Inter", exact: true, weight: 500 });
  });
  it("maps well known web fonts to the closest bundled family", () => {
    expect(mapFont("Helvetica Neue, Arial", 400, "text").family).toBe("Inter");
    expect(mapFont("Poppins, sans-serif", 600, "display").family).toBe("Plus Jakarta Sans");
    expect(mapFont("Georgia, serif", 400, "text").family).toBe("Source Serif 4");
    expect(mapFont("Fira Code, monospace", 400, "text").family).toBe("JetBrains Mono");
    expect(mapFont("Oswald, Impact", 700, "display").family).toBe("Bebas Neue");
    expect(mapFont("Comic Sans MS", 400, "text").family).toBe("Patrick Hand");
  });
  it("reads an unknown name for what it suggests, then falls back to the generic family", () => {
    expect(mapFont("Acme Mono Pro", 400, "text").family).toBe("JetBrains Mono");
    expect(mapFont("Zorb Rounded", 400, "text").family).toBe("Nunito");
    expect(mapFont("Zorb Script", 400, "display").family).toBe("Caveat");
    expect(mapFont("Mystery, system-ui", 400, "text").family).toBe("Inter");
    expect(mapFont("Mystery, serif", 700, "display").family).toBe("Fraunces");
    expect(mapFont(undefined, 400, "display").family).toBe("Archivo");
  });
  it("only ever returns a bundled family, with a weight it has", () => {
    const names = [
      "Zorb",
      "Lato",
      "Impact",
      "Courier New",
      "ui-rounded",
      "fantasy",
      "Playfair Display",
    ];
    for (const n of names)
      for (const slot of ["display", "text"] as const) {
        const m = mapFont(n, 650, slot);
        expect(listFontFamilies()).toContain(m.family);
        expect(nearestWeight(m.family, m.weight)).toBe(m.weight);
      }
  });
  it("moves a weight to one the family has", () => {
    expect(nearestWeight("Bebas Neue", 700)).toBe(400);
    expect(nearestWeight("Archivo", 1000)).toBe(900);
    expect(nearestWeight("Inter", 700)).toBe(600);
  });
});

describe("palette clustering", () => {
  it("counts a gradient once and orders by share", () => {
    const rgba = pixels([
      ["#f4f3ef", 600],
      ["#f3f2ee", 100],
      ["#d9201f", 150],
      ["#da2220", 50],
      ["#111111", 100],
    ]);
    const swatches = clusterPixels(rgba);
    expect(swatches.length).toBe(3);
    expect(swatches[0]?.hex).toMatch(/^#f[34]f[23]e[ef]$/);
    expect(swatches[0]?.share).toBeCloseTo(0.7, 1);
    expect(colorDistance(swatches[1]?.hex ?? "", "#d9201f")).toBeLessThan(0.03);
  });
  it("ignores transparent pixels and an empty image", () => {
    expect(clusterPixels(new Uint8Array(0))).toEqual([]);
    const rgba = new Uint8Array([10, 10, 10, 0, 200, 0, 0, 255]);
    expect(clusterPixels(rgba)).toHaveLength(1);
  });
});

describe("picking and fixing colors", () => {
  const sample = {
    background: "#f6f1e7",
    text: [{ hex: "#2b2a26", weight: 400 }],
    buttons: [{ hex: "#1f5d46", weight: 5000 }],
    links: [{ hex: "#2b2a26", weight: 5 }],
    headings: [{ hex: "#1b3a2e", weight: 30 }],
  };
  const swatches = clusterPixels(
    pixels([
      ["#f6f1e7", 800],
      ["#1f5d46", 60],
      ["#2b2a26", 40],
    ]),
  );
  it("takes the button fill as the accent and the page background as the ground", () => {
    const picked = pickBrandColors(swatches, sample);
    expect(picked.ground).toBe("#f6f1e7");
    expect(picked.mode).toBe("light");
    expect(picked.accent).toBe("#1f5d46");
    expect(picked.ink).toBe("#2b2a26");
    expect(picked.accent2).not.toBe(picked.accent);
  });
  it("finds a dark mode and a neutral ink when the page text has no contrast", () => {
    const picked = pickBrandColors(swatches, {
      ...sample,
      background: "#0b0d10",
      text: [{ hex: "#111111", weight: 10 }],
    });
    expect(picked.mode).toBe("dark");
    expect(contrastRatio(picked.ink, picked.ground)).toBeGreaterThan(7);
  });
  it("fixes every contrast pair and moves only lightness", () => {
    const picked = {
      ground: "#ffffff",
      ink: "#888888",
      accent: "#ffe14d",
      accent2: "#ccddff",
      mode: "light" as const,
      notes: [],
    };
    const { colors, fixes } = buildColorSet(picked);
    expect(contrastRatio(colors.ink, colors.ground)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(colors.muted, colors.ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.accent, colors.ground)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.accent2, colors.ground)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.ink, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(fixes.length).toBeGreaterThan(0);
    const hue = (hex: string) => hexToOklch(hex).h;
    expect(Math.abs(hue(colors.accent) - hue("#ffe14d"))).toBeLessThan(12);
  });
  it("leaves colors alone that already pass", () => {
    const { colors, fixes } = buildColorSet({
      ground: "#f6f1e7",
      ink: "#2b2a26",
      accent: "#1f5d46",
      accent2: "#5e456a",
      mode: "light",
      notes: [],
    });
    expect(fixes).toEqual([]);
    expect(colors.accent).toBe("#1f5d46");
  });
});

describe("tone and the nearest pack", () => {
  it("reads whole words, so wind is not win", () => {
    expect(toneFrom("Calm lamps to help you wind down", 0.1).words).not.toContain("bold");
    expect(toneFrom("Fun stickers that make you smile!", 0.15).words).toContain("playful");
    expect(toneFrom("Secure, compliant enterprise workflow", 0.1).words).toContain("professional");
    expect(toneFrom("", 0.1).words).toHaveLength(1);
  });
  it("picks a pack of the same mode with the same kind of type", () => {
    const packs = listBuiltInPacks().map((id) => ({
      id,
      ...((
        {
          "terminal-code": {
            mode: "dark",
            displayCategory: "mono",
            vector: { energy: 0.85, weight: 0.3 },
          },
          "editorial-serif": {
            mode: "light",
            displayCategory: "serif",
            vector: { energy: 0.25, weight: 0.55 },
          },
          "playful-cartoon": {
            mode: "light",
            displayCategory: "sans",
            vector: { energy: 0.7, weight: 0.25 },
          },
        } as Record<
          string,
          {
            mode: "light" | "dark";
            displayCategory: string;
            vector: { energy: number; weight: number };
          }
        >
      )[id] ?? {
        mode: "light" as const,
        displayCategory: "sans",
        vector: { energy: 0.5, weight: 0.5 },
      }),
    }));
    expect(
      nearestPack({ mode: "dark", displayCategory: "mono", energy: 0.8, weight: 0.2 }, packs).id,
    ).toBe("terminal-code");
    expect(
      nearestPack({ mode: "light", displayCategory: "serif", energy: 0.2, weight: 0.5 }, packs).id,
    ).toBe("editorial-serif");
  });
});

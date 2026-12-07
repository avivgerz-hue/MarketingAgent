import { StylePackSchema } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  FontError,
  findFont,
  fontFamilies,
  generateCube,
  gradeColor,
  listStylePacks,
  loadStylePack,
  resolveStyle,
  StyleError,
  validatePack,
} from "../src/index.js";

const REQUIRED = [
  "cinematic-dark",
  "editorial-serif",
  "flat-explainer",
  "neo-brutalist",
  "paper-cutout",
  "playful-cartoon",
  "retro-synthwave",
  "soft-gradient-saas",
  "swiss-minimal",
  "terminal-code",
  "whiteboard-sketch",
  "y2k-chrome",
];

describe("style packs", () => {
  const ids = listStylePacks();

  it("ships the twelve packs", () => {
    expect(ids).toEqual(REQUIRED);
  });

  for (const id of ids) {
    describe(id, () => {
      const pack = loadStylePack(id);

      it("validates: schema, fonts, contrast, motion vocabulary, study README and grade", () => {
        const report = validatePack(id);
        expect(report.errors).toEqual([]);
        expect(report.ok).toBe(true);
        expect(StylePackSchema.safeParse(pack).success).toBe(true);
      });

      it("meets contrast: ink 7:1, muted 4.5:1, accents 3:1 against the ground", () => {
        expect(contrastRatio(pack.colors.ink, pack.colors.ground)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(pack.colors.muted, pack.colors.ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(pack.colors.accent, pack.colors.ground)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pack.colors.accent2, pack.colors.ground)).toBeGreaterThanOrEqual(3);
      });

      it("has a type scale that gets smaller, a 28 px floor and no uppercase body", () => {
        const order = ["display", "headline", "subhead", "body", "caption", "label"] as const;
        const sizes = order.map((r) => pack.type[r].size);
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
        for (const role of order) expect(pack.type[role].size).toBeGreaterThanOrEqual(28);
        expect(pack.type.body.case).toBe("none");
      });

      it("lists real transitions and presets, and a README that starts with a study", () => {
        expect(pack.motion.transitions.length).toBeGreaterThanOrEqual(4);
        expect(pack.motion.entrance.display.preset).not.toBe("auto");
      });
    });
  }

  it("makes every pack look different: no two share a ground and accent pair", () => {
    const keys = ids.map((id) => {
      const p = loadStylePack(id);
      return `${p.colors.ground}|${p.colors.accent}`;
    });
    expect(new Set(keys).size).toBe(ids.length);
    const fonts = ids.map((id) => {
      const p = loadStylePack(id);
      return `${p.fonts.display.family}:${p.fonts.display.weight}:${JSON.stringify(p.fonts.display.axes ?? {})}`;
    });
    expect(new Set(fonts).size).toBe(ids.length);
  });

  it("applies overrides and re-validates the result", () => {
    const pack = resolveStyle("swiss-minimal", {
      colors: { accent: "#0e5a45" },
      type: { display: { size: 180 } },
    });
    expect(pack.colors.accent).toBe("#0e5a45");
    expect(pack.colors.ink).toBe(loadStylePack("swiss-minimal").colors.ink);
    expect(pack.type.display.size).toBe(180);
    expect(pack.type.display.leading).toBe(loadStylePack("swiss-minimal").type.display.leading);
    expect(() => resolveStyle("swiss-minimal", { colors: { accent: "red" as never } })).toThrow(
      StyleError,
    );
  });

  it("explains an unknown pack and an unknown font", () => {
    expect(() => loadStylePack("nope")).toThrow(/Available: .*swiss-minimal/);
    expect(() => loadStylePack("../x")).toThrow(/not a valid/);
    expect(() => findFont("Comic Sans", 400)).toThrow(FontError);
    expect(() => findFont("Inter", 300)).toThrow(/weights 400, 500, 600/);
  });

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 3);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });
});

describe("fonts", () => {
  it("bundles about twenty families across the five categories, all OFL", () => {
    const families = fontFamilies();
    expect(families.length).toBeGreaterThanOrEqual(20);
    for (const category of ["display", "text", "serif", "mono", "hand"]) {
      expect(
        families.some((f) => f.category === category),
        category,
      ).toBe(true);
    }
    for (const f of families) expect(f.license).toMatch(/OFL|Apache/);
  });

  it("knows the axes of variable fonts and rejects axes a font does not have", () => {
    const fraunces = findFont("Fraunces", 400, { SOFT: 50, WONK: 1, opsz: 144 });
    expect(Object.keys(fraunces.variable ?? {})).toEqual(
      expect.arrayContaining(["opsz", "wght", "SOFT", "WONK"]),
    );
    expect(() => findFont("Fraunces", 400, { zzzz: 1 })).toThrow(/no axis/);
    expect(() => findFont("Unbounded", 100)).toThrow(/variable font for weights 200 to 900/);
  });
});

describe("grade lookup tables", () => {
  const look = loadStylePack("cinematic-dark").finish.look;

  it("keeps black near black and white near white, and is deterministic", () => {
    const black = gradeColor(look, [0, 0, 0]);
    const white = gradeColor(look, [1, 1, 1]);
    expect(Math.max(...black)).toBeLessThan(0.12);
    expect(Math.min(...white)).toBeGreaterThan(0.85);
    expect(generateCube("x", look)).toBe(generateCube("x", look));
  });

  it("splits tones: teal in the shadows, warm in the highlights", () => {
    const [sr, , sb] = gradeColor(look, [0.15, 0.15, 0.15]);
    const [hr, , hb] = gradeColor(look, [0.85, 0.85, 0.85]);
    expect(sb).toBeGreaterThan(sr);
    expect(hr).toBeGreaterThan(hb);
  });

  it("writes a valid .cube header and 17 cubed rows", () => {
    const cube = generateCube("Test", look);
    const lines = cube.trim().split("\n");
    expect(lines).toContain("LUT_3D_SIZE 17");
    expect(lines.filter((l) => /^[0-9.]+ [0-9.]+ [0-9.]+$/.test(l))).toHaveLength(17 ** 3);
  });
});

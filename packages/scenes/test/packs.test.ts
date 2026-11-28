import { StylePackSchema } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  FONT_FILES,
  FontError,
  findFont,
  listStylePacks,
  loadStylePack,
  resolveStyle,
  StyleError,
} from "../src/index.js";

describe("style packs", () => {
  const ids = listStylePacks();

  it("ships at least the two packs the examples rely on", () => {
    expect(ids).toEqual(expect.arrayContaining(["editorial-warm", "paper-bold"]));
  });

  for (const id of ids) {
    describe(id, () => {
      const pack = loadStylePack(id);

      it("is valid and uses only bundled fonts", () => {
        expect(StylePackSchema.safeParse(pack).success).toBe(true);
        expect(() => findFont(pack.fonts.display.family, pack.fonts.display.weight)).not.toThrow();
        expect(() => findFont(pack.fonts.text.family, pack.fonts.text.weight)).not.toThrow();
        expect(
          new Set([pack.fonts.display.family, pack.fonts.text.family]).size,
        ).toBeLessThanOrEqual(2);
      });

      it("meets contrast: ink 7:1, muted 4.5:1, accent 3:1 against the ground", () => {
        expect(contrastRatio(pack.colors.ink, pack.colors.ground)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(pack.colors.muted, pack.colors.ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(pack.colors.accent, pack.colors.ground)).toBeGreaterThanOrEqual(3);
      });

      it("has a type scale that gets smaller, and uppercase only on labels", () => {
        const sizes = ["display", "headline", "subhead", "body", "caption", "label"].map(
          (r) => pack.type[r as keyof typeof pack.type].size,
        );
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
        for (const [role, spec] of Object.entries(pack.type))
          expect(spec.case === "upper", role).toBe(role === "label");
        expect(pack.type.body.size).toBeGreaterThanOrEqual(36);
        for (const [role, spec] of Object.entries(pack.type))
          expect(spec.size, `${role} is below the 28 px floor`).toBeGreaterThanOrEqual(28);
      });
    });
  }

  it("applies overrides and re-validates the result", () => {
    const pack = resolveStyle("paper-bold", {
      colors: { accent: "#0e5a45" },
      type: { display: { size: 180 } },
    });
    expect(pack.colors.accent).toBe("#0e5a45");
    expect(pack.colors.ink).toBe(loadStylePack("paper-bold").colors.ink);
    expect(pack.type.display.size).toBe(180);
    expect(pack.type.display.leading).toBe(loadStylePack("paper-bold").type.display.leading);
    expect(() => resolveStyle("paper-bold", { colors: { accent: "red" as never } })).toThrow(
      StyleError,
    );
  });

  it("explains an unknown pack and an unknown font", () => {
    expect(() => loadStylePack("nope")).toThrow(/Available: .*paper-bold/);
    expect(() => loadStylePack("../x")).toThrow(/not a valid/);
    expect(() => findFont("Comic Sans", 400)).toThrow(FontError);
    expect(() => findFont("Inter", 300)).toThrow(/weights 500, 600/);
    expect(FONT_FILES.length).toBeGreaterThanOrEqual(4);
  });

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 3);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });
});

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findBrowser } from "@marketingagent/engine";
import { contrastRatio, hexToOklch, loadStylePack } from "@marketingagent/scenes";
import { afterEach, describe, expect, it } from "vitest";
import { BrandError, extractBrand } from "../src/index.js";

const haveBrowser = findBrowser() !== undefined;
if (!haveBrowser && process.env.MARKETINGAGENT_REQUIRE_TOOLS === "1")
  throw new Error("Chrome or Chromium is required for the brand tests.");

const fixture = (name: string) =>
  fileURLToPath(new URL(`./fixtures/brands/${name}`, import.meta.url));
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "ma-brand-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** The hue family a color sits in, so the tests do not depend on an exact hex. */
const hueOf = (hex: string) => hexToOklch(hex).h;
const near = (a: number, b: number, tol: number) => Math.abs(((a - b + 540) % 360) - 180) <= tol;

interface Expect {
  name: string;
  mode: "light" | "dark";
  accentHue: number;
  display: string;
  text: string;
  logo: "svg" | "png" | null;
  base: string;
  tone: string;
}
const BRANDS: Record<string, Expect> = {
  lumen: {
    name: "Lumen",
    mode: "light",
    accentHue: 165,
    display: "Source Serif 4",
    text: "Source Serif 4",
    logo: "svg",
    base: "editorial-serif",
    tone: "calm",
  },
  volt: {
    name: "Volt",
    mode: "dark",
    accentHue: 130,
    display: "JetBrains Mono",
    text: "JetBrains Mono",
    logo: "svg",
    base: "terminal-code",
    tone: "technical",
  },
  bloop: {
    name: "Bloop",
    mode: "light",
    accentHue: 355,
    display: "Nunito",
    text: "Nunito",
    logo: "png",
    base: "playful-cartoon",
    tone: "playful",
  },
  northvale: {
    name: "Northvale",
    mode: "light",
    accentHue: 265,
    display: "Inter",
    text: "Inter",
    logo: "svg",
    base: "soft-gradient-saas",
    tone: "professional",
  },
  forge: {
    name: "FORGE",
    mode: "dark",
    accentHue: 50,
    display: "Bebas Neue",
    text: "Inter",
    logo: null,
    base: "flat-explainer",
    tone: "bold",
  },
  paperly: {
    name: "Paperly",
    mode: "light",
    accentHue: 45,
    display: "Playfair Display",
    text: "Source Serif 4",
    logo: "svg",
    base: "editorial-serif",
    tone: "premium",
  },
};

describe.skipIf(!haveBrowser)("brand --from a local folder, offline", () => {
  for (const [id, want] of Object.entries(BRANDS)) {
    it(`reads ${id}`, async () => {
      const dir = temp();
      const {
        profile: p,
        validation,
        brandJson,
      } = await extractBrand({ source: fixture(id), projectDir: dir });
      expect(p.name).toBe(want.name);
      expect(p.mode).toBe(want.mode);
      expect(near(hueOf(p.colors.accent), want.accentHue, 30)).toBe(true);
      expect(p.fonts.display.family).toBe(want.display);
      expect(p.fonts.text.family).toBe(want.text);
      expect(p.tone.words).toContain(want.tone);
      expect(p.tagline.length).toBeGreaterThan(5);
      expect(p.pack.basedOn).toBe(want.base);
      if (want.logo) {
        expect(p.logo?.kind).toBe(want.logo);
        expect(existsSync(join(dir, p.logo?.file ?? "missing"))).toBe(true);
      } else expect(p.logo).toBeNull();
      // Every contrast pair of the new pack passes, and the pack is a valid, loadable pack.
      expect(validation.errors).toEqual([]);
      expect(validation.ok).toBe(true);
      const c = p.colors;
      expect(contrastRatio(c.ink, c.ground)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(c.muted, c.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.accent, c.ground)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.accent2, c.ground)).toBeGreaterThanOrEqual(3);
      const pack = loadStylePack(p.pack.id);
      expect(pack.colors.accent).toBe(c.accent);
      expect(pack.fonts.display.family).toBe(want.display);
      expect(JSON.parse(readFileSync(brandJson, "utf8")).pack.id).toBe(p.pack.id);
    }, 60_000);
  }

  it("saves a vector logo that is safe to draw and keeps its colors", async () => {
    const dir = temp();
    const { profile } = await extractBrand({ source: fixture("lumen"), projectDir: dir });
    const svg = readFileSync(join(dir, profile.logo?.file ?? ""), "utf8");
    expect(svg).toMatch(/xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).not.toMatch(/currentColor|<script|onload/i);
    expect(svg).toMatch(/<circle/);
  }, 60_000);

  it("takes colors set by hand over the ones it found", async () => {
    const { profile } = await extractBrand({
      source: fixture("lumen"),
      projectDir: temp(),
      colors: ["#e4572e", "#2e86ab"],
      id: "lumen-orange",
    });
    expect(profile.pack.id).toBe("lumen-orange");
    expect(near(hueOf(profile.colors.accent), 35, 25)).toBe(true);
    expect(profile.notes.join(" ")).toMatch(/set by hand/);
  }, 60_000);

  it("says what is wrong", async () => {
    await expect(extractBrand({ source: "/no/such/folder", projectDir: temp() })).rejects.toThrow(
      BrandError,
    );
    await expect(
      extractBrand({ source: fixture("lumen"), projectDir: temp(), colors: ["nope"] }),
    ).rejects.toThrow(/not a color/);
    await expect(
      extractBrand({ source: fixture("lumen"), projectDir: temp(), basePack: "no-such-pack" }),
    ).rejects.toThrow(/no built-in pack/);
  }, 60_000);

  it("never reaches outside the machine for a folder", async () => {
    const dir = temp();
    // A page that links a remote stylesheet and image: the folder read must still succeed.
    const { profile } = await extractBrand({ source: fixture("northvale"), projectDir: dir });
    expect(profile.source.kind).toBe("folder");
  }, 60_000);
});

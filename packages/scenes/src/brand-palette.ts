import { ensureContrast, hexToOklch, hexToRgb, type Oklch, oklchToHex, rgbToHex } from "./brand.js";
import { contrastRatio } from "./util.js";

export interface Swatch {
  hex: string;
  /** Share of the sampled pixels, 0 to 1. */
  share: number;
  oklch: Oklch;
}

const lab = (o: Oklch): [number, number, number] => [
  o.l,
  o.c * Math.cos((o.h * Math.PI) / 180),
  o.c * Math.sin((o.h * Math.PI) / 180),
];
/** Distance between two colors in OKLab. About 0.02 is just noticeable; 0.06 is clearly different. */
export function colorDistance(a: string, b: string): number {
  const [l1, a1, b1] = lab(hexToOklch(a));
  const [l2, a2, b2] = lab(hexToOklch(b));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * Palette clustering. Pixels are quantised to 5 bits a channel, then the most common buckets
 * absorb every bucket within `merge` of them in OKLab, so a gradient or an anti-aliased edge
 * counts once. Transparent pixels are ignored. Returns clusters by share, largest first.
 */
export function clusterPixels(
  rgba: Uint8Array,
  options: { merge?: number; max?: number } = {},
): Swatch[] {
  const merge = options.merge ?? 0.045;
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] as number) < 200) continue;
    const r = rgba[i] as number;
    const g = rgba[i + 1] as number;
    const b = rgba[i + 2] as number;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.n += 1;
    } else buckets.set(key, { r, g, b, n: 1 });
    total += 1;
  }
  if (total === 0) return [];
  const sorted = [...buckets.values()]
    .map((b) => ({ hex: rgbToHex(b.r / b.n, b.g / b.n, b.b / b.n), n: b.n }))
    .sort((a, b) => b.n - a.n);
  const clusters: { hex: string; n: number }[] = [];
  for (const color of sorted) {
    const home = clusters.find((c) => colorDistance(c.hex, color.hex) < merge);
    if (home) home.n += color.n;
    else clusters.push({ ...color });
  }
  return clusters
    .sort((a, b) => b.n - a.n)
    .slice(0, options.max ?? 12)
    .map((c) => ({ hex: c.hex, share: c.n / total, oklch: hexToOklch(c.hex) }));
}

/** What the page's styles say, beyond its pixels: the colors the designer chose on purpose. */
export interface StyleSample {
  /** The page background, when it is a solid color. */
  background?: string | undefined;
  /** Text colors by the number of characters they color. */
  text: { hex: string; weight: number }[];
  /** Fills of buttons and calls to action, by area. */
  buttons: { hex: string; weight: number }[];
  /** Link colors by count. */
  links: { hex: string; weight: number }[];
  /** Heading colors by characters. */
  headings: { hex: string; weight: number }[];
}

export interface PickedColors {
  ground: string;
  ink: string;
  accent: string;
  accent2: string;
  mode: "light" | "dark";
  notes: string[];
}

// A dark color needs more chroma to count as a brand color; otherwise it is just ink.
const chromatic = (o: Oklch) => o.c >= (o.l < 0.35 ? 0.09 : 0.055) && o.l > 0.2 && o.l < 0.93;
const sameHue = (a: Oklch, b: Oklch) => Math.abs(((a.h - b.h + 540) % 360) - 180) < 28;

/**
 * Decides which colors are the brand's. The ground is the page background (or the biggest
 * neutral). The ink is the color text is set in. The accent is the most deliberate chromatic
 * color: button fills first, then link and heading colors, then the biggest saturated area.
 */
export function pickBrandColors(swatches: Swatch[], sample: StyleSample): PickedColors {
  const notes: string[] = [];
  const neutrals = swatches.filter((s) => s.oklch.c < 0.05);
  const ground =
    sample.background ??
    neutrals.sort((a, b) => b.share - a.share)[0]?.hex ??
    swatches[0]?.hex ??
    "#ffffff";
  const mode: "light" | "dark" = hexToOklch(ground).l < 0.5 ? "dark" : "light";
  notes.push(
    `Ground ${ground} (${sample.background ? "the page background" : "the largest neutral area"}), so a ${mode} pack.`,
  );

  const textColor = [...sample.text].sort((a, b) => b.weight - a.weight)[0]?.hex;
  const fallbackInk = mode === "dark" ? "#f4f4f2" : "#111111";
  const ink = textColor && contrastRatio(textColor, ground) >= 4.5 ? textColor : fallbackInk;
  notes.push(
    textColor && ink === textColor
      ? `Ink ${ink}, the color most text is set in.`
      : `Ink ${ink}: the page's text color did not have enough contrast, so a neutral was used.`,
  );

  type Cand = { hex: string; score: number; oklch: Oklch; from: string };
  const cands: Cand[] = [];
  const add = (hex: string, score: number, from: string) => {
    const o = hexToOklch(hex);
    if (!chromatic(o)) return;
    const near = cands.find((c) => sameHue(c.oklch, o) && Math.abs(c.oklch.l - o.l) < 0.12);
    if (near) {
      near.score += score;
      return;
    }
    cands.push({ hex, score, oklch: o, from });
  };
  const norm = (list: { hex: string; weight: number }[]) => {
    const sum = list.reduce((s, c) => s + c.weight, 0) || 1;
    return list.map((c) => ({ hex: c.hex, share: c.weight / sum }));
  };
  for (const c of norm(sample.buttons)) add(c.hex, 3 * c.share, "button");
  for (const c of norm(sample.links)) add(c.hex, 1.6 * c.share, "link");
  for (const c of norm(sample.headings)) add(c.hex, 1.2 * c.share, "heading");
  for (const s of swatches) add(s.hex, Math.min(1.2, s.share * 8 * (0.5 + s.oklch.c * 4)), "area");
  cands.sort((a, b) => b.score - a.score);
  const first = cands[0];
  const accent = first?.hex ?? (mode === "dark" ? "#6ea8ff" : "#2f5bea");
  if (first)
    notes.push(`Accent ${accent}, from ${first.from} colors (the strongest deliberate color).`);
  else
    notes.push(
      "No saturated color was found, so a neutral blue accent was chosen. Set --colors to override.",
    );
  const second = cands.find((c) => c !== first && !sameHue(c.oklch, hexToOklch(accent)));
  const p = hexToOklch(accent);
  const accent2 = second?.hex ?? oklchToHex({ l: p.l, c: p.c * 0.9, h: (p.h + 150) % 360 });
  notes.push(
    second
      ? `Second accent ${accent2}, a distinct hue from ${second.from} colors.`
      : `Second accent ${accent2}, a partner 150 degrees around the hue wheel (the page has one brand hue).`,
  );
  return { ground, ink, accent, accent2, mode, notes };
}

export interface BrandColorSet {
  ground: string;
  groundLift: string;
  surface: string;
  line: string;
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
}

const mix = (a: string, b: string, t: number): string => {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
};

/**
 * The eight colors a style pack needs, with every contrast pair fixed: ink 7:1 on the ground,
 * muted 4.5:1, both accents 3:1, ink 4.5:1 on the surface. Only lightness moves, never hue.
 */
export function buildColorSet(picked: PickedColors): { colors: BrandColorSet; fixes: string[] } {
  const fixes: string[] = [];
  const { ground, mode } = picked;
  const toward = mode === "dark" ? "#ffffff" : "#000000";
  const away = mode === "dark" ? "#000000" : "#ffffff";
  const groundLift = mix(ground, away, mode === "dark" ? 0.06 : 0.55);
  const surface = mix(ground, away, mode === "dark" ? 0.1 : 0.85);
  const line = mix(ground, toward, 0.18);
  const fix = (name: string, hex: string, against: string, min: number) => {
    const out = ensureContrast(hex, against, min);
    if (out !== hex)
      fixes.push(`${name} moved from ${hex} to ${out} to reach ${min}:1 on ${against}.`);
    return out;
  };
  const ink = fix("ink", picked.ink, ground, 7);
  const inkOnSurface = fix("ink", ink, surface, 4.5);
  // Muted is derived, not a brand color, so a nudge to it is not worth reporting.
  const muted = ensureContrast(mix(ink, ground, 0.38), ground, 4.5);
  const accent = fix("accent", picked.accent, ground, 3);
  const accent2 = fix("accent2", picked.accent2, ground, 3);
  return {
    colors: { ground, groundLift, surface, line, ink: inkOnSurface, muted, accent, accent2 },
    fixes,
  };
}

// ---- tone --------------------------------------------------------------------------------------

export interface Tone {
  /** The words that describe how the brand talks. */
  words: string[];
  /** 0 calm to 1 lively. Sets motion energy. */
  energy: number;
  /** 0 light to 1 heavy. Sets how weighty the motion and type feel. */
  weight: number;
}

const TONES: { word: string; pattern: RegExp; energy: number; weight: number }[] = [
  {
    word: "playful",
    pattern:
      /\b(?:fun|play|joy|delight|love|friend|smile|magic|cute|happy|wow|yay)(?:s|es|ing|ed|er|ers|ly)?\b/i,
    energy: 0.9,
    weight: -0.5,
  },
  {
    word: "bold",
    pattern:
      /\b(?:bold|fast|faster|power|boost|crush|unleash|ship|launch|grow|win|break)(?:s|es|ing|ed|er|ers|ly)?\b/i,
    energy: 0.8,
    weight: 0.3,
  },
  {
    word: "technical",
    pattern:
      /\b(api|sdk|cli|developer|open.?source|code|deploy|infrastructure|compile|terminal|git|build)\w*/i,
    energy: 0.6,
    weight: 0,
  },
  {
    word: "professional",
    pattern:
      /\b(enterprise|secure|security|compliance|trusted|reliable|platform|solutions|teams|workflow|manage)\w*/i,
    energy: 0.35,
    weight: 0.4,
  },
  {
    word: "calm",
    pattern:
      /\b(?:calm|simple|simply|quiet|focus|mindful|clear|gentle|thoughtful|craft)(?:s|es|ing|ed|er|ers|ly)?\b/i,
    energy: 0.2,
    weight: 0.2,
  },
  {
    word: "premium",
    pattern:
      /\b(luxury|premium|elegant|timeless|heritage|refined|curated|exclusive|atelier|studio)\w*/i,
    energy: 0.15,
    weight: 0.8,
  },
];

/** Reads the voice of a brand from its own words (tagline, headline, description). */
export function toneFrom(copy: string, saturation: number): Tone {
  const found = TONES.map((t) => ({
    ...t,
    hits: (copy.match(new RegExp(t.pattern, "gi")) ?? []).length,
  }))
    .filter((t) => t.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  const top = found.slice(0, 2);
  const exclaim = (copy.match(/!/g) ?? []).length;
  let energy = top.length ? top.reduce((s, t) => s + t.energy, 0) / top.length : 0.5;
  let weight = top.length ? top.reduce((s, t) => s + t.weight, 0) / top.length : 0.4;
  energy = Math.min(1, Math.max(0, energy + exclaim * 0.05 + (saturation - 0.1) * 0.8));
  weight = Math.min(1, Math.max(0, weight));
  const words = top.map((t) => t.word);
  if (words.length === 0) words.push(energy > 0.6 ? "lively" : energy < 0.35 ? "calm" : "neutral");
  return { words, energy: Math.round(energy * 100) / 100, weight: Math.round(weight * 100) / 100 };
}

// ---- nearest pack -------------------------------------------------------------------------------

export interface PackFacts {
  id: string;
  mode: "light" | "dark";
  displayCategory: string;
  vector: { energy: number; weight: number };
}

/** Which built-in pack a brand sits closest to. Mode and type category matter most. */
export function nearestPack(
  brand: { mode: "light" | "dark"; displayCategory: string; energy: number; weight: number },
  packs: PackFacts[],
): { id: string; score: number; reasons: string[] } {
  const scored = packs.map((p) => {
    const reasons: string[] = [];
    let score = 0;
    if (p.mode === brand.mode) {
      score += 3;
      reasons.push(`both ${brand.mode}`);
    }
    if (p.displayCategory === brand.displayCategory) {
      score += 2;
      reasons.push(`display type is ${brand.displayCategory} in both`);
    }
    const distance = Math.hypot(
      p.vector.energy - brand.energy,
      (p.vector.weight - brand.weight) * 0.8,
    );
    score += Math.max(0, 1.5 - distance * 2);
    if (distance < 0.3) reasons.push("similar motion energy");
    return { id: p.id, score: Math.round(score * 100) / 100, reasons };
  });
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored[0] as { id: string; score: number; reasons: string[] };
}

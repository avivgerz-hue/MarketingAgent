import { fontFamilies } from "./fonts.js";

/** What a website's font became: a family bundled with the skill, and why. */
export interface FontMatch {
  family: string;
  weight: number;
  /** The CSS name that was asked for, when one was found. */
  asked?: string | undefined;
  exact: boolean;
  reason: string;
}

/**
 * Well known web fonts and the bundled (OFL) family that sits closest in construction and mood.
 * The names are lower case; the right hand side must be a bundled family.
 */
const ALIASES: Record<string, string> = {
  // neutral sans
  helvetica: "Inter",
  "helvetica neue": "Inter",
  arial: "Inter",
  roboto: "Inter",
  "sf pro": "Inter",
  "sf pro display": "Inter",
  "sf pro text": "Inter",
  "san francisco": "Inter",
  "segoe ui": "Inter",
  "open sans": "Inter",
  "noto sans": "Inter",
  "source sans pro": "Inter",
  "source sans 3": "Inter",
  "ibm plex sans": "Inter",
  "work sans": "Inter",
  "dm sans": "Instrument Sans",
  "public sans": "Instrument Sans",
  "hanken grotesk": "Instrument Sans",
  geist: "Instrument Sans",
  "proxima nova": "Instrument Sans",
  graphik: "Instrument Sans",
  lato: "Instrument Sans",
  // geometric sans
  poppins: "Plus Jakarta Sans",
  montserrat: "Plus Jakarta Sans",
  gotham: "Plus Jakarta Sans",
  avenir: "Plus Jakarta Sans",
  "avenir next": "Plus Jakarta Sans",
  circular: "Plus Jakarta Sans",
  sora: "Plus Jakarta Sans",
  outfit: "Plus Jakarta Sans",
  urbanist: "Plus Jakarta Sans",
  manrope: "Plus Jakarta Sans",
  figtree: "Plus Jakarta Sans",
  "plus jakarta sans": "Plus Jakarta Sans",
  raleway: "Plus Jakarta Sans",
  // friendly, rounded
  rubik: "Nunito",
  quicksand: "Nunito",
  "varela round": "Nunito",
  comfortaa: "Nunito",
  mulish: "Nunito",
  baloo: "Fredoka",
  "baloo 2": "Fredoka",
  chewy: "Fredoka",
  "luckiest guy": "Lilita One",
  "lilita one": "Lilita One",
  readex: "Lexend",
  "lexend deca": "Lexend",
  // grotesque and display sans
  "space grotesk": "Space Grotesk",
  "clash display": "Unbounded",
  syne: "Unbounded",
  "bricolage grotesque": "Bricolage Grotesque",
  "general sans": "Space Grotesk",
  satoshi: "Space Grotesk",
  "neue haas grotesk": "Archivo",
  "neue montreal": "Archivo",
  "aktiv grotesk": "Archivo",
  oswald: "Bebas Neue",
  anton: "Bebas Neue",
  impact: "Bebas Neue",
  "league gothic": "Bebas Neue",
  "bebas neue": "Bebas Neue",
  // serif
  georgia: "Source Serif 4",
  "times new roman": "Source Serif 4",
  times: "Source Serif 4",
  merriweather: "Source Serif 4",
  lora: "Source Serif 4",
  "pt serif": "Source Serif 4",
  crimson: "Source Serif 4",
  "crimson text": "Source Serif 4",
  "libre baskerville": "Source Serif 4",
  baskerville: "Source Serif 4",
  garamond: "Cormorant Garamond",
  "eb garamond": "Cormorant Garamond",
  cormorant: "Cormorant Garamond",
  "playfair display": "Playfair Display",
  didot: "Playfair Display",
  bodoni: "Playfair Display",
  "bodoni moda": "Playfair Display",
  "abril fatface": "Playfair Display",
  "dm serif display": "DM Serif Display",
  "dm serif text": "DM Serif Display",
  recoleta: "Fraunces",
  "gt super": "Fraunces",
  fraunces: "Fraunces",
  // mono
  "courier new": "JetBrains Mono",
  courier: "JetBrains Mono",
  menlo: "JetBrains Mono",
  monaco: "JetBrains Mono",
  consolas: "JetBrains Mono",
  "sf mono": "JetBrains Mono",
  "fira code": "JetBrains Mono",
  "fira mono": "JetBrains Mono",
  "source code pro": "JetBrains Mono",
  "roboto mono": "JetBrains Mono",
  "ubuntu mono": "JetBrains Mono",
  "jetbrains mono": "JetBrains Mono",
  "ibm plex mono": "IBM Plex Mono",
  "space mono": "Space Mono",
  // hand
  "comic sans ms": "Patrick Hand",
  kalam: "Patrick Hand",
  "indie flower": "Patrick Hand",
  "patrick hand": "Patrick Hand",
  caveat: "Caveat",
  "permanent marker": "Caveat",
  "shadows into light": "Caveat",
  "dancing script": "Caveat",
  pacifico: "Caveat",
};

const GENERIC: Record<string, { text: string; display: string }> = {
  "sans-serif": { text: "Inter", display: "Archivo" },
  "system-ui": { text: "Inter", display: "Archivo" },
  "-apple-system": { text: "Inter", display: "Archivo" },
  blinkmacsystemfont: { text: "Inter", display: "Archivo" },
  ui: { text: "Inter", display: "Archivo" },
  serif: { text: "Source Serif 4", display: "Fraunces" },
  "ui-serif": { text: "Source Serif 4", display: "Fraunces" },
  monospace: { text: "JetBrains Mono", display: "JetBrains Mono" },
  "ui-monospace": { text: "JetBrains Mono", display: "JetBrains Mono" },
  cursive: { text: "Patrick Hand", display: "Caveat" },
  fantasy: { text: "Nunito", display: "Lilita One" },
  "ui-rounded": { text: "Nunito", display: "Fredoka" },
};

/** Names that give away a design, for fonts that are in no table. */
const HINTS: [RegExp, string][] = [
  [/mono|code|courier|consol|typewriter/, "JetBrains Mono"],
  [/script|hand|brush|marker|written|scrawl/, "Caveat"],
  [/rounded|round\b|soft/, "Nunito"],
  [/condensed|narrow|compress|gothic|poster/, "Bebas Neue"],
  [/grotesk|grotesque|neue|haas/, "Space Grotesk"],
  [/geometric|geo\b|futura|circular/, "Plus Jakarta Sans"],
  [/didone|bodon|didot|fatface/, "Playfair Display"],
  [/garamond|caslon|jenson|renaissance/, "Cormorant Garamond"],
  [/serif(?!.*sans)|roman|antiqua|slab|book|text pro/, "Source Serif 4"],
  [/display|black|ultra|heavy|extra ?bold/, "Archivo"],
  [/sans|gothic|grot|ui\b/, "Inter"],
];

function cleanName(raw: string): string {
  return raw
    .replace(/["']/g, "")
    .replace(/\s+(variable|vf|pro|std|regular|light|bold|medium|semibold|black)\b/gi, "")
    .trim()
    .toLowerCase();
}

/** The weights a bundled family really has: its range, or the list of its static files. */
function weightsOf(family: string): number[] {
  const entry = fontFamilies().find((f) => f.family === family);
  return entry ? entry.files.flatMap((f) => f.weights) : [];
}

/** Moves a CSS weight (100 to 900) to one the bundled family can render. */
export function nearestWeight(family: string, weight: number): number {
  const entry = fontFamilies().find((f) => f.family === family);
  if (!entry) return weight;
  const range = entry.files.find((f) => f.weights.length === 2 && f.axes?.wght);
  if (range) {
    const [lo, hi] = range.weights as [number, number];
    return Math.min(hi, Math.max(lo, weight));
  }
  const all = weightsOf(family);
  if (all.length === 0) return weight;
  return all.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
}

/**
 * Maps a CSS font-family stack to the closest bundled family. The first name in the stack that
 * is bundled or in the table wins; otherwise the name's own words, then the generic family at
 * the end of the stack, decide. The result is always a bundled font, never an error.
 */
export function mapFont(
  stack: string | undefined,
  weight: number,
  slot: "display" | "text",
): FontMatch {
  const bundled = new Map(fontFamilies().map((f) => [f.family.toLowerCase(), f.family]));
  const names = (stack ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
  const finish = (family: string, reason: string, asked?: string, exact = false): FontMatch => ({
    family,
    weight: nearestWeight(family, weight),
    asked,
    exact,
    reason,
  });
  for (const raw of names) {
    const name = cleanName(raw);
    const own = bundled.get(name);
    if (own) return finish(own, `${raw.replace(/["']/g, "")} is bundled`, raw, true);
    const alias = ALIASES[name];
    if (alias)
      return finish(
        alias,
        `${raw.replace(/["']/g, "")} is not bundled; ${alias} is the closest`,
        raw,
      );
  }
  for (const raw of names) {
    const name = cleanName(raw);
    if (GENERIC[name]) continue;
    const hit = HINTS.find(([pattern]) => pattern.test(name));
    if (hit)
      return finish(
        hit[1],
        `${raw.replace(/["']/g, "")} is not bundled; its name suggests ${hit[1]}`,
        raw,
      );
  }
  for (const raw of [...names].reverse()) {
    const generic = GENERIC[cleanName(raw)];
    if (generic) {
      const family = generic[slot];
      return finish(family, `only the generic "${raw}" is known, so ${family}`, undefined);
    }
  }
  const family = slot === "display" ? "Archivo" : "Inter";
  return finish(family, `no font found, so the default ${family}`, undefined);
}

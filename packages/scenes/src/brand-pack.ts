import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FontMatch } from "./brand-fonts.js";
import type { BrandColorSet } from "./brand-palette.js";
import { addStylesRoot, PACK_FILES, packDir } from "./packs.js";

export interface BrandPackInput {
  /** The new pack's id: lower case words and dashes. */
  id: string;
  name: string;
  /** The built-in pack this one is made from. */
  basePack: string;
  mode: "light" | "dark";
  colors: BrandColorSet;
  fonts: { display: FontMatch; text: FontMatch };
  /** Sentences for README.md's design study. */
  study: string[];
  /** Sentences for README.md's design decisions. */
  decisions: string[];
}

export function brandPackId(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return /^[a-z]/.test(slug) ? slug.slice(0, 40) : `brand-${slug}`.slice(0, 40);
}

type Json = Record<string, unknown>;

/**
 * Writes a custom style pack, a copy of the nearest built-in pack in the brand's colors and the
 * closest bundled fonts, to `<rootDir>/<id>/`. Everything else (motion, sound, captions, grade)
 * is the base pack's, so the film still feels designed. The folder is registered, so the pack
 * loads by id straight away; run `validatePack(id)` on it.
 */
export function writeBrandPack(
  rootDir: string,
  input: BrandPackInput,
): { dir: string; files: string[] } {
  const base = fileURLToPath(packDir(input.basePack));
  const out = join(rootDir, input.id);
  mkdirSync(out, { recursive: true });
  const files: string[] = [];
  for (const file of PACK_FILES) {
    const json = JSON.parse(readFileSync(join(base, file), "utf8")) as Json;
    if (file === "tokens.json") {
      json.id = input.id;
      json.name = input.name;
      json.description = `${input.name}'s look: its own colors and the closest bundled type, on the motion of ${input.basePack}.`;
      json.mode = input.mode;
      json.colors = { ...(json.colors as Json), ...input.colors };
      const fonts = json.fonts as Record<string, Json>;
      const keep = (slot: string, match: FontMatch) => {
        const current = fonts[slot] as { family?: string; axes?: unknown } | undefined;
        fonts[slot] = {
          family: match.family,
          weight: match.weight,
          ...(current?.family === match.family && current.axes ? { axes: current.axes } : {}),
        };
      };
      keep("display", input.fonts.display);
      keep("text", input.fonts.text);
      if (fonts.accent) {
        const accent = fonts.accent as { family?: string };
        const sameAsBase = accent.family === (fonts.text as { family?: string }).family;
        keep("accent", { ...input.fonts.text, weight: sameAsBase ? input.fonts.text.weight : 600 });
        void accent;
      }
    }
    writeFileSync(join(out, file), `${JSON.stringify(json, null, 2)}\n`);
    files.push(file);
  }
  const cube = join(base, "grade.cube");
  if (existsSync(cube)) {
    copyFileSync(cube, join(out, "grade.cube"));
    files.push("grade.cube");
  }
  writeFileSync(join(out, "README.md"), readme(input));
  files.push("README.md");
  addStylesRoot(rootDir);
  return { dir: out, files };
}

function readme(input: BrandPackInput): string {
  const { colors: c, fonts } = input;
  return `# ${input.name}

A style pack made by \`brand --from\`. It is a copy of \`${input.basePack}\` in this brand's colors and the closest bundled type, so the motion, sound and captions come from a pack that was designed as a whole.

## The study

${input.study.join("\n\n")}

The palette is ${c.ground} for the ground, ${c.ink} for ink, ${c.accent} and ${c.accent2} for the two accents, with ${c.muted} for secondary text and ${c.line} for rules. The display type is ${fonts.display.family} ${fonts.display.weight} and the text type is ${fonts.text.family} ${fonts.text.weight}. The base pack, \`${input.basePack}\`, supplies the grid, the shape language, the camera, the sound palette and the caption plate.

## Design decisions

${input.decisions.map((d) => `- ${d}`).join("\n")}
- Only lightness was moved to reach contrast, never hue, so the brand colors stay recognisable.
- Fonts are limited to the families bundled with the skill (all open licenses). The closest family was chosen by name, then by the look the name suggests, then by the generic family.
- Edit \`tokens.json\` by hand to change a color or a font. Run \`marketingagent styles validate ${input.id}\` after, and it will tell you what no longer passes.
`;
}

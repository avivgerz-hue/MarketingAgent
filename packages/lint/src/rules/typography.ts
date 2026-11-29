import type { Rule } from "../types.js";
import { eachDeclaration, type Hit } from "./helpers.js";

const GENERIC = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
  "inherit",
  "initial",
  "unset",
  "revert",
]);

/** The first named family in a font-family list, or undefined if it is generic or a variable. */
export function primaryFamily(value: string): string | undefined {
  const first = value
    .split(",")[0]
    ?.trim()
    .replace(/^["']|["']$/g, "");
  if (!first || first.startsWith("var(") || GENERIC.has(first.toLowerCase())) return undefined;
  return first;
}

/**
 * Families that do not count toward the limit: monospace faces, which code and terminal scenes
 * need whatever the pack's own faces are, and the typesetter's math fonts, which draw symbols.
 */
const EXEMPT = /^(katex_.+|jetbrains mono|ibm plex mono|space mono)$/i;

export const maxThreeTypefaces: Rule = {
  id: "max-three-typefaces",
  severity: "error",
  summary: "At most three typefaces in one video.",
  why: "More than three families reads as unplanned (monospace code faces and math symbol fonts do not count). A style pack has a display face, a text face and one accent face for labels and notes, and that is all a video needs.",
  check: (project) => {
    const families = new Map<string, { file: string; line: number }>();
    for (const file of project.files) {
      eachDeclaration(file, (decl, line) => {
        let family: string | undefined;
        if (decl.prop === "font-family") family = primaryFamily(decl.value);
        const parent = decl.parent as { type?: string; name?: string } | undefined;
        if (
          parent?.type === "atrule" &&
          parent.name === "font-face" &&
          decl.prop === "font-family"
        ) {
          family = decl.value.trim().replace(/^["']|["']$/g, "");
        }
        if (family && !EXEMPT.test(family) && !families.has(family.toLowerCase())) {
          families.set(family.toLowerCase(), { file: file.path, line });
        }
      });
    }
    if (families.size <= 3) return [];
    const entries = [...families.entries()];
    const fourth = entries[3]?.[1] as { file: string; line: number };
    const hits: Hit[] = [
      {
        file: fourth.file,
        line: fourth.line,
        column: 1,
        message: `${families.size} typefaces are used (${entries.map(([name]) => name).join(", ")}). The limit is 3.`,
        fix: "Keep the pack's display, text and accent faces, and drop the rest.",
      },
    ];
    return hits;
  },
};

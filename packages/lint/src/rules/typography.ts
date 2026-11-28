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

export const maxTwoTypefaces: Rule = {
  id: "max-two-typefaces",
  severity: "error",
  summary: "At most two typefaces in one video.",
  why: "More than two families reads as unplanned. One display face and one text face is enough.",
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
        if (family && !families.has(family.toLowerCase())) {
          families.set(family.toLowerCase(), { file: file.path, line });
        }
      });
    }
    if (families.size <= 2) return [];
    const entries = [...families.entries()];
    const third = entries[2]?.[1] as { file: string; line: number };
    const hits: Hit[] = [
      {
        file: third.file,
        line: third.line,
        column: 1,
        message: `${families.size} typefaces are used (${entries.map(([name]) => name).join(", ")}). The limit is 2.`,
        fix: "Pick one display face and one text face, and drop the rest.",
      },
    ];
    return hits;
  },
};

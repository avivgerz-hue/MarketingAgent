import type { Rule } from "../types.js";
import type { Hit } from "./helpers.js";

// Extended_Pictographic includes some plain symbols such as the copyright sign; those are fine.
const EMOJI = /(?=\p{Extended_Pictographic})(?![©®™])\p{Extended_Pictographic}/u;

export const noEmojiDesign: Rule = {
  id: "no-emoji-design",
  severity: "warning",
  summary: "No emoji used as design elements.",
  why: "Emoji render differently per machine and read as unpolished. Use icons or drawn shapes.",
  check: (project) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      for (const text of file.texts) {
        const match = EMOJI.exec(text.text);
        if (match) {
          hits.push({
            file: file.path,
            line: text.line,
            column: 1,
            message: `Emoji ${match[0]} in visible text.`,
            fix: "Replace it with a Lucide or Phosphor icon, or a drawn shape.",
          });
        }
      }
    }
    return hits;
  },
};

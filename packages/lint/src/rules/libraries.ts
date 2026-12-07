import type { Rule } from "../types.js";
import type { Hit } from "./helpers.js";
import { isIdentifier, locate, walkAst } from "./helpers.js";

const BANNED_SCRIPT = /(?:^|[\\/@._-])(gsap|tweenmax|timelinemax|remotion)(?:$|[\\/@._-])/i;
const BANNED_GLOBALS = ["gsap", "TweenMax", "TweenLite", "TimelineMax", "TimelineLite"];

export const noBannedLibraries: Rule = {
  id: "no-banned-libraries",
  severity: "error",
  summary: "No GSAP or Remotion.",
  why: "Their license terms conflict with a free, open-source product (see LICENSES.md).",
  check: (project) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      for (const script of file.externalScripts) {
        const match = BANNED_SCRIPT.exec(script.src);
        if (match) {
          hits.push({
            file: file.path,
            line: script.line,
            column: 1,
            message: `Loads ${match[1]}, which this project does not use.`,
            fix: "Use the MA.Timeline motion runtime from assets/ma-motion.js.",
          });
        }
      }
      walkAst(file, (node, block) => {
        for (const name of BANNED_GLOBALS) {
          if (node.type === "Identifier" && isIdentifier(node, name)) {
            hits.push({
              file: file.path,
              ...locate(block, node),
              message: `${name} is not allowed.`,
              fix: "Use the MA.Timeline motion runtime from assets/ma-motion.js.",
            });
          }
        }
      });
    }
    return hits;
  },
};

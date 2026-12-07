import type { Rule } from "../types.js";
import { eachDeclaration, type Hit, locate, walkAst } from "./helpers.js";

const TIMING_PROPS = new Set(["transition-timing-function", "animation-timing-function"]);

function isNone(value: string): boolean {
  return /^\s*none\s*$/i.test(value) || /^\s*0s?\s*$/i.test(value);
}

export const noCssTransitions: Rule = {
  id: "no-css-transitions",
  severity: "error",
  summary: "No CSS transitions.",
  why: "Transitions run on wall-clock time and do not follow the timeline when frames are seeked.",
  check: (project) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      eachDeclaration(file, (decl, line) => {
        if (/^transition(-|$)/i.test(decl.prop) && !isNone(decl.value)) {
          hits.push({
            file: file.path,
            line,
            column: 1,
            message: `CSS ${decl.prop} runs on wall-clock time.`,
            fix: "Animate with the Timeline instead.",
          });
        }
      });
    }
    return hits;
  },
};

export const noCssAnimations: Rule = {
  id: "no-css-animations",
  severity: "warning",
  summary: "Avoid CSS @keyframes and animation properties.",
  why: "They are not driven by our timeline, so their timing cannot be verified or edited.",
  check: (project) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      eachDeclaration(file, (decl, line) => {
        if (/^animation(-name)?$/i.test(decl.prop) && !isNone(decl.value)) {
          hits.push({
            file: file.path,
            line,
            column: 1,
            message: `CSS ${decl.prop} is not driven by the timeline.`,
            fix: "Add the motion to the Timeline.",
          });
        }
      });
    }
    return hits;
  },
};

export const noLinearEasing: Rule = {
  id: "no-linear-easing",
  severity: "error",
  summary: 'No linear easing on UI motion. Use "drift" only for continuous mechanical motion.',
  why: "Constant velocity looks mechanical. Eased motion reads as designed.",
  check: (project) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      eachDeclaration(file, (decl, line) => {
        if (TIMING_PROPS.has(decl.prop.toLowerCase()) && /\blinear\b/i.test(decl.value)) {
          hits.push({
            file: file.path,
            line,
            column: 1,
            message: `${decl.prop}: linear is constant velocity.`,
            fix: "Use an eased curve, for example cubic-bezier(0.2, 0, 0, 1).",
          });
        }
      });
      walkAst(file, (node, block) => {
        if (node.type !== "Property") return;
        const property = node as unknown as {
          key: { type: string; name?: string; value?: unknown };
          value: { type: string; value?: unknown };
        };
        const key = property.key.type === "Identifier" ? property.key.name : property.key.value;
        if (
          (key === "ease" || key === "easing") &&
          property.value.type === "Literal" &&
          property.value.value === "linear"
        ) {
          hits.push({
            file: file.path,
            ...locate(block, node),
            message: 'ease: "linear" is constant velocity.',
            fix: 'Use an eased curve such as "standard" or "out". For continuous mechanical motion use "drift".',
          });
        }
      });
    }
    return hits;
  },
};

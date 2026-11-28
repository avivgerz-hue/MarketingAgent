import type { CallExpression, NewExpression } from "acorn";
import type { ProjectContext, Rule } from "../types.js";
import { type Hit, isIdentifier, isMember, locate, walkAst } from "./helpers.js";

/** Builds a rule that reports calls or constructions the matcher describes. */
function callRule(
  meta: Pick<Rule, "id" | "severity" | "summary" | "why">,
  fix: string,
  match: (node: CallExpression | NewExpression) => string | undefined,
): Rule {
  return {
    ...meta,
    check: (project: ProjectContext) => {
      const hits: Hit[] = [];
      for (const file of project.files) {
        walkAst(file, (node, block) => {
          if (node.type !== "CallExpression" && node.type !== "NewExpression") return;
          const message = match(node as unknown as CallExpression | NewExpression);
          if (message) hits.push({ file: file.path, message, fix, ...locate(block, node) });
        });
      }
      return hits;
    },
  };
}

export const noWallClock = callRule(
  {
    id: "no-wall-clock",
    severity: "error",
    summary: "No Date.now(), new Date() without arguments, or performance.now().",
    why: "Frames must be a function of timeline time. The wall clock changes between renders.",
  },
  "Derive values from the timeline's time. For a fixed date, pass it as an argument.",
  (node) => {
    const callee = node.callee;
    if (node.type === "CallExpression") {
      if (isMember(callee, "Date", "now")) return "Date.now() reads the wall clock.";
      if (isMember(callee, "performance", "now")) return "performance.now() reads the wall clock.";
      if (isIdentifier(callee, "Date")) return "Date() reads the wall clock.";
    } else if (isIdentifier(callee, "Date") && node.arguments.length === 0) {
      return "new Date() with no arguments reads the wall clock.";
    }
    return undefined;
  },
);

export const noUnseededRandom = callRule(
  {
    id: "no-unseeded-random",
    severity: "error",
    summary: "No Math.random() or crypto random values.",
    why: "The same video.json and seed must produce the same frames.",
  },
  'Use MA.createRandom("a-stable-seed") from the motion runtime.',
  (node) => {
    if (node.type !== "CallExpression") return undefined;
    if (isMember(node.callee, "Math", "random")) return "Math.random() is not seeded.";
    if (isMember(node.callee, "crypto", "getRandomValues")) {
      return "crypto.getRandomValues() is not seeded.";
    }
    if (isMember(node.callee, "crypto", "randomUUID")) return "crypto.randomUUID() is not seeded.";
    return undefined;
  },
);

const TIMER_NAMES = [
  "setTimeout",
  "setInterval",
  "setImmediate",
  "requestAnimationFrame",
  "requestIdleCallback",
];

export const noTimers = callRule(
  {
    id: "no-timers",
    severity: "error",
    summary: "No setTimeout, setInterval, requestAnimationFrame or requestIdleCallback.",
    why: "Timers and animation loops run on wall-clock time, so frame by frame rendering breaks.",
  },
  "Add the motion to the Timeline at an absolute time instead of scheduling it.",
  (node) => {
    if (node.type !== "CallExpression") return undefined;
    for (const name of TIMER_NAMES) {
      if (isIdentifier(node.callee, name) || isMember(node.callee, "window", name)) {
        return `${name}() runs on wall-clock time.`;
      }
    }
    return undefined;
  },
);

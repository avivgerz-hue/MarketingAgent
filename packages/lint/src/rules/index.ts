import type { Rule } from "../types.js";
import { noCssAnimations, noCssTransitions, noLinearEasing } from "./css-motion.js";
import { noTimers, noUnseededRandom, noWallClock } from "./determinism.js";
import { noEmojiDesign } from "./emoji.js";
import { noBannedLibraries } from "./libraries.js";
import { noNetwork } from "./network.js";
import { maxThreeTypefaces } from "./typography.js";

/** Every rule, in the order findings are reported. */
export const RULES: readonly Rule[] = [
  noWallClock,
  noUnseededRandom,
  noTimers,
  noNetwork,
  noBannedLibraries,
  noCssTransitions,
  noCssAnimations,
  noLinearEasing,
  maxThreeTypefaces,
  noEmojiDesign,
];

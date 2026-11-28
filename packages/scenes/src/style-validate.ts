import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ANIMATION_PRESETS,
  PACK_TRANSITIONS,
  ROLES,
  type Role,
  type StylePack,
} from "@marketingagent/schema";
import { FontError, findFont } from "./fonts.js";
import { loadStylePack, packDir, StyleError } from "./packs.js";
import { contrastRatio } from "./util.js";

export interface ContrastCheck {
  name: string;
  ratio: number;
  min: number;
  ok: boolean;
}

export interface PackReport {
  id: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
  contrast: ContrastCheck[];
}

/** The smallest text a pack may set, in pixels at a 1080 short side. Smaller does not read on a phone. */
export const TYPE_FLOOR = 28;

/** Contrast floors. Ink is body text, muted is secondary text, accent is large type and shapes. */
const FLOORS = { ink: 7, inkOnSurface: 4.5, muted: 4.5, accent: 3, accent2: 3, line: 1.4 } as const;

export function contrastChecks(pack: StylePack): ContrastCheck[] {
  const c = pack.colors;
  const rows: [string, string, string, number][] = [
    ["ink on ground", c.ink, c.ground, FLOORS.ink],
    ["ink on groundLift", c.ink, c.groundLift, FLOORS.inkOnSurface],
    ["ink on surface", c.ink, c.surface, FLOORS.inkOnSurface],
    ["muted on ground", c.muted, c.ground, FLOORS.muted],
    ["accent on ground", c.accent, c.ground, FLOORS.accent],
    ["accent2 on ground", c.accent2, c.ground, FLOORS.accent2],
    ["line on ground", c.line, c.ground, FLOORS.line],
  ];
  const captionColor = pack.caption.color === "ink" ? c.ink : c[pack.caption.color];
  rows.push(["caption text on ground", captionColor, c.ground, 4.5]);
  const highlight = c[pack.caption.highlight];
  rows.push(["caption highlight on ground", highlight, c.ground, 3]);
  if (pack.caption.plate.fill !== "none") {
    const plate = c[pack.caption.plate.fill];
    rows.push(["caption ink on plate", c.ink, plate, 4.5]);
    rows.push(["caption text on plate", captionColor, plate, 4.5]);
    rows.push(["caption highlight on plate", highlight, plate, 3]);
  }
  return rows.map(([name, a, b, min]) => {
    const ratio = Math.round(contrastRatio(a, b) * 100) / 100;
    return { name, ratio, min, ok: ratio >= min };
  });
}

/** Everything `marketingagent styles validate` checks for one pack, as data. */
export function validatePack(id: string): PackReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let pack: StylePack;
  try {
    pack = loadStylePack(id);
  } catch (error) {
    const message = error instanceof StyleError ? error.message : String(error);
    return { id, ok: false, errors: [message], warnings, contrast: [] };
  }

  const contrast = contrastChecks(pack);
  for (const check of contrast) {
    if (!check.ok)
      errors.push(`Contrast: ${check.name} is ${check.ratio}:1, needs ${check.min}:1.`);
  }

  for (const slot of ["display", "text", "accent"] as const) {
    const f = pack.fonts[slot];
    try {
      findFont(f.family, f.weight, f.axes);
    } catch (error) {
      errors.push(`Font ${slot}: ${error instanceof FontError ? error.message : String(error)}`);
    }
  }
  for (const role of ROLES) {
    const spec = pack.type[role as Role];
    try {
      const slot = pack.fonts[spec.font];
      findFont(slot.family, slot.weight, { ...slot.axes, ...spec.axes });
    } catch (error) {
      errors.push(
        `Type role ${role}: ${error instanceof FontError ? error.message : String(error)}`,
      );
    }
    if (spec.size < TYPE_FLOOR) {
      errors.push(`Type role ${role} is ${spec.size} px, below the ${TYPE_FLOOR} px floor.`);
    }
  }
  const sizes = ROLES.map((r) => pack.type[r as Role].size);
  const order = ["display", "headline", "subhead", "body", "caption", "label"] as const;
  const ordered = order.map((r) => pack.type[r].size);
  if (ordered.some((size, i) => i > 0 && size > (ordered[i - 1] as number))) {
    errors.push(
      `The type scale must get smaller from display down to label (got ${ordered.join(", ")}).`,
    );
  }
  void sizes;
  for (const role of ["body", "caption", "subhead"] as const) {
    if (pack.type[role].case === "upper" && role === "body")
      errors.push("Body text must not be uppercase.");
  }

  const known = new Set<string>(ANIMATION_PRESETS);
  for (const [slot, table] of [
    ["entrance", pack.motion.entrance],
    ["exit", pack.motion.exit],
  ] as const) {
    for (const [key, move] of Object.entries(table)) {
      if (!known.has(move.preset) || move.preset === "auto") {
        errors.push(
          `motion.${slot}.${key} uses "${move.preset}", which is not an animation preset.`,
        );
      }
    }
  }
  const transitions = new Set<string>(PACK_TRANSITIONS);
  for (const t of pack.motion.transitions) {
    if (!transitions.has(t)) errors.push(`motion.transitions lists "${t}", which does not exist.`);
  }
  if (new Set(pack.motion.transitions).size !== pack.motion.transitions.length) {
    errors.push("motion.transitions lists the same transition twice.");
  }

  const dir = packDir(id);
  const readme = fileURLToPath(new URL("README.md", dir));
  if (!existsSync(readme)) {
    errors.push("README.md is missing. It holds the design study and the rationale.");
  } else {
    const text = readFileSync(readme, "utf8");
    if (!/^##\s+The study/im.test(text)) errors.push('README.md needs a "## The study" section.');
    if (!/^##\s+Design decisions/im.test(text))
      errors.push('README.md needs a "## Design decisions" section.');
    if (text.length < 1500)
      warnings.push("README.md is short for a design study (under 1500 characters).");
  }
  if (!existsSync(fileURLToPath(new URL("grade.cube", dir)))) {
    errors.push("grade.cube is missing. Run `marketingagent styles luts`.");
  }
  if (pack.finish.depthOfField > 0 && pack.motion.camera.parallax === 0) {
    warnings.push(
      "finish.depthOfField is on but motion.camera.parallax is 0, so it has no depth to blur.",
    );
  }

  return { id, ok: errors.length === 0, errors, warnings, contrast };
}

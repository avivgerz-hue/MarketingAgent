import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export * from "./animators.js";
export * from "./camera.js";
export * from "./color.js";
export * from "./describe.js";
export * from "./easing.js";
export * from "./format.js";
export * from "./interpolate.js";
export * from "./morph.js";
export * from "./presets.js";
export * from "./principles.js";
export * from "./random.js";
export * from "./shaders.js";
export * from "./stagger.js";
export * from "./text.js";
export * from "./timeline.js";
export * from "./transitions.js";

/** File name the browser bundle is copied to inside every project's assets folder. */
export const MOTION_ASSET_NAME = "ma-motion.js";

/** Absolute path of the browser bundle built by `pnpm build`. Throws if it has not been built. */
export function motionBundlePath(): string {
  // Next to the compiled module, or in dist/ when running from source (tests).
  for (const relative of ["./ma-motion.iife.js", "../dist/ma-motion.iife.js"]) {
    const candidate = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("The motion bundle is missing. Run `pnpm build` first.");
}

/** The browser bundle source, to be written into a project as assets/ma-motion.js. */
export function readMotionBundle(): string {
  return readFileSync(motionBundlePath(), "utf8");
}
export * from "./lipsync.js";
export * from "./mouth.js";
export * from "./particles.js";
export * from "./pen.js";
export * from "./pen-dom.js";
export * from "./rig.js";
export * from "./rig-dom.js";

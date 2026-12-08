import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export * from "./camera.js";
export * from "./rand.js";
export * from "./rig.js";
export * from "./spec.js";

export function threeBundlePath(): string {
  for (const relative of ["./ma-three.iife.js", "../dist/ma-three.iife.js"]) {
    const candidate = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("The 3D bundle is missing. Run `pnpm build` first.");
}

/** The browser bundle source, written into a project as assets/ma-three.js. */
export function readThreeBundle(): string {
  return readFileSync(threeBundlePath(), "utf8");
}

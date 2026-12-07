import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MOTION_ASSET_NAME, readMotionBundle } from "@marketingagent/motion";
import type { ProjectFiles } from "./project.js";

export interface FontAsset {
  family: string;
  weight: number;
  /** Path relative to the repository's styles/fonts folder. */
  source: string;
  /** Path inside a render project. */
  projectPath: string;
}

/** The fonts this release bundles. Both are SIL OFL 1.1; see LICENSES.md. */
export const FONTS = {
  display: {
    family: "Bricolage Grotesque",
    weight: 700,
    source: "bricolage-grotesque/bricolage-grotesque-latin-700-normal.woff2",
    projectPath: "assets/fonts/bricolage-grotesque-700.woff2",
  },
  text: {
    family: "Inter",
    weight: 500,
    source: "inter/inter-latin-500-normal.woff2",
    projectPath: "assets/fonts/inter-500.woff2",
  },
} as const satisfies Record<string, FontAsset>;

function fontsDir(): URL {
  // packages/scenes/{src,dist}/assets.* -> repository root -> styles/fonts
  return new URL("../../../styles/fonts/", import.meta.url);
}

export function readFont(font: FontAsset): Uint8Array {
  return readFileSync(fileURLToPath(new URL(font.source, fontsDir())));
}

export function fontFaceCss(font: FontAsset): string {
  return `@font-face { font-family: "${font.family}"; src: url("${font.projectPath}") format("woff2"); font-weight: ${font.weight}; font-style: normal; font-display: block; }`;
}

/** Adds the motion runtime and the given fonts to a project. */
export function addRuntimeAssets(files: ProjectFiles, fonts: readonly FontAsset[]): void {
  files.set(`assets/${MOTION_ASSET_NAME}`, readMotionBundle());
  for (const font of fonts) files.set(font.projectPath, readFont(font));
}

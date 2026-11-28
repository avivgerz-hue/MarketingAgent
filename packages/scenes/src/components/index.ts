import type { Layer } from "@marketingagent/schema";
import type { Built } from "../types.js";
import type { BuildContext } from "../util.js";
import { buildBackground } from "./background.js";
import { buildIcon } from "./icon.js";
import { buildImage } from "./image.js";
import { buildList } from "./list.js";
import { buildShape } from "./shape.js";
import { buildText } from "./text.js";

export { iconNames } from "./icon.js";

/** Builds one layer into markup and geometry. */
export function buildLayer(layer: Layer, ctx: BuildContext): Built {
  switch (layer.component) {
    case "text":
    case "title":
      return buildText(layer, ctx);
    case "list":
      return buildList(layer, ctx);
    case "shape":
      return buildShape(layer, ctx);
    case "icon":
      return buildIcon(layer, ctx);
    case "image":
      return buildImage(layer, ctx);
    case "background":
      return buildBackground(layer, ctx);
  }
}

/**
 * Styles shared by every component. Everything is absolutely positioned in pixels the solver
 * computed, text never wraps by itself, and ligatures are off so the browser matches the
 * measurement glyph for glyph.
 */
export const COMPONENT_CSS = `
.world, .hud { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.tb, .ln, .wd, .ch, .mk, .it, .sh, .im, .bg, .fx, .mkr { position: absolute; margin: 0; padding: 0; }
.tb { font-kerning: normal; font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "calt" 0; }
.ln, .wd, .ch { white-space: pre; }
.mk { overflow: hidden; }
.bg { left: 0; top: 0; width: 100%; height: 100%; }
.fx { left: 0; top: 0; width: 100%; height: 100%; }
.im { background-repeat: no-repeat; }
.mkr { white-space: pre; }
.nn { display: inline-block; text-align: right; font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "liga" 0, "calt" 0; }
`;

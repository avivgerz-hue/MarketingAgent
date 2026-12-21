import type { Layer } from "@marketingagent/schema";
import type { FontFile } from "../fonts.js";
import type { Built } from "../types.js";
import { type BuildContext, uniqueFonts } from "../util.js";
import { buildBackground } from "./background.js";
import { buildCallout } from "./callout.js";
import { buildCard } from "./card.js";
import { buildCharacter } from "./character.js";
import { buildChart } from "./chart.js";
import { buildClip } from "./clip.js";
import { buildCode } from "./code.js";
import { buildDemo } from "./demo.js";
import { buildDevice } from "./device.js";
import { buildDiagram } from "./diagram.js";
import { buildHand } from "./hand.js";
import { buildIcon } from "./icon.js";
import { buildIllustration } from "./illustration.js";
import { buildImage } from "./image.js";
import { buildList } from "./list.js";
import { buildLogo } from "./logo.js";
import { buildMath } from "./math.js";
import { buildParty } from "./party.js";
import { buildScene3d } from "./scene3d.js";
import { buildShape } from "./shape.js";
import { buildSocial } from "./social.js";
import { buildText } from "./text.js";

export { CHARACTER_ORDER, CHARACTERS, characterArt, speechVisemes } from "./character.js";
export { makeFormatter, parseCsv } from "./chart.js";
export { tokenize as tokenizeCode } from "./code.js";
export { iconNames, iconPathData } from "./icon.js";
export { readSvgMark } from "./logo.js";
export { sceneSpec, THREE_ASSET } from "./scene3d.js";

/** Builds one layer into markup and geometry. */
export function buildLayer(layer: Layer, ctx: BuildContext): Built {
  // Components that set text through staticText report their fonts here.
  const used: FontFile[] = [];
  const built = buildOne(layer, { ...ctx, usedFonts: used });
  const fonts = used.length > 0 ? uniqueFonts([...built.fonts, ...used]) : built.fonts;
  return { ...built, fonts, counts: { ...countUnits(built), ...built.counts } };
}

/**
 * How many of each unit a component's markup holds, counted from the attribute its selector
 * names, so an animation that would find nothing to move is caught at compile time.
 */
function countUnits(built: Built): NonNullable<Built["counts"]> {
  const counts: NonNullable<Built["counts"]> = {};
  for (const key of ["items", "labels", "notes", "paths"] as const) {
    const attribute = /\[(data-[a-z-]+)\]$/.exec(built.units[key] ?? "")?.[1];
    if (attribute)
      counts[key] = built.html.split(new RegExp(`\\s${attribute}(?=[\\s>=])`)).length - 1;
  }
  return counts;
}

function buildOne(layer: Layer, ctx: BuildContext): Built {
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
    case "clip":
      return buildClip(layer, ctx);
    case "background":
      return buildBackground(layer, ctx);
    case "device":
      return buildDevice(layer, ctx);
    case "demo":
      return buildDemo(layer, ctx);
    case "diagram":
      return buildDiagram(layer, ctx);
    case "logo":
      return buildLogo(layer, ctx);
    case "math":
      return buildMath(layer, ctx);
    case "code":
      return buildCode(layer, ctx);
    case "chart":
      return buildChart(layer, ctx);
    case "callout":
      return buildCallout(layer, ctx);
    case "card":
      return buildCard(layer, ctx);
    case "illustration":
      return buildIllustration(layer, ctx);
    case "scene3d":
      return buildScene3d(layer, ctx);
    case "character":
      return buildCharacter(layer, ctx);
    case "hand":
      return buildHand(layer, ctx);
    case "party":
      return buildParty(layer, ctx);
    case "social":
      return buildSocial(layer, ctx);
  }
}

/**
 * Styles shared by every component. Everything is absolutely positioned in pixels the solver
 * computed, text never wraps by itself, and ligatures are off so the browser matches the
 * measurement glyph for glyph.
 */
export const COMPONENT_CSS = `
.world, .hud { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.world, .tb { will-change: transform; }
.tb, .ln, .wd, .ch, .mk, .it, .sh, .im, .bg, .fx, .mkr, .dv, .cl, .s3 { position: absolute; margin: 0; padding: 0; }
.tb { font-kerning: normal; font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "calt" 0; }
.ln, .wd, .ch { white-space: pre; }
.mk { overflow: hidden; }
.bg { left: 0; top: 0; width: 100%; height: 100%; }
.fx { left: 0; top: 0; width: 100%; height: 100%; }
.im { background-repeat: no-repeat; }
.mkr { white-space: pre; }
.nn { display: inline-block; text-align: right; font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "liga" 0, "calt" 0; }
`;

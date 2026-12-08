import type { Layer } from "@marketingagent/schema";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";
import { mix } from "./kit.js";

type HandLayer = Extract<Layer, { component: "hand" }>;

/** The art is drawn in a box this big (design pixels at a 1080 short side). The pen tip is at TIP. */
const ART = { w: 330, h: 330 } as const;
const TIP = { x: 36, y: 300 } as const;
const SKIN = "#e9b78f";

/**
 * An original hand holding a marker, drawn from shapes: a forearm in a sleeve that reaches in from
 * the lower right, a hand, a marker with its cap, and a finger and thumb over the barrel. The
 * runtime moves it so the tip of the marker follows the pen (see the `pen` animation).
 */
export function handArt(ink: string, skin: string, sleeve: string, tool: "marker" | "pen"): string {
  const shade = mix(skin, "#000000", 0.16);
  const barrel = tool === "pen" ? 11 : 15;
  const dark = mix(ink, "#000000", 0.35);
  const marker =
    `<g transform="translate(${TIP.x} ${TIP.y}) rotate(28)">` +
    `<path d="M -2.4 0 L 2.4 0 L ${barrel / 2} -30 L ${-barrel / 2} -30 Z" fill="${dark}"/>` +
    `<rect x="${-barrel / 2}" y="-212" width="${barrel}" height="184" rx="3.5" fill="${ink}"/>` +
    `<rect x="${-barrel / 2}" y="-52" width="${barrel}" height="7" fill="${dark}" opacity="0.55"/>` +
    `<rect x="${-barrel / 2}" y="-226" width="${barrel}" height="18" rx="4" fill="${dark}"/>` +
    `</g>`;
  const line = (x1: number, y1: number, x2: number, y2: number, w: number, color: string) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  return (
    // the forearm and the sleeve, reaching in from the lower right
    line(150, 215, 400, 402, 46, skin) +
    line(372, 381, 2200, 1750, 66, sleeve) +
    line(366, 377, 390, 395, 72, mix(sleeve, "#000000", 0.2)) +
    // the back of the hand
    `<ellipse cx="128" cy="205" rx="56" ry="40" transform="rotate(40 128 205)" fill="${skin}"/>` +
    // fingers curled behind the barrel
    line(112, 178, 86, 224, 17, shade) +
    line(130, 168, 104, 212, 17, shade) +
    marker +
    // the index finger and the thumb over the barrel
    line(120, 186, 70, 232, 17, skin) +
    line(60, 270, 66, 244, 18, skin) +
    `<ellipse cx="73" cy="236" rx="11" ry="9" fill="${skin}"/>`
  );
}

export function buildHand(layer: HandLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const id = elementId(ctx);
  const diagnostics = [];
  const scale = (props.scale ?? 1.25) * canvas.unit;
  const width = ART.w * scale;
  const height = ART.h * scale;
  const targets = [];
  for (const follow of props.follows) {
    const plan = ctx.pen?.find((p) => p.id === follow);
    if (!plan) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "hand-no-pen",
          `The hand follows "${follow}", but that layer has no "pen" animation in this scene.`,
          `Give "${follow}" an "in" of { "preset": "pen", "at": ..., "duration": ... }, and put the hand after it in the layers.`,
        ),
      );
      continue;
    }
    targets.push({ sel: plan.sel, at: plan.at, duration: plan.duration });
  }
  const skin = props.skin ? resolveColor(props.skin, style, "ink") : SKIN;
  const sleeve = props.sleeve ? resolveColor(props.sleeve, style, "accent") : style.colors.accent;
  const ink = props.color ? resolveColor(props.color, style, "ink") : style.colors.ink;
  const spec = JSON.stringify({
    targets,
    seed: props.seed ?? ctx.layerId.length + 7,
    wobble: round((props.wobble ?? 3) * canvas.unit),
    rest: props.rest ?? [1.05, 1.1],
    tip: [round(TIP.x * scale), round(TIP.y * scale)],
  }).replace(/"/g, "&quot;");
  const html =
    `<div id="${id}" class="sh" data-hand="${spec}" style="left:0;top:0;width:${px(width)};height:${px(height)};opacity:0;pointer-events:none">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(height)}" viewBox="0 0 ${ART.w} ${ART.h}" overflow="visible">${handArt(ink, skin, sleeve, props.tool ?? "marker")}</svg></div>`;
  void layout;
  const frame = { x: 0, y: 0, w: canvas.width, h: canvas.height };
  return {
    html,
    box: frame,
    ink: frame,
    size: { width, height },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics,
  };
}

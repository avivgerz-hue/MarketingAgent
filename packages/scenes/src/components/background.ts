import type { Layer } from "@marketingagent/schema";
import { type Built, round } from "../types.js";
import { type BuildContext, elementId, resolveColor } from "../util.js";

type BackgroundLayer = Extract<Layer, { component: "background" }>;

const GRAIN_SVG =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>";

function mixWithBlack(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

/**
 * A full canvas ground: a flat color or a quiet two tone, with a vignette and fine grain. The
 * grain also keeps encoders from banding dark gradients.
 */
export function buildBackground(layer: BackgroundLayer, ctx: BuildContext): Built {
  const { style, canvas } = ctx;
  const props = layer.props;
  const id = elementId(ctx);
  const base = resolveColor(props.color, style, "ground");
  const kind = props.kind ?? "solid";
  const lift = kind === "duotone" ? resolveColor(props.to, style, "groundLift") : undefined;
  const grain = props.grain ?? style.texture.grain;
  const vignette = props.vignette ?? style.texture.vignette;

  const ground = lift
    ? `background:radial-gradient(ellipse 70% 62% at 50% 46%, ${lift} 0%, ${base} 100%)`
    : `background:${base}`;
  const shade = style.mode === "dark" ? mixWithBlack(base, 0.5) : mixWithBlack(base, 0.22);
  const html =
    `<div id="${id}" class="bg" style="${ground}">` +
    (vignette > 0
      ? `<div class="fx" style="background:radial-gradient(ellipse 85% 80% at 50% 48%, rgba(0,0,0,0) 45%, ${shade.replace("rgb(", "rgba(").replace(")", `, ${round(vignette, 3)})`)} 100%)"></div>`
      : "") +
    (grain > 0
      ? `<div class="fx" style="opacity:${round(grain, 3)};mix-blend-mode:${style.mode === "dark" ? "overlay" : "multiply"};background-image:url(&quot;${GRAIN_SVG}&quot;);background-size:240px 240px"></div>`
      : "") +
    "</div>";
  const full = { x: 0, y: 0, w: canvas.width, h: canvas.height };
  return {
    html,
    box: full,
    ink: full,
    size: { width: canvas.width, height: canvas.height },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics: [],
  };
}

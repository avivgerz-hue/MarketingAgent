import { SHADER_WIDTH, type ShaderQuality } from "@marketingagent/motion";
import type { GroundPattern, Layer } from "@marketingagent/schema";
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

function toHex(rgb: string): string {
  const parts = /rgba?\(([^)]+)\)/
    .exec(rgb)?.[1]
    ?.split(",")
    .map((v) => Number(v.trim())) ?? [128, 128, 128];
  return `#${parts
    .slice(0, 3)
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${round(alpha, 3)})`;
}

/**
 * The pack's ground pattern as CSS. Patterns are deterministic gradients and tiny SVG tiles, so
 * they are identical on every machine and cost nothing at render time. Strength is the share of
 * the ink color that shows.
 */
function patternLayers(
  pattern: GroundPattern,
  style: BuildContext["style"],
  cell: number,
  strength: number,
): string[] {
  const c = style.colors;
  const line = (alpha: number) => rgba(style.mode === "dark" ? c.ink : c.ink, alpha * strength);
  switch (pattern) {
    case "none":
      return [];
    case "grid":
      return [
        `background-image:linear-gradient(${line(0.5)} 1px, transparent 1px), linear-gradient(90deg, ${line(0.5)} 1px, transparent 1px);background-size:${cell}px ${cell}px`,
      ];
    case "blueprint":
      return [
        `background-image:linear-gradient(${rgba(c.accent, 0.5 * strength)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(c.accent, 0.5 * strength)} 1px, transparent 1px), linear-gradient(${rgba(c.accent, 0.22 * strength)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(c.accent, 0.22 * strength)} 1px, transparent 1px);background-size:${cell * 4}px ${cell * 4}px, ${cell * 4}px ${cell * 4}px, ${cell}px ${cell}px, ${cell}px ${cell}px`,
      ];
    case "dots":
      return [
        `background-image:radial-gradient(${line(0.9)} ${Math.max(1.5, cell * 0.06)}px, transparent ${Math.max(2, cell * 0.07)}px);background-size:${cell}px ${cell}px`,
      ];
    case "halftone":
      return [
        `background-image:radial-gradient(circle at 50% 50%, ${rgba(c.accent, 0.55 * strength)} ${cell * 0.2}px, transparent ${cell * 0.22}px);background-size:${cell}px ${cell}px;-webkit-mask-image:linear-gradient(160deg, #000 0%, transparent 62%);mask-image:linear-gradient(160deg, #000 0%, transparent 62%)`,
      ];
    case "scanlines":
      // CRT lines: a faint light line every few pixels, and a soft phosphor glow in the middle.
      return [
        `background-image:repeating-linear-gradient(0deg, ${rgba(c.ink, 0.06 * strength)} 0px, ${rgba(c.ink, 0.06 * strength)} 1px, transparent 1px, transparent ${Math.max(3, cell)}px), radial-gradient(ellipse 60% 55% at 50% 48%, ${rgba(c.accent, 0.1 * strength)} 0%, transparent 75%)`,
      ];
    case "stripes":
      return [
        `background-image:repeating-linear-gradient(135deg, ${rgba(c.accent, 0.5 * strength)} 0px, ${rgba(c.accent, 0.5 * strength)} ${cell * 0.25}px, transparent ${cell * 0.25}px, transparent ${cell}px)`,
      ];
    case "sunburst":
      return [
        `background-image:repeating-conic-gradient(from 0deg at 50% 62%, ${rgba(c.accent, 0.35 * strength)} 0deg ${360 / 28}deg, transparent ${360 / 28}deg ${360 / 14}deg)`,
      ];
    case "mesh":
      return [
        `background-image:radial-gradient(ellipse 60% 55% at 18% 22%, ${rgba(c.accent, 0.5 * strength)} 0%, transparent 70%), radial-gradient(ellipse 55% 60% at 85% 30%, ${rgba(c.accent2, 0.42 * strength)} 0%, transparent 70%), radial-gradient(ellipse 70% 55% at 55% 95%, ${rgba(c.accent, 0.3 * strength)} 0%, transparent 72%)`,
      ];
    case "horizon": {
      // A one point perspective floor: lines fan out from the vanishing point on the horizon, and
      // the cross lines bunch up toward it. Drawn as an SVG so every line is exact.
      const horizon = 66;
      const color = c.accent2;
      const lines: string[] = [];
      for (let i = -14; i <= 14; i += 1) {
        lines.push(`<line x1='50' y1='${horizon}' x2='${50 + i * 14}' y2='100'/>`);
      }
      for (let k = 1; k <= 12; k += 1) {
        const y = horizon + (100 - horizon) * (k / 12) ** 2.1;
        lines.push(`<line x1='0' y1='${round(y, 2)}' x2='100' y2='${round(y, 2)}'/>`);
      }
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><defs><linearGradient id='f' gradientUnits='userSpaceOnUse' x1='0' y1='${horizon}' x2='0' y2='100'><stop offset='0' stop-color='${color}' stop-opacity='0.15'/><stop offset='1' stop-color='${color}' stop-opacity='${round(0.9 * strength, 2)}'/></linearGradient></defs><rect x='0' y='${horizon}' width='100' height='${100 - horizon}' fill='${c.accent}' fill-opacity='${round(0.1 * strength, 2)}'/><g stroke='url(%23f)' stroke-width='0.9' vector-effect='non-scaling-stroke' fill='none'>${lines.join("")}</g></svg>`;
      return [
        `background-image:url(&quot;data:image/svg+xml;utf8,${svg.replace(/#/g, "%23")}&quot;);background-size:100% 100%`,
      ];
    }
    case "chrome":
      return [
        `background-image:radial-gradient(ellipse 70% 45% at 18% -5%, ${rgba("#ffffff", 0.95 * strength)} 0%, transparent 70%), linear-gradient(115deg, transparent 12%, ${rgba(c.accent2, 0.2 * strength)} 28%, ${rgba("#ffffff", 0.8 * strength)} 37%, transparent 46%, ${rgba(c.accent2, 0.16 * strength)} 62%, ${rgba("#ffffff", 0.7 * strength)} 70%, transparent 82%)`,
      ];
    case "orbs":
      // Big flat circles half off the frame, the way flat explainers dress an empty ground.
      return [
        `background-image:radial-gradient(circle at 92% 8%, ${rgba(c.accent2, 0.2 * strength)} 0, ${rgba(c.accent2, 0.2 * strength)} 21%, transparent 21.2%), radial-gradient(circle at 4% 100%, ${rgba(c.accent2, 0.14 * strength)} 0, ${rgba(c.accent2, 0.14 * strength)} 17%, transparent 17.2%), radial-gradient(circle at 80% 110%, ${rgba(c.accent2, 0.12 * strength)} 0, ${rgba(c.accent2, 0.12 * strength)} 14%, transparent 14.2%)`,
      ];
    case "hills":
      // Three layers of cut paper along the bottom, each a little darker, with paper fiber on top.
      return [
        `background-image:radial-gradient(ellipse 70% 26% at 15% 106%, ${rgba(c.accent2, 0.42 * strength)} 0, ${rgba(c.accent2, 0.42 * strength)} 99%, transparent 100%), radial-gradient(ellipse 75% 24% at 80% 104%, ${rgba(c.accent, 0.3 * strength)} 0, ${rgba(c.accent, 0.3 * strength)} 99%, transparent 100%), radial-gradient(ellipse 90% 20% at 45% 104%, ${rgba(c.ink, 0.12 * strength)} 0, ${rgba(c.ink, 0.12 * strength)} 99%, transparent 100%), radial-gradient(${rgba("#000000", 0.05)} 1px, transparent 1.4px);background-size:100% 100%, 100% 100%, 100% 100%, ${Math.max(4, Math.round(cell))}px ${Math.max(4, Math.round(cell))}px`,
      ];
    case "paper":
      return [
        `background-image:radial-gradient(${rgba("#000000", 0.05 * strength)} 1px, transparent 1.4px), radial-gradient(${rgba("#000000", 0.035 * strength)} 1px, transparent 1.6px);background-size:${cell}px ${cell}px, ${Math.round(cell * 1.7)}px ${Math.round(cell * 1.7)}px;background-position:0 0, ${Math.round(cell * 0.5)}px ${Math.round(cell * 0.3)}px`,
      ];
  }
}

/**
 * A full canvas ground: the pack's color and pattern (or a flat color or two tone when the layer
 * asks), with a vignette and fine grain. The grain also keeps encoders from banding dark gradients.
 */
export function buildBackground(layer: BackgroundLayer, ctx: BuildContext): Built {
  const { style, canvas } = ctx;
  const props = layer.props;
  const id = elementId(ctx);
  const base = resolveColor(props.color, style, "ground");
  const kind = props.kind ?? "pack";
  const lift =
    kind === "duotone" || kind === "pack" ? resolveColor(props.to, style, "groundLift") : undefined;
  const grain = props.grain ?? style.texture.grain;
  const vignette = props.vignette ?? style.texture.vignette;

  const ground = lift
    ? `background:radial-gradient(ellipse 70% 62% at 50% 46%, ${lift} 0%, ${base} 100%)`
    : `background:${base}`;
  const shade = style.mode === "dark" ? mixWithBlack(base, 0.5) : mixWithBlack(base, 0.22);
  const pattern =
    kind === "pack" || (kind === "solid" && style.ground.pattern === "horizon")
      ? patternLayers(
          style.ground.pattern,
          style,
          Math.max(4, Math.round(style.ground.scale * canvas.unit)),
          style.ground.strength,
        )
      : [];
  // The floor of a tall frame runs under the platform's own buttons and captions. Its lines fade out
  // before that band, so the detail there is the platform's, not ours.
  const portraitFade =
    style.ground.pattern === "horizon" && canvas.height > canvas.width * 1.3
      ? ";-webkit-mask-image:linear-gradient(180deg, #000 0%, #000 74%, transparent 90%);mask-image:linear-gradient(180deg, #000 0%, #000 74%, transparent 90%)"
      : "";
  // A shader is a small canvas stretched over the frame and redrawn from the clock.
  let canvasHtml = "";
  if (props.shader) {
    const quality = (props.quality ?? "medium") as ShaderQuality;
    const width = Math.min(SHADER_WIDTH[quality], canvas.width);
    const height = Math.max(1, Math.round((width * canvas.height) / canvas.width));
    const c = style.colors;
    const palette =
      props.shader === "grain"
        ? [style.mode === "dark" ? "#ffffff" : "#000000"]
        : props.shader === "paper"
          ? ["#4a3622"]
          : props.shader === "scanlines"
            ? [c.ink, c.accent]
            : [c.accent, c.accent2, c.accent, c.accent2];
    const colors = palette.map((v) => (v.startsWith("#") ? v : toHex(v)));
    canvasHtml = `<canvas class="fx" data-shader="${props.shader}" data-seed="${props.seed ?? 1}" data-q="${quality}" data-speed="${props.speed ?? 1}" data-i="${props.intensity ?? 0.8}" data-colors='${JSON.stringify(colors)}' width="${width}" height="${height}" style="width:100%;height:100%;${props.shader === "grain" || props.shader === "paper" ? `mix-blend-mode:${style.mode === "dark" ? "screen" : "multiply"}` : ""}"></canvas>`;
  }
  const html =
    `<div id="${id}" class="bg" style="${ground}">` +
    pattern.map((css) => `<div class="fx" style="${css}${portraitFade}"></div>`).join("") +
    canvasHtml +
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

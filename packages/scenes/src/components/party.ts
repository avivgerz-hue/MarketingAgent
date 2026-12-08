import { makeParticles, type ParticleSpec } from "@marketingagent/motion";
import type { Layer } from "@marketingagent/schema";
import { type Built, round } from "../types.js";
import { type BuildContext, elementId, resolveColor } from "../util.js";
import { mix } from "./kit.js";

type PartyLayer = Extract<Layer, { component: "party" }>;

const DEFAULT_COUNT = { confetti: 60, balloons: 14, sparkles: 24 } as const;

/** One piece, drawn at the origin and scaled by the runtime. Sizes are in design pixels. */
function piece(kind: PartyLayer["props"]["kind"], shape: number, color: string): string {
  if (kind === "confetti") {
    if (shape === 0) return `<rect x="-9" y="-5" width="18" height="10" rx="1.5" fill="${color}"/>`;
    if (shape === 1) return `<circle r="6" fill="${color}"/>`;
    return `<path d="M -10 0 Q -5 -8 0 0 T 10 0" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (kind === "balloons") {
    return (
      `<path d="M 0 40 C -4 60 4 70 0 100" fill="none" stroke="${color}" stroke-opacity="0.55" stroke-width="2"/>` +
      `<ellipse cx="0" cy="0" rx="28" ry="34" fill="${color}"/>` +
      `<path d="M -4 36 L 4 36 L 0 44 Z" fill="${color}"/>` +
      `<ellipse cx="-9" cy="-12" rx="6" ry="10" fill="#ffffff" opacity="0.32" transform="rotate(20 -9 -12)"/>`
    );
  }
  return (
    `<path d="M 0 -14 Q 2 -2 14 0 Q 2 2 0 14 Q -2 2 -14 0 Q -2 -2 0 -14 Z" fill="${color}"/>` +
    (shape === 0 ? `<circle cx="14" cy="-12" r="2.4" fill="${color}"/>` : "")
  );
}

export function buildParty(layer: PartyLayer, ctx: BuildContext): Built {
  const { style, canvas } = ctx;
  const props = layer.props;
  const id = elementId(ctx);
  const c = style.colors;
  // Never the ink colour: confetti the colour of the words makes the words harder to read.
  const palette = props.colors
    ? props.colors.map((x) => resolveColor(x, style, "accent"))
    : props.kind === "sparkles"
      ? [c.accent, mix(c.accent, "#ffffff", 0.5), c.accent2]
      : [c.accent, c.accent2, mix(c.accent, "#ffffff", 0.45), mix(c.accent2, "#ffffff", 0.45)];
  const spec: ParticleSpec = {
    kind: props.kind,
    count: props.count ?? DEFAULT_COUNT[props.kind],
    seed: props.seed ?? 11,
    colors: palette.length,
    burst: props.burst ?? 1.2,
  };
  const particles = makeParticles(spec);
  const unit = round(canvas.unit * (props.size ?? 1), 4);
  const body = particles
    .map(
      (p, i) =>
        `<g data-q="${i}" opacity="0">${piece(props.kind, p.shape, palette[p.color] ?? palette[0] ?? "#ffffff")}</g>`,
    )
    .join("");
  const data = JSON.stringify({ ...spec, w: canvas.width, h: canvas.height, unit }).replace(
    /"/g,
    "&quot;",
  );
  const html =
    `<div id="${id}" class="sh" data-party="${data}" style="left:0;top:0;width:${canvas.width}px;height:${canvas.height}px;pointer-events:none">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}" overflow="visible">${body}</svg></div>`;
  const frame = { x: 0, y: 0, w: canvas.width, h: canvas.height };
  return {
    html,
    box: frame,
    ink: frame,
    size: { width: canvas.width, height: canvas.height },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics: [],
  };
}

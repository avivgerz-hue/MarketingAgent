import type { Layer } from "@marketingagent/schema";
import { ICONS } from "../icons-data.js";
import { anchorIn } from "../layout.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";

type IconLayer = Extract<Layer, { component: "icon" }>;

export function iconNames(): string[] {
  return Object.keys(ICONS).sort();
}

/** A Lucide icon, square, fitted and anchored inside its grid box. */
export function buildIcon(layer: IconLayer, ctx: BuildContext): Built {
  const { style, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const nodes = ICONS[props.name];
  if (!nodes) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "unknown-icon",
        `There is no bundled icon "${props.name}".`,
        `Available icons: ${iconNames().join(", ")}.`,
      ),
    );
  }
  const size = Math.min(rect.w, rect.h);
  const placed = anchorIn(rect, size, size, layout.align, layout.valign);
  const color = resolveColor(props.color, style, "ink");
  const children = (nodes ?? [])
    .map(([tag, attributes]) => {
      const attrs = Object.entries(attributes)
        .map(([key, value]) => `${key}="${escapeHtml(value)}"`)
        .join(" ");
      return `<${tag} ${attrs} pathLength="1" data-p/>`;
    })
    .join("");
  const html =
    `<div id="${id}" class="sh" style="left:${px(placed.x)};top:${px(placed.y)};width:${px(size)};height:${px(size)}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(size)}" height="${round(size)}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${props.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round">${children}</svg></div>`;
  return {
    html,
    box: rect,
    ink: placed,
    size: { width: size, height: size },
    units: { paths: `#${id} [data-p]` },
    fonts: [],
    readWords: 0,
    diagnostics,
  };
}

import type { Layer } from "@marketingagent/schema";
import { ICONS } from "../icons-data.js";
import { anchorIn } from "../layout.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";

type IconLayer = Extract<Layer, { component: "icon" }>;

export function iconNames(): string[] {
  return Object.keys(ICONS).sort();
}

/** One path in the icon's 24 by 24 box for the whole icon, so it can morph into another icon. */
export function iconPathData(name: string): string | undefined {
  const nodes = ICONS[name];
  if (!nodes) return undefined;
  const n = (v: string | undefined) => Number(v ?? 0);
  return nodes
    .map(([tag, a]) => {
      switch (tag) {
        case "path":
          return a.d ?? "";
        case "circle": {
          const [cx, cy, r] = [n(a.cx), n(a.cy), n(a.r)];
          return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
        }
        case "ellipse": {
          const [cx, cy, rx, ry] = [n(a.cx), n(a.cy), n(a.rx), n(a.ry)];
          return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
        }
        case "rect":
          return `M${n(a.x)} ${n(a.y)}h${n(a.width)}v${n(a.height)}h${-n(a.width)}z`;
        case "line":
          return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`;
        case "polyline":
        case "polygon": {
          const pts = (a.points ?? "")
            .trim()
            .split(/[\s,]+/)
            .map(Number);
          const pairs: string[] = [];
          for (let i = 0; i + 1 < pts.length; i += 2) pairs.push(`${pts[i]} ${pts[i + 1]}`);
          return pairs.length ? `M${pairs.join("L")}${tag === "polygon" ? "z" : ""}` : "";
        }
        default:
          return "";
      }
    })
    .join("");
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
  const single = props.morphable ? iconPathData(props.name) : undefined;
  const children = (single ? [["path", { d: single }] as const] : (nodes ?? []))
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

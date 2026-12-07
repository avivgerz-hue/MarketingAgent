import type { Layer } from "@marketingagent/schema";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";
import { staticText } from "./kit.js";

type CalloutLayer = Extract<Layer, { component: "callout" }>;

interface Pt {
  x: number;
  y: number;
}

const STROKE = (color: string, width: number, extra = "") =>
  `fill="none" stroke="${color}" stroke-width="${round(width)}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" data-p ${extra}`;

/**
 * Annotations that point at things: an arrow that draws along a curve to its target, a box, a
 * circle or an underline around a region, a spotlight that dims everything else, a pointer label
 * on a leader line, a magnifier that enlarges a part of an image. Positions are shares of the
 * layer's own box, so a callout is placed over whatever it annotates by giving it the same
 * box. Strokes are `paths` (the `draw` preset draws them on), labels are `notes`.
 */
export function buildCallout(layer: CalloutLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const u = canvas.unit;
  const diagnostics = [];
  const color = resolveColor(props.color, style, "accent");
  const width = (props.strokeWidth ?? Math.max(5, style.shape.stroke * 0.9 + 3)) * u;
  const at = (p: Pt): Pt => ({ x: p.x * rect.w, y: p.y * rect.h });
  const region = (): Rect => {
    const c = at(props.at ?? { x: 0.5, y: 0.5 });
    const w = (props.size?.w ?? 0.3) * rect.w;
    const h = (props.size?.h ?? 0.2) * rect.h;
    return { x: c.x - w / 2, y: c.y - h / 2, w, h };
  };

  let svg = "";
  let html = "";
  let ink: Rect = rect;
  const marks: Rect[] = [];

  const label = (text: string, anchor: Pt, side: "above" | "below" | "left" | "right") => {
    const maxW = Math.min(rect.w * 0.4, 520 * u);
    const t = staticText(ctx, text, {
      role: "label",
      scale: 1.1,
      x: 0,
      y: 0,
      maxWidth: maxW,
      align: "left",
      color,
      maxLines: 2,
      dataAttr: "data-note",
    });
    const gap = 14 * u;
    let x = anchor.x - t.width / 2;
    let y = anchor.y - t.height / 2;
    if (side === "above") y = anchor.y - t.height - gap;
    if (side === "below") y = anchor.y + gap;
    if (side === "left") x = anchor.x - t.width - gap;
    if (side === "right") x = anchor.x + gap;
    x = Math.max(0, Math.min(rect.w - t.width, x));
    y = Math.max(0, Math.min(rect.h - t.height, y));
    const positioned = t.html.replace(/left:[-\d.]+px;top:[-\d.]+px/, `left:${px(x)};top:${px(y)}`);
    marks.push({ x: rect.x + x, y: rect.y + y, w: t.width, h: t.height });
    return positioned;
  };

  switch (props.kind) {
    case "arrow": {
      const p0 = at(props.from ?? { x: 0.1, y: 0.8 });
      const p1 = at(props.to ?? { x: 0.8, y: 0.2 });
      const length = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const bend = (props.curve ?? 0.25) * length * 0.5;
      const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const nx = length === 0 ? 0 : -(p1.y - p0.y) / length;
      const ny = length === 0 ? 0 : (p1.x - p0.x) / length;
      const ctrl = { x: mid.x + nx * bend, y: mid.y + ny * bend };
      // The arrowhead follows the tangent where the curve arrives.
      const angle = Math.atan2(p1.y - ctrl.y, p1.x - ctrl.x);
      const head = Math.max(18 * u, Math.min(46 * u, length * 0.1));
      const hx = (a: number) => round(p1.x - Math.cos(angle + a) * head);
      const hy = (a: number) => round(p1.y - Math.sin(angle + a) * head);
      svg =
        `<path d="M ${round(p0.x)} ${round(p0.y)} Q ${round(ctrl.x)} ${round(ctrl.y)} ${round(p1.x)} ${round(p1.y)}" ${STROKE(color, width)}/>` +
        `<path d="M ${hx(0.5)} ${hy(0.5)} L ${round(p1.x)} ${round(p1.y)} L ${hx(-0.5)} ${hy(-0.5)}" ${STROKE(color, width)}/>`;
      if (props.label) {
        html += label(props.label, p0, props.side ?? (p0.y > p1.y ? "below" : "above"));
      }
      break;
    }
    case "box": {
      const r = region();
      const radius = Math.min(r.w, r.h) * 0.12;
      svg =
        `<rect x="${round(r.x)}" y="${round(r.y)}" width="${round(r.w)}" height="${round(r.h)}" rx="${round(radius)}" fill="${color}" fill-opacity="0.12" stroke="none"/>` +
        `<rect x="${round(r.x)}" y="${round(r.y)}" width="${round(r.w)}" height="${round(r.h)}" rx="${round(radius)}" ${STROKE(color, width)}/>`;
      if (props.label)
        html += label(props.label, { x: r.x + r.w / 2, y: r.y }, props.side ?? "above");
      break;
    }
    case "circle": {
      const r = region();
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      // A hand drawn loop: a little more than one turn, spiralling out so the ends do not meet.
      const turns = 1.08;
      const steps = 48;
      const points: string[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * turns * Math.PI * 2 - Math.PI / 2;
        const grow = 1 + 0.06 * (i / steps);
        points.push(
          `${round(cx + Math.cos(a) * (r.w / 2) * grow)} ${round(cy + Math.sin(a) * (r.h / 2) * grow)}`,
        );
      }
      svg = `<path d="M ${points.join(" L ")}" ${STROKE(color, width)}/>`;
      if (props.label) html += label(props.label, { x: cx, y: r.y + r.h }, props.side ?? "below");
      break;
    }
    case "underline": {
      const r = region();
      const y = r.y + r.h;
      const wave = Math.min(10 * u, r.h * 0.25);
      svg = `<path d="M ${round(r.x)} ${round(y)} Q ${round(r.x + r.w * 0.25)} ${round(y - wave)} ${round(r.x + r.w * 0.5)} ${round(y)} T ${round(r.x + r.w)} ${round(y)}" ${STROKE(color, width)}/>`;
      if (props.label) html += label(props.label, { x: r.x + r.w / 2, y }, props.side ?? "below");
      break;
    }
    case "spotlight": {
      const r = region();
      const dim = props.dim ?? 0.72;
      const shade = style.mode === "dark" ? "#000000" : style.colors.ink;
      const radius = Math.min(r.w, r.h) * 0.14;
      // The dim layer has a hole: an even odd path, a rectangle with a rounded rectangle cut out.
      const hole = `M ${round(r.x + radius)} ${round(r.y)} H ${round(r.x + r.w - radius)} Q ${round(r.x + r.w)} ${round(r.y)} ${round(r.x + r.w)} ${round(r.y + radius)} V ${round(r.y + r.h - radius)} Q ${round(r.x + r.w)} ${round(r.y + r.h)} ${round(r.x + r.w - radius)} ${round(r.y + r.h)} H ${round(r.x + radius)} Q ${round(r.x)} ${round(r.y + r.h)} ${round(r.x)} ${round(r.y + r.h - radius)} V ${round(r.y + radius)} Q ${round(r.x)} ${round(r.y)} ${round(r.x + radius)} ${round(r.y)} Z`;
      svg = `<path d="M 0 0 H ${round(rect.w)} V ${round(rect.h)} H 0 Z ${hole}" fill="${shade}" fill-opacity="${dim}" fill-rule="evenodd" data-p stroke="none"/>`;
      if (props.label)
        html += label(props.label, { x: r.x + r.w / 2, y: r.y + r.h }, props.side ?? "below");
      break;
    }
    case "pointer": {
      const target = at(props.to ?? { x: 0.7, y: 0.5 });
      const from = at(props.from ?? { x: 0.3, y: 0.2 });
      svg =
        `<path d="M ${round(from.x)} ${round(from.y)} L ${round(target.x)} ${round(target.y)}" ${STROKE(color, Math.max(2, width * 0.6))}/>` +
        `<circle cx="${round(target.x)}" cy="${round(target.y)}" r="${round(Math.max(6, width * 1.4))}" fill="${color}" stroke="none" data-p pathLength="1"/>`;
      html += label(
        props.label ?? "Look here",
        from,
        props.side ?? (from.y > target.y ? "below" : "above"),
      );
      break;
    }
    case "bracket": {
      const a = at(props.from ?? { x: 0.1, y: 0.5 });
      const b = at(props.to ?? { x: 0.9, y: 0.5 });
      const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      const tick = 16 * u;
      const d = horizontal
        ? `M ${round(a.x)} ${round(a.y + tick)} V ${round(a.y)} H ${round(b.x)} V ${round(b.y + tick)}`
        : `M ${round(a.x + tick)} ${round(a.y)} H ${round(a.x)} V ${round(b.y)} H ${round(b.x + tick)}`;
      svg = `<path d="${d}" ${STROKE(color, width)}/>`;
      if (props.label) {
        html += label(
          props.label,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          props.side ?? (horizontal ? "above" : "left"),
        );
      }
      break;
    }
    case "magnifier": {
      const r = region();
      const radius = Math.min(r.w, r.h) / 2;
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      if (!props.src) {
        diagnostics.push(
          diagnostic(
            ctx,
            "error",
            "magnifier-needs-image",
            "A magnifier needs an image to enlarge.",
            'Set "src" to a project image (the screenshot the callout sits on).',
          ),
        );
      }
      const zoom = props.zoom ?? 2.4;
      const src = props.src ? ctx.asset(props.src) : "";
      // The lens shows the image at `zoom` times the layer's size, centred on the point it looks at.
      const focus = at(props.to ?? props.at ?? { x: 0.5, y: 0.5 });
      const left = radius - focus.x * zoom;
      const top = radius - focus.y * zoom;
      const angle = Math.PI / 4;
      const hx0 = cx + Math.cos(angle) * radius;
      const hy0 = cy + Math.sin(angle) * radius;
      svg =
        `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(radius)}" ${STROKE(color, width * 1.4)}/>` +
        `<path d="M ${round(hx0)} ${round(hy0)} L ${round(hx0 + Math.cos(angle) * radius * 0.7)} ${round(hy0 + Math.sin(angle) * radius * 0.7)}" ${STROKE(color, width * 2.2)}/>`;
      html +=
        `<div style="position:absolute;left:${px(cx - radius)};top:${px(cy - radius)};width:${px(radius * 2)};height:${px(radius * 2)};border-radius:50%;overflow:hidden;box-shadow:0 ${round(10 * u)}px ${round(26 * u)}px rgba(0,0,0,0.3)">` +
        `<div style="position:absolute;left:${px(left)};top:${px(top)};width:${px(rect.w * zoom)};height:${px(rect.h * zoom)};background-image:url('${escapeHtml(src)}');background-size:100% 100%"></div></div>`;
      if (props.label) html += label(props.label, { x: cx, y: cy + radius }, props.side ?? "below");
      break;
    }
  }

  if (props.kind !== "spotlight") {
    // The ink is what is actually drawn, so overlap checks only see the annotation, not its empty box.
    const drawn = marks.length > 0 ? marks : [];
    const edge = (props.at ?? props.to ?? props.from) !== undefined;
    if (edge && props.kind !== "arrow" && props.kind !== "pointer" && props.kind !== "bracket") {
      const r = region();
      ink = { x: rect.x + r.x, y: rect.y + r.y, w: r.w, h: r.h };
    } else if (props.kind === "arrow" || props.kind === "pointer" || props.kind === "bracket") {
      const a = at(props.from ?? { x: 0.1, y: 0.5 });
      const b = at(props.to ?? { x: 0.9, y: 0.5 });
      const x0 = Math.min(a.x, b.x);
      const y0 = Math.min(a.y, b.y);
      ink = {
        x: rect.x + x0,
        y: rect.y + y0,
        w: Math.max(Math.abs(a.x - b.x), width),
        h: Math.max(Math.abs(a.y - b.y), width),
      };
    }
    void drawn;
  }

  const out =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(rect.w)}" height="${round(rect.h)}" viewBox="0 0 ${round(rect.w)} ${round(rect.h)}" overflow="visible" style="position:absolute;left:0;top:0">${svg}</svg>${html}</div>`;
  return {
    html: out,
    box: rect,
    ink,
    size: { width: rect.w, height: rect.h },
    units: { paths: `#${id} [data-p]`, notes: `#${id} [data-note]` },
    counts: {
      paths: (svg.match(/ data-p/g) ?? []).length,
      notes: (html.match(/data-note/g) ?? []).length,
    },
    fonts: [],
    readWords: props.label ? props.label.split(/\s+/).length : 0,
    diagnostics,
  };
}

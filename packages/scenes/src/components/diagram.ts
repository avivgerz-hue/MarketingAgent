import type { Layer } from "@marketingagent/schema";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, elementId, resolveColor } from "../util.js";
import { cardCss, iconSvg, onTone, staticText } from "./kit.js";

type DiagramLayer = Extract<Layer, { component: "diagram" }>;
type Node = DiagramLayer["props"]["nodes"][number];

const TONES = { accent: "accent", accent2: "accent2", ink: "ink", muted: "surface" } as const;

/**
 * Simple diagrams that build up piece by piece: a flow, a cycle, a comparison, a timeline, a
 * stack. Nodes are `items` and connectors are `paths`, so a template can bring each in at the
 * moment the narration reaches it.
 */
export function buildDiagram(layer: DiagramLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const u = canvas.unit;
  const n = props.nodes.length;
  const portrait = rect.w < rect.h * 0.9;
  const c = style.colors;
  const lineColor = c.muted;
  let nodes = "";
  let paths = "";
  const rel = (r: Rect): Rect => ({ x: r.x - rect.x, y: r.y - rect.y, w: r.w, h: r.h });

  const nodeHtml = (
    node: Node,
    box: Rect,
    _index: number,
    opts: { iconSide?: boolean; compact?: boolean } = {},
  ): string => {
    const tone = TONES[node.tone ?? "muted"];
    const fg = onTone(style, tone);
    const pad = Math.min(box.w, box.h) * 0.1;
    const iconSize = opts.compact
      ? Math.min(box.h * 0.5, box.w * 0.26)
      : Math.min(box.w, box.h) * 0.3;
    let inner = "";
    let textX = pad;
    let textW = box.w - pad * 2;
    let textY = pad;
    if (node.icon) {
      if (opts.iconSide) {
        inner += iconSvg(node.icon, iconSize, fg, { left: pad, top: (box.h - iconSize) / 2 });
        textX = pad * 1.6 + iconSize;
        textW = box.w - textX - pad;
        textY = pad;
      } else {
        inner += `<div style="position:absolute;left:${px((box.w - iconSize) / 2)};top:${px(pad)};width:${px(iconSize)};height:${px(iconSize)}">${iconSvg(node.icon, iconSize, fg)}</div>`;
        textY = pad * 1.4 + iconSize;
      }
    }
    const label = staticText(ctx, node.label, {
      role: opts.compact ? "body" : "subhead",
      scale: opts.compact ? 0.85 : 0.85,
      x: textX,
      y: 0,
      maxWidth: textW,
      align: node.icon && opts.iconSide ? "left" : "center",
      color: fg,
      maxLines: 3,
      balance: true,
    });
    const labelTop = opts.iconSide ? (box.h - label.height) / 2 : textY;
    const labelHtml = label.html.replace(/top:[-\d.]+px/, `top:${px(labelTop)}`);
    let noteHtml = "";
    if (node.note && !opts.compact && box.h > label.height + textY + pad * 2) {
      const note = staticText(ctx, node.note, {
        role: "caption",
        scale: 0.8,
        x: textX,
        y: labelTop + label.height + pad * 0.3,
        maxWidth: textW,
        align: "center",
        color: tone === "surface" ? c.muted : fg,
        maxLines: 2,
      });
      noteHtml = note.html;
    }
    return `<div data-i style="position:absolute;left:${px(box.x)};top:${px(box.y)};width:${px(box.w)};height:${px(box.h)};${cardCss(style, box.w, box.h, tone, u)}">${inner}${labelHtml}${noteHtml}</div>`;
  };

  const arrow = (x0: number, y0: number, x1: number, y1: number): string => {
    const head = Math.max(14 * u, Math.hypot(x1 - x0, y1 - y0) * 0.14);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const hx = (a: number) => round(x1 - Math.cos(ang + a) * head);
    const hy = (a: number) => round(y1 - Math.sin(ang + a) * head);
    const d = `M ${round(x0)} ${round(y0)} L ${round(x1)} ${round(y1)} M ${hx(0.5)} ${hy(0.5)} L ${round(x1)} ${round(y1)} L ${hx(-0.5)} ${hy(-0.5)}`;
    return `<path d="${d}" pathLength="1" data-p fill="none" stroke="${lineColor}" stroke-width="${round(Math.max(3, 5 * u))}" stroke-linecap="round" stroke-linejoin="round"/>`;
  };

  let titleHtml = "";
  let area: Rect = { ...rect };
  if (props.title && props.kind !== "cycle") {
    const t = staticText(ctx, props.title, {
      role: "label",
      scale: 1.15,
      x: 0,
      y: 0,
      maxWidth: rect.w,
      align: "left",
      color: c.muted,
    });
    titleHtml = t.html;
    area = { x: rect.x, y: rect.y + t.height + 24 * u, w: rect.w, h: rect.h - t.height - 24 * u };
  }

  if (props.kind === "flow") {
    const gap = (portrait ? area.h : area.w) * 0.065;
    const along = ((portrait ? area.h : area.w) - gap * (n - 1)) / n;
    const across = portrait ? Math.min(area.w, along * 1.8) : Math.min(area.h, along * 1.3);
    props.nodes.forEach((node, i) => {
      const box: Rect = portrait
        ? { x: area.x + (area.w - across) / 2, y: area.y + i * (along + gap), w: across, h: along }
        : { x: area.x + i * (along + gap), y: area.y + (area.h - across) / 2, w: along, h: across };
      nodes += nodeHtml(node, rel(box), i, { iconSide: portrait });
      if (i < n - 1) {
        const a = rel(box);
        paths += portrait
          ? arrow(a.x + a.w / 2, a.y + a.h + gap * 0.12, a.x + a.w / 2, a.y + a.h + gap * 0.88)
          : arrow(a.x + a.w + gap * 0.12, a.y + a.h / 2, a.x + a.w + gap * 0.88, a.y + a.h / 2);
      }
    });
  } else if (props.kind === "cycle") {
    const cx = rect.w / 2;
    const cy = rect.h / 2;
    const wide = rect.w > rect.h * 1.15;
    const nodeW = wide
      ? Math.min(rect.w * (n > 4 ? 0.17 : 0.2), rect.h * 0.5)
      : Math.min(rect.w * (n > 4 ? 0.22 : 0.26), Math.min(rect.w, rect.h) * (n > 4 ? 0.5 : 0.62));
    const nodeH = nodeW * (portrait ? 0.95 : wide ? 0.82 : 0.78);
    const r = Math.max(10, rect.h / 2 - nodeH / 2 - 8 * u);
    const rxAll = Math.max(10, Math.min(rect.w / 2 - nodeW / 2 - 8 * u, r * (wide ? 2.3 : 1.9)));
    props.nodes.forEach((node, i) => {
      const ang = -Math.PI / 2 + (i / n) * Math.PI * 2;
      const box: Rect = {
        x: cx + Math.cos(ang) * rxAll - nodeW / 2,
        y: cy + Math.sin(ang) * r - nodeH / 2,
        w: nodeW,
        h: nodeH,
      };
      nodes += nodeHtml(node, box, i, { compact: true });
      const next = -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2;
      const rx = rxAll;
      const span = (next - ang) * 0.5;
      const a0 = ang + span * 0.42;
      const a1 = next - span * 0.42;
      const p0 = [cx + Math.cos(a0) * rx, cy + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * rx, cy + Math.sin(a1) * r];
      const mid = (a0 + a1) / 2;
      const ctrl = [cx + Math.cos(mid) * rx * 1.12, cy + Math.sin(mid) * r * 1.12];
      const ang2 = Math.atan2(
        (p1[1] as number) - (ctrl[1] as number),
        (p1[0] as number) - (ctrl[0] as number),
      );
      const head = 18 * u;
      const hp = (s: number) =>
        `${round((p1[0] as number) - Math.cos(ang2 + s) * head)} ${round((p1[1] as number) - Math.sin(ang2 + s) * head)}`;
      paths += `<path d="M ${round(p0[0] as number)} ${round(p0[1] as number)} Q ${round(ctrl[0] as number)} ${round(ctrl[1] as number)} ${round(p1[0] as number)} ${round(p1[1] as number)} M ${hp(0.5)} L ${round(p1[0] as number)} ${round(p1[1] as number)} L ${hp(-0.5)}" pathLength="1" data-p fill="none" stroke="${lineColor}" stroke-width="${round(Math.max(3, 5 * u))}" stroke-linecap="round" stroke-linejoin="round"/>`;
    });
    if (props.title) {
      const t = staticText(ctx, props.title, {
        role: "subhead",
        scale: 0.7,
        x: cx - Math.min(rect.w, rect.h) * 0.14,
        y: cy - 30 * u,
        maxWidth: Math.min(rect.w, rect.h) * 0.28,
        align: "center",
        color: c.ink,
        maxLines: 3,
        balance: true,
      });
      titleHtml = t.html.replace(/top:[-\d.]+px/, `top:${px(cy - t.height / 2)}`);
    }
  } else if (props.kind === "comparison") {
    const half = Math.ceil(n / 2);
    const cols = [props.nodes.slice(0, half), props.nodes.slice(half)];
    const headings = props.columns ?? [];
    const colW = (area.w - 40 * u) / 2;
    const headH = headings.length ? 80 * u : 0;
    cols.forEach((col, ci) => {
      const x = ci * (colW + 40 * u);
      if (headings[ci]) {
        const t = staticText(ctx, headings[ci] as string, {
          role: "subhead",
          scale: 0.95,
          x: x + (area.x - rect.x),
          y: area.y - rect.y,
          maxWidth: colW,
          align: "center",
          color: ci === 0 ? c.muted : c.accent,
        });
        titleHtml += t.html;
      }
      const rowH = (area.h - headH) / Math.max(1, half) - 16 * u;
      col.forEach((node, ri) => {
        const box: Rect = {
          x: x + (area.x - rect.x),
          y: area.y - rect.y + headH + ri * (rowH + 16 * u),
          w: colW,
          h: rowH,
        };
        nodes += nodeHtml(
          { ...node, tone: node.tone ?? (ci === 0 ? "muted" : "accent") },
          box,
          ri + ci * half,
          { iconSide: true, compact: true },
        );
      });
    });
    paths += `<path d="M ${round(area.w / 2 + (area.x - rect.x))} ${round(area.y - rect.y + headH)} L ${round(area.w / 2 + (area.x - rect.x))} ${round(area.y - rect.y + area.h)}" pathLength="1" data-p fill="none" stroke="${c.line}" stroke-width="${round(3 * u)}" stroke-dasharray="1 0"/>`;
  } else if (props.kind === "timeline") {
    const axis = portrait ? area.x - rect.x + area.w * 0.2 : area.y - rect.y + area.h / 2;
    paths += portrait
      ? `<path d="M ${round(axis)} ${round(area.y - rect.y)} L ${round(axis)} ${round(area.y - rect.y + area.h)}" pathLength="1" data-p fill="none" stroke="${c.line}" stroke-width="${round(6 * u)}" stroke-linecap="round"/>`
      : `<path d="M ${round(area.x - rect.x)} ${round(axis)} L ${round(area.x - rect.x + area.w)} ${round(axis)}" pathLength="1" data-p fill="none" stroke="${c.line}" stroke-width="${round(6 * u)}" stroke-linecap="round"/>`;
    props.nodes.forEach((node, i) => {
      const f = (i + 0.5) / n;
      const dot = 34 * u;
      const tone = TONES[node.tone ?? "accent"];
      if (portrait) {
        const y = area.y - rect.y + f * area.h;
        const box: Rect = {
          x: axis + dot,
          y: y - area.h / n / 2 + 6 * u,
          w: area.w - (axis - (area.x - rect.x)) - dot,
          h: area.h / n - 12 * u,
        };
        nodes += `<div data-i style="position:absolute;left:${px(axis - dot / 2)};top:${px(y - dot / 2)};width:${px(dot)};height:${px(dot)};border-radius:50%;background:${c[tone === "surface" ? "accent" : tone]};border:${px(4 * u)} solid ${c.ground}"></div>`;
        const t = staticText(ctx, node.label, {
          role: "subhead",
          scale: 0.62,
          x: box.x,
          y: y - 24 * u,
          maxWidth: box.w,
          color: c.ink,
          maxLines: 2,
        });
        nodes += `<div data-i style="position:absolute;left:0;top:0;width:0;height:0">${t.html}</div>`;
      } else {
        const x = area.x - rect.x + f * area.w;
        const up = i % 2 === 0;
        nodes += `<div data-i style="position:absolute;left:${px(x - dot / 2)};top:${px(axis - dot / 2)};width:${px(dot)};height:${px(dot)};border-radius:50%;background:${c[tone === "surface" ? "accent" : tone]};border:${px(4 * u)} solid ${c.ground}"></div>`;
        const colW = area.w / n - 20 * u;
        const t = staticText(ctx, node.label, {
          role: "subhead",
          scale: 0.6,
          x: x - colW / 2,
          y: 0,
          maxWidth: colW,
          align: "center",
          color: c.ink,
          maxLines: 3,
          balance: true,
        });
        const top = up ? axis - dot - t.height - 10 * u : axis + dot;
        nodes += `<div data-i style="position:absolute;left:0;top:0;width:0;height:0">${t.html.replace(/top:[-\d.]+px/, `top:${px(top)}`)}</div>`;
      }
    });
  } else {
    // stack: layers, widest at the bottom
    const gap = 14 * u;
    const rowH = (area.h - gap * (n - 1)) / n;
    props.nodes.forEach((node, i) => {
      const f = 1 - ((n - 1 - i) / Math.max(1, n)) * 0.55;
      const w = area.w * f;
      const box: Rect = {
        x: area.x - rect.x + (area.w - w) / 2,
        y: area.y - rect.y + (n - 1 - i) * (rowH + gap),
        w,
        h: rowH,
      };
      nodes += nodeHtml(
        { ...node, tone: node.tone ?? (i === n - 1 ? "accent" : "muted") },
        box,
        i,
        { iconSide: true, compact: true },
      );
    });
  }

  const html =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(rect.w)}" height="${round(rect.h)}" viewBox="0 0 ${round(rect.w)} ${round(rect.h)}" overflow="visible" style="position:absolute;left:0;top:0">${paths}</svg>` +
    `${nodes}${titleHtml}</div>`;
  void resolveColor;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: { items: `#${id} [data-i]`, paths: `#${id} [data-p]` },
    counts: { items: nodes.split("data-i").length - 1 },
    fonts: [],
    readWords: props.nodes.reduce((k, node) => k + node.label.split(/\s+/).length, 0),
    diagnostics: [],
  };
}

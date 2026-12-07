import type { Layer } from "@marketingagent/schema";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId } from "../util.js";
import { cardCss, iconSvg, onTone, staticText } from "./kit.js";

type CardLayer = Extract<Layer, { component: "card" }>;
type Props = CardLayer["props"];

const words = (text: string | undefined) => (text ? text.split(/\s+/).filter(Boolean).length : 0);

/**
 * Marketing blocks: a quote or testimonial card, a pricing card, a feature grid, a stat row, a
 * badge, a call to action with its URL, a comparison table and a stepper. Each is drawn in the
 * pack's own card language (radius, outline, depth) and its parts are `items`, so a scene can
 * bring them in one by one. Quotes are the user's own words, never written by the agent.
 */
export function buildCard(layer: CardLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const u = canvas.unit;
  const c = style.colors;
  const diagnostics: Built["diagnostics"] = [];
  let inner = "";
  let readWords = 0;
  let boxW = rect.w;
  let boxH = rect.h;
  let surface = true;
  let tone: "surface" | "accent" | "ink" = props.highlight ? "accent" : "surface";

  const need = (field: keyof Props, ok: boolean, what: string) => {
    if (!ok) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "card-missing",
          `A ${props.kind} card needs ${what}.`,
          `Set "${String(field)}" in the card's props.`,
        ),
      );
    }
    return ok;
  };

  /** Text at a position, tracked for the reading time. */
  const text = (value: string, o: Parameters<typeof staticText>[2]) => {
    readWords += words(value);
    return staticText(ctx, value, o);
  };

  const pad = Math.min(rect.w, rect.h) * 0.07;

  switch (props.kind) {
    case "quote": {
      need("quote", Boolean(props.quote), "the quote");
      const fg = onTone(style, tone);
      const muted = tone === "surface" ? c.muted : fg;
      let scale = 1;
      let block = "";
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const mark = staticText(ctx, "“", {
          role: "display",
          slot: "accent",
          scale: 1.8 * scale,
          x: pad,
          y: pad * 0.4,
          maxWidth: pad * 4,
          color: tone === "surface" ? c.accent : fg,
        });
        const quote = staticText(ctx, props.quote ?? "", {
          role: "headline",
          scale: 0.8 * scale,
          x: pad,
          y: pad * 0.4 + mark.height * 0.6,
          maxWidth: rect.w - pad * 2,
          color: fg,
          maxLines: 6,
          balance: true,
        });
        const byline = [props.author, props.role].filter(Boolean).join(" · ");
        const by = byline
          ? staticText(ctx, byline, {
              role: "label",
              x: pad,
              y: pad * 0.4 + mark.height * 0.6 + quote.height + pad * 0.7,
              maxWidth: rect.w - pad * 2,
              color: muted,
              maxLines: 2,
            })
          : undefined;
        const bottom = by?.height ?? 0;
        const total = pad * 0.4 + mark.height * 0.6 + quote.height + pad * 0.7 + bottom + pad;
        block = mark.html + quote.html + (by?.html ?? "");
        readWords = words(props.quote) + words(byline);
        if (total <= rect.h || scale < 0.5) {
          boxH = Math.min(rect.h, Math.max(total, rect.h * 0.55));
          break;
        }
        scale *= 0.88;
      }
      inner = block;
      break;
    }
    case "pricing": {
      need("price", Boolean(props.price), "a price");
      const fg = onTone(style, tone);
      const muted = tone === "surface" ? c.muted : fg;
      let y = pad;
      const plan = text(props.plan ?? "Plan", {
        role: "label",
        x: pad,
        y,
        maxWidth: rect.w - pad * 2,
        color: tone === "surface" ? c.accent : fg,
      });
      y += plan.height + pad * 0.5;
      const price = text(props.price ?? "$0", {
        role: "display",
        scale: 0.9,
        x: pad,
        y,
        maxWidth: rect.w - pad * 2,
        color: fg,
        maxLines: 1,
      });
      let period = "";
      if (props.period) {
        const p = text(props.period, {
          role: "body",
          scale: 0.8,
          x: pad + price.width + pad * 0.3,
          y: y + price.height * 0.5,
          maxWidth: rect.w - pad * 3 - price.width,
          color: muted,
          maxLines: 1,
        });
        period = p.html;
      }
      y += price.height + pad * 0.6;
      let rows = "";
      const line = `<div style="position:absolute;left:${px(pad)};top:${px(y)};width:${px(rect.w - pad * 2)};height:${px(Math.max(2, 2 * u))};background:${tone === "surface" ? c.line : fg};opacity:0.5"></div>`;
      y += pad * 0.7;
      const features = props.features ?? [];
      const rowH = Math.min(
        (rect.h - y - pad) / Math.max(1, features.length),
        staticText(ctx, "Ag", { role: "body", x: 0, y: 0, maxWidth: 400, color: fg }).height * 1.5,
      );
      features.forEach((feature, i) => {
        const t = text(feature, {
          role: "body",
          scale: 0.85,
          x: pad + rowH * 0.9,
          y: y + i * rowH + (rowH - rowH * 0.62) / 2,
          maxWidth: rect.w - pad * 2 - rowH * 0.9,
          color: fg,
          maxLines: 1,
        });
        rows += `${iconSvg("check", rowH * 0.58, tone === "surface" ? c.accent : fg, { left: pad, top: y + i * rowH + (rowH - rowH * 0.58) / 2 })}${t.html}`;
      });
      inner = plan.html + price.html + period + line + rows;
      break;
    }
    case "features": {
      surface = false;
      const items = props.items ?? [];
      need("items", items.length > 0, "items");
      const cols = Math.max(
        1,
        Math.min(
          props.grid ?? (rect.w > rect.h ? Math.min(3, items.length) : 1),
          items.length || 1,
        ),
      );
      const rowsN = Math.ceil(items.length / cols);
      const gap = Math.min(rect.w, rect.h) * 0.04;
      const cw = (rect.w - gap * (cols - 1)) / cols;
      const ch = Math.min((rect.h - gap * (rowsN - 1)) / rowsN, cw * 1.1);
      boxH = ch * rowsN + gap * (rowsN - 1);
      items.forEach((item, i) => {
        const x = (i % cols) * (cw + gap);
        const y = Math.floor(i / cols) * (ch + gap);
        const p = Math.min(cw, ch) * 0.1;
        const iconBox = Math.min(ch * 0.3, cw * 0.28);
        const icon = item.icon
          ? `<div style="position:absolute;left:${px(p)};top:${px(p)};width:${px(iconBox)};height:${px(iconBox)};border-radius:${round(iconBox * 0.3)}px;background:${c.accent}">${iconSvg(item.icon, iconBox * 0.56, c.ground, { left: iconBox * 0.22, top: iconBox * 0.22 })}</div>`
          : "";
        const top = item.icon ? p * 1.4 + iconBox : p;
        const t = text(item.title, {
          role: "subhead",
          scale: 0.8,
          x: p,
          y: top,
          maxWidth: cw - p * 2,
          color: c.ink,
          maxLines: 2,
        });
        const body = item.text
          ? text(item.text, {
              role: "body",
              scale: 0.72,
              x: p,
              y: top + t.height + p * 0.3,
              maxWidth: cw - p * 2,
              color: c.muted,
              maxLines: 3,
            })
          : undefined;
        inner += `<div data-i style="position:absolute;left:${px(x)};top:${px(y)};width:${px(cw)};height:${px(ch)};${cardCss(style, cw, ch, "surface", u)}">${icon}${t.html}${body?.html ?? ""}</div>`;
      });
      break;
    }
    case "stats": {
      surface = false;
      const stats = props.stats ?? [];
      need("stats", stats.length > 0, "stats");
      const n = Math.max(1, stats.length);
      const cw = rect.w / n;
      stats.forEach((stat, i) => {
        const value = text(stat.value, {
          role: "display",
          scale: 0.85,
          x: 0,
          y: 0,
          maxWidth: cw - pad,
          align: "center",
          color: c.ink,
          maxLines: 1,
        });
        const label = text(stat.label, {
          role: "label",
          x: 0,
          y: value.height + pad * 0.3,
          maxWidth: cw - pad,
          align: "center",
          color: c.muted,
          maxLines: 2,
        });
        const h = value.height + pad * 0.3 + label.height;
        boxH = Math.min(rect.h, h);
        const top = (rect.h - h) / 2;
        const shift = (html: string) =>
          html.replace(
            /left:([-\d.]+)px;top:([-\d.]+)px/,
            (_m, l, t) => `left:${px(Number(l) + i * cw + pad / 2)};top:${px(Number(t) + top)}`,
          );
        const divider =
          i > 0
            ? `<div style="position:absolute;left:${px(i * cw)};top:${px(top + h * 0.1)};width:${px(Math.max(2, 2 * u))};height:${px(h * 0.8)};background:${c.line}"></div>`
            : "";
        inner += `<div data-i style="position:absolute;left:0;top:0;width:${px(rect.w)};height:${px(rect.h)}">${divider}${shift(value.html)}${shift(label.html)}</div>`;
      });
      break;
    }
    case "badge": {
      need("text", Boolean(props.text), "the words");
      const fg = props.highlight === false ? c.ink : c.ground;
      const label = text(props.text ?? "New", {
        role: "label",
        scale: 1.1,
        x: 0,
        y: 0,
        maxWidth: rect.w,
        color: fg,
        maxLines: 1,
      });
      const iconSize = label.height * 0.9;
      const gap = label.height * 0.35;
      const padX = label.height * 0.7;
      const width = padX * 2 + label.width + (props.icon ? iconSize + gap : 0);
      const height = label.height * 1.7;
      boxW = Math.min(rect.w, width);
      boxH = Math.min(rect.h, height);
      surface = false;
      const place = (html: string, dx: number, dy: number) =>
        html.replace(
          /left:([-\d.]+)px;top:([-\d.]+)px/,
          (_m, l, t) => `left:${px(Number(l) + dx)};top:${px(Number(t) + dy)}`,
        );
      const icon = props.icon
        ? iconSvg(props.icon, iconSize, fg, { left: padX, top: (height - iconSize) / 2 })
        : "";
      inner =
        `<div data-i style="position:absolute;left:0;top:0;width:${px(width)};height:${px(height)};border-radius:${round(height / 2)}px;background:${props.highlight === false ? c.surface : c.accent};${props.highlight === false ? `border:${round(2 * u)}px solid ${c.line};box-sizing:border-box;` : ""}">` +
        `${icon}${place(label.html, padX + (props.icon ? iconSize + gap : 0), (height - label.height) / 2)}</div>`;
      break;
    }
    case "cta": {
      surface = false;
      need("headline", Boolean(props.headline), "a headline");
      const head = text(props.headline ?? "", {
        role: "display",
        scale: 0.62,
        x: 0,
        y: 0,
        maxWidth: rect.w,
        align: "center",
        color: c.ink,
        maxLines: 3,
        balance: true,
      });
      const label = text(props.button ?? "Get started", {
        role: "label",
        scale: 1.6,
        x: 0,
        y: 0,
        maxWidth: rect.w,
        color: c.ground,
        maxLines: 1,
      });
      const bh = label.height * 2.1;
      const bw = label.width + bh * 1.1;
      const url = props.url
        ? text(props.url, {
            role: "body",
            scale: 0.85,
            x: 0,
            y: 0,
            maxWidth: rect.w,
            align: "center",
            color: c.muted,
            maxLines: 1,
          })
        : undefined;
      const total = head.height + pad * 0.9 + bh + (url ? pad * 0.7 + url.height : 0);
      const top = Math.max(0, (rect.h - total) / 2);
      boxH = Math.min(rect.h, total);
      const down = (html: string, dx: number, dy: number) =>
        html.replace(
          /left:([-\d.]+)px;top:([-\d.]+)px/,
          (_m, l, t) => `left:${px(Number(l) + dx)};top:${px(Number(t) + dy)}`,
        );
      const buttonTop = top + head.height + pad * 0.9;
      const buttonLeft = (rect.w - bw) / 2;
      inner =
        down(head.html, 0, top) +
        `<div data-i style="position:absolute;left:${px(buttonLeft)};top:${px(buttonTop)};width:${px(bw)};height:${px(bh)};border-radius:${round(Math.min(bh / 2, style.shape.radius * bh))}px;background:${c.accent};${style.shape.depth === "hard" ? `border:${round(Math.max(2, style.shape.stroke) * u)}px solid ${c.ink};box-shadow:${round(8 * u)}px ${round(8 * u)}px 0 ${c.ink};` : style.shape.depth === "glow" ? `box-shadow:0 0 ${round(30 * u)}px ${c.accent}88;` : ""}box-sizing:border-box">` +
        `${down(label.html, (bw - label.width) / 2, (bh - label.height) / 2)}</div>` +
        (url ? down(url.html, 0, buttonTop + bh + pad * 0.7) : "");
      break;
    }
    case "table": {
      const columns = props.columns ?? [];
      const rowsData = props.rows ?? [];
      need("columns", columns.length > 0, "column headings");
      need("rows", rowsData.length > 0, "rows");
      const cols = Math.max(1, columns.length);
      const firstW = rect.w * (cols > 2 ? 0.34 : 0.45);
      const otherW = (rect.w - pad * 2 - firstW) / Math.max(1, cols - 1);
      const rowCount = rowsData.length + 1;
      const rowH = Math.min(rect.h / rowCount, rect.w * 0.12);
      boxH = rowH * rowCount;
      const cell = (value: string, col: number, row: number, head: boolean) => {
        const x = col === 0 ? pad : pad + firstW + (col - 1) * otherW;
        const w = col === 0 ? firstW - pad : otherW;
        const t = text(value, {
          role: head ? "label" : "body",
          scale: head ? 1 : 0.8,
          x,
          y: row * rowH + rowH * 0.2,
          maxWidth: w - pad * 0.3,
          align: col === 0 ? "left" : "center",
          color: head ? c.muted : col === cols - 1 && props.highlight ? c.accent : c.ink,
          maxLines: 2,
        });
        const dy = (rowH - t.height) / 2 - rowH * 0.2;
        return t.html.replace(/top:([-\d.]+)px/, (_m, v) => `top:${px(Number(v) + dy)}`);
      };
      let grid = "";
      if (props.highlight) {
        grid += `<div style="position:absolute;left:${px(pad + firstW + (cols - 2) * otherW)};top:0;width:${px(otherW)};height:${px(boxH)};background:${c.accent};opacity:0.12;border-radius:${round(10 * u)}px"></div>`;
      }
      columns.forEach((col, i) => {
        grid += cell(col, i, 0, true);
      });
      rowsData.forEach((row, r) => {
        const rowHtml = Array.from({ length: cols }, (_, i) =>
          cell(row[i] ?? "", i, r + 1, false),
        ).join("");
        const rule = `<div style="position:absolute;left:${px(pad)};top:${px((r + 1) * rowH)};width:${px(rect.w - pad * 2)};height:${px(Math.max(1, 1.5 * u))};background:${c.line}"></div>`;
        grid += `<div data-i style="position:absolute;left:0;top:0;width:${px(rect.w)};height:${px(boxH)}">${rule}${rowHtml}</div>`;
      });
      inner = grid;
      surface = false;
      break;
    }
    case "stepper": {
      surface = false;
      const steps = props.steps ?? [];
      need("steps", steps.length > 0, "steps");
      const n = Math.max(1, steps.length);
      const cw = rect.w / n;
      const dot = Math.min(cw * 0.34, rect.h * 0.34, 84 * u);
      const active = props.active ?? n - 1;
      boxH = Math.min(rect.h, dot * 2.6);
      const line =
        `<div style="position:absolute;left:${px(cw / 2)};top:${px(dot / 2 - Math.max(2, 3 * u) / 2)};width:${px(rect.w - cw)};height:${px(Math.max(2, 3 * u))};background:${c.line}"></div>` +
        `<div data-p style="position:absolute;left:${px(cw / 2)};top:${px(dot / 2 - Math.max(2, 3 * u) / 2)};width:${px(Math.max(0, (rect.w - cw) * (active / Math.max(1, n - 1))))};height:${px(Math.max(2, 3 * u))};background:${c.accent}"></div>`;
      let nodes = "";
      steps.forEach((step, i) => {
        const done = i <= active;
        const num = text(String(i + 1), {
          role: "label",
          scale: 1.1,
          x: 0,
          y: 0,
          maxWidth: dot,
          align: "center",
          color: done ? c.ground : c.muted,
          maxLines: 1,
        });
        const label = text(step, {
          role: "caption",
          x: i * cw + pad * 0.2,
          y: dot + pad * 0.5,
          maxWidth: cw - pad * 0.4,
          align: "center",
          color: i === active ? c.ink : c.muted,
          maxLines: 2,
        });
        const numHtml = num.html.replace(
          /left:([-\d.]+)px;top:([-\d.]+)px/,
          `left:0px;top:${px((dot - num.height) / 2)}`,
        );
        nodes += `<div data-i style="position:absolute;left:${px(i * cw + (cw - dot) / 2)};top:0;width:${px(dot)};height:${px(dot)};border-radius:50%;background:${done ? c.accent : c.surface};border:${round(Math.max(2, 3 * u))}px solid ${done ? c.accent : c.line};box-sizing:border-box">${numHtml}</div>${label.html}`;
      });
      inner = line + nodes;
      break;
    }
  }

  const shell = surface
    ? `${cardCss(style, boxW, boxH, tone === "accent" ? "accent" : "surface", u)}`
    : "";
  void tone;
  tone = "surface";
  const ink: Rect = { x: rect.x, y: rect.y, w: boxW, h: boxH };
  const html =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(boxW)};height:${px(boxH)};${shell}">` +
    `${inner}</div>`;
  const items = inner.split("data-i").length - 1;
  return {
    html,
    box: rect,
    ink,
    size: { width: boxW, height: boxH },
    units: { items: `#${id} [data-i]`, paths: `#${id} [data-p]` },
    counts: { items, paths: inner.split("data-p").length - 1 },
    fonts: [],
    readWords,
    diagnostics,
  };
}

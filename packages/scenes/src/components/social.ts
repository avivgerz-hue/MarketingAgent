import type { Layer } from "@marketingagent/schema";
import { MeasuredFont } from "../measure.js";
import { layoutText } from "../text-layout.js";
import { fontCss } from "../text-markup.js";
import { roleType } from "../type-engine.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml } from "../util.js";
import { cardCss, iconSvg, onTone, staticText } from "./kit.js";
import { type Keyframe, kfAttr } from "./track.js";

type SocialLayer = Extract<Layer, { component: "social" }>;

/**
 * The formats people already stop for, drawn in the pack's own type and color: a chat, a pile of
 * notifications, a search bar being typed, and a reply to a comment. Every word is measured with the
 * real glyphs, so it fits each aspect ratio. Every piece is an `item`, so a scene brings them in one
 * at a time. What they say is the user's own or plainly illustrative, never put in a real person's or
 * company's mouth.
 */

const count = (text: string | undefined) => (text ? text.split(/\s+/).filter(Boolean).length : 0);

/** The smallest size a stack may shrink to before it reports that it does not fit. */
const MIN_SCALE = 0.4;

interface Stack {
  html: string;
  width: number;
  height: number;
  words: number;
  items: number;
  /** Set when the stack holds keyframed pieces the runtime must drive. */
  tracked?: number;
}

type Draw = (scale: number) => Stack;

/** A phone is held upright and small: tall frames set everything nearly twice as large. */
const upright = (ctx: BuildContext) => (ctx.canvas.height > ctx.canvas.width ? 1.9 : 1);

const at = (x: number, y: number, w: number, h: number) =>
  `position:absolute;left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}`;

/** A bubble or card surface in the pack's shape language, with a chosen corner radius. */
function surface(
  ctx: BuildContext,
  w: number,
  h: number,
  tone: "surface" | "accent",
  radius: number,
  extra = "",
): string {
  return `<div style="${at(0, 0, w, h)};${cardCss(ctx.style, w, h, tone, ctx.canvas.unit)}border-radius:${round(radius)}px;${extra}"></div>`;
}

/** Corner radius of a bubble: round in soft packs, nearly square in hard edged ones. */
function bubbleRadius(ctx: BuildContext, line: number, height: number): number {
  const softness = Math.min(1, Math.max(0.12, ctx.style.shape.radius * 2.5));
  return Math.min(height / 2, line * 1.1) * softness;
}

function chat(layer: SocialLayer, ctx: BuildContext): Draw {
  const { style } = ctx;
  const props = layer.props;
  const rect = ctx.layout.rect;
  const messages = props.messages ?? [];
  return (shrink) => {
    const scale = shrink * 1.2 * upright(ctx);
    const base = roleType(style, "body", ctx.canvas, { scale: 1.3 * scale }).sizePx;
    const line = base * style.type.body.leading;
    const padX = base * 0.85;
    const padY = base * 0.55;
    const gap = base * 0.55;
    const width = Math.min(rect.w, Math.max(rect.w * 0.62, base * 22));
    let y = 0;
    let html = "";
    let words = 0;
    if (props.contact) {
      const d = line * 1.6;
      const initial = staticText(ctx, props.contact.slice(0, 1).toUpperCase(), {
        role: "label",
        scale: 1.5 * scale,
        x: 0,
        y: 0,
        maxWidth: d,
        align: "center",
        color: onTone(style, "accent"),
        maxLines: 1,
      });
      const name = staticText(ctx, props.contact, {
        role: "label",
        scale: 1.6 * scale,
        x: 0,
        y: 0,
        maxWidth: width - d - padX,
        color: style.colors.ink,
        maxLines: 1,
      });
      words += count(props.contact);
      html +=
        `<div style="${at(0, 0, d, d)};border-radius:50%;background:${style.colors.accent}">` +
        `<div style="${at(0, (d - initial.height) / 2, d, initial.height)}">${initial.html}</div></div>` +
        `<div style="${at(d + padX * 0.7, (d - name.height) / 2, name.width, name.height)}">${name.html}</div>` +
        `<div style="${at(0, d + gap * 0.8, width, Math.max(2, 2 * ctx.canvas.unit))};background:${style.colors.line}"></div>`;
      y = d + gap * 1.8;
    }
    for (const message of messages) {
      const mine = message.from === "me";
      const text = staticText(ctx, message.text, {
        role: "body",
        scale: 1.3 * scale,
        x: padX,
        y: padY,
        maxWidth: width * 0.8 - padX * 2,
        color: mine ? onTone(style, "accent") : style.colors.ink,
        maxLines: 4,
      });
      words += count(message.text);
      const w = text.width + padX * 2;
      const h = text.height + padY * 2;
      const r = bubbleRadius(ctx, line, h);
      const tail = `border-bottom-${mine ? "right" : "left"}-radius:${round(r * 0.25)}px;`;
      html +=
        `<div data-i style="${at(mine ? width - w : 0, y, w, h)}">` +
        `${surface(ctx, w, h, mine ? "accent" : "surface", r, tail)}${text.html}</div>`;
      y += h + gap;
    }
    return { html, width, height: Math.max(0, y - gap), words, items: messages.length };
  };
}

function notifications(layer: SocialLayer, ctx: BuildContext): Draw {
  const { style } = ctx;
  const rect = ctx.layout.rect;
  const list = layer.props.notifications ?? [];
  return (shrink) => {
    const scale = shrink * 1.3 * upright(ctx);
    const base = roleType(style, "body", ctx.canvas, { scale: 1.1 * scale }).sizePx;
    const pad = base * 0.75;
    const gap = base * 0.55;
    const icon = base * 2.1;
    const width = Math.min(rect.w, base * 27);
    const column = pad * 1.7 + icon;
    const room = width - column - pad;
    let y = 0;
    let html = "";
    let words = 0;
    for (const note of list) {
      const time = note.time
        ? staticText(ctx, note.time, {
            role: "caption",
            scale,
            x: 0,
            y: 0,
            maxWidth: room * 0.4,
            color: style.colors.muted,
            maxLines: 1,
          })
        : undefined;
      const app = staticText(ctx, note.app, {
        role: "caption",
        scale,
        x: column,
        y: pad,
        maxWidth: room - (time ? time.width + pad : 0),
        color: style.colors.muted,
        maxLines: 1,
      });
      let inner = app.html;
      if (time) {
        inner += `<div style="${at(width - pad - time.width, pad, time.width, time.height)}">${time.html}</div>`;
      }
      let bottom = pad + app.height + base * 0.2;
      const title = staticText(ctx, note.title, {
        role: "body",
        scale: 1.1 * scale,
        weight: 700,
        x: column,
        y: bottom,
        maxWidth: room,
        color: style.colors.ink,
        maxLines: 2,
      });
      inner += title.html;
      bottom += title.height;
      if (note.text) {
        const body = staticText(ctx, note.text, {
          role: "body",
          scale: 0.9 * scale,
          x: column,
          y: bottom + base * 0.15,
          maxWidth: room,
          color: style.colors.muted,
          maxLines: 2,
        });
        inner += body.html;
        bottom += base * 0.15 + body.height;
      }
      words += count(note.app) + count(note.title) + count(note.text);
      const h = Math.max(bottom + pad, icon + pad * 2);
      const r = bubbleRadius(ctx, base * 1.3, h);
      const badge =
        `<div style="${at(pad, pad, icon, icon)};border-radius:${round(bubbleRadius(ctx, base, icon))}px;background:${style.colors.accent}">` +
        `${iconSvg(note.icon ?? "bell", icon * 0.58, onTone(style, "accent"), { left: icon * 0.21, top: icon * 0.21 })}</div>`;
      html += `<div data-i style="${at(0, y, width, h)}">${surface(ctx, width, h, "surface", r)}${badge}${inner}</div>`;
      y += h + gap;
    }
    return { html, width, height: Math.max(0, y - gap), words, items: list.length };
  };
}

function search(layer: SocialLayer, ctx: BuildContext): Draw {
  const { style, canvas } = ctx;
  const props = layer.props;
  const rect = ctx.layout.rect;
  const query = props.query ?? "";
  const suggestions = props.suggestions ?? [];
  const typeAt = props.typeAt ?? 0.3;
  const speed = props.typeSpeed ?? 18;
  return (shrink) => {
    const scale = shrink * 1.2 * upright(ctx);
    const width = Math.min(rect.w, roleType(style, "body", canvas).sizePx * 40);
    const type = roleType(style, "body", canvas, { scale: 1.45 * scale });
    const icon = type.sizePx * 1.1;
    const edge = type.sizePx * 0.9;
    const left = edge + icon + type.sizePx * 0.6;
    const set = layoutText({
      text: query,
      font: type.font,
      sizePx: type.sizePx,
      trackingEm: type.trackingEm,
      leading: style.type.body.leading,
      upper: style.type.body.case === "upper",
      maxWidth: width - left - edge,
      maxLines: 2,
      balance: true,
      fit: "shrink",
      align: "left",
    });
    ctx.usedFonts?.push(type.font);
    const line = set.lineHeight;
    const textHeight = line * set.lines.length;
    const height = textHeight + line * 1.2;
    const textTop = (height - textHeight) / 2;
    const radius = bubbleRadius(ctx, line * 2, height);
    const metrics = MeasuredFont.of(type.font);
    const caretW = Math.max(2, set.sizePx * 0.09);
    let chars = "";
    const caret: Keyframe[] = [[0, left, textTop, 1, 1, 0]];
    let tracked = 0;
    let typedCount = 0;
    let last = { x: left, y: textTop };
    const moveCaret = (x: number, y: number) => {
      const on = round(typeAt + typedCount / speed, 3);
      caret.push([round(Math.max(0, on - 0.001), 3), round(last.x), round(last.y), 1, 1, 0]);
      last = { x, y };
      caret.push([on, round(x), round(y), 1, 1, 0]);
      typedCount += 1;
      return on;
    };
    for (const row of set.lines) {
      const y = textTop + row.top;
      for (const word of row.words) {
        const advances = metrics.advances(word.chars.map((c) => c.ch).join(""));
        word.chars.forEach((ch, i) => {
          const x = left + row.x + word.x + ch.x;
          const on = moveCaret(x + ((advances[i] ?? 0) + type.trackingEm) * set.sizePx, y);
          const track: Keyframe[] = [
            [0, 0, 0, 1, 0, 0],
            [round(Math.max(0, on - 0.001), 3), 0, 0, 1, 0, 0],
            [on, 0, 0, 1, 1, 0],
          ];
          chars += `<span ${kfAttr(track, true)} data-layout-allow-overlap style="opacity:0;position:absolute;left:${px(x)};top:${px(y)};white-space:pre">${escapeHtml(ch.ch)}</span>`;
          tracked += 1;
        });
        // The space after a word takes a keystroke too.
        typedCount += 1;
      }
    }
    let html =
      surface(ctx, width, height, "surface", radius) +
      iconSvg("search", icon, style.colors.accent, {
        left: edge,
        top: textTop + (line - icon) / 2,
      }) +
      `<div class="tb" style="${at(0, 0, width, height)};color:${style.colors.ink};${fontCss(type.font, set.sizePx, type.trackingEm, line)}">${chars}</div>` +
      `<div ${kfAttr(caret, true)} style="${at(0, line * 0.14, caretW, line * 0.72)};transform:translate(${px(left)},${px(textTop)});background:${style.colors.accent}"></div>`;
    tracked += 1;
    let y = height + type.sizePx * 0.6;
    for (const suggestion of suggestions) {
      const text = staticText(ctx, suggestion, {
        role: "body",
        scale: 1.15 * scale,
        x: left,
        y: 0,
        maxWidth: width - left - edge,
        color: style.colors.ink,
        maxLines: 1,
      });
      const h = text.height * 1.9;
      const small = icon * 0.72;
      html +=
        `<div data-i style="${at(0, y, width, h)}">${surface(ctx, width, h, "surface", bubbleRadius(ctx, h, h))}` +
        `${iconSvg("trending-up", small, style.colors.muted, { left: edge + (icon - small) / 2, top: (h - small) / 2 })}` +
        `<div style="${at(0, (h - text.height) / 2, width, text.height)}">${text.html}</div></div>`;
      y += h + type.sizePx * 0.3;
    }
    const total = suggestions.length > 0 ? y - type.sizePx * 0.3 : height;
    return {
      html,
      width,
      height: total,
      words: count(query) + suggestions.reduce((n, s) => n + count(s), 0),
      items: suggestions.length,
      tracked,
    };
  };
}

function comment(layer: SocialLayer, ctx: BuildContext): Draw {
  const { style } = ctx;
  const props = layer.props;
  const rect = ctx.layout.rect;
  return (shrink) => {
    const scale = shrink * 1.35 * upright(ctx);
    const base = roleType(style, "body", ctx.canvas, { scale: 1.1 * scale }).sizePx;
    const pad = base * 0.95;
    const avatar = base * 2;
    const width = Math.min(rect.w, base * 27);
    const label = staticText(ctx, `Reply to ${props.author ?? "a viewer"}'s comment`, {
      role: "caption",
      scale: 1.05 * scale,
      x: pad + avatar + pad * 0.6,
      y: 0,
      maxWidth: width - avatar - pad * 2.6,
      color: style.colors.muted,
      maxLines: 2,
    });
    const top = pad + Math.max(avatar, label.height) + base * 0.5;
    const body = staticText(ctx, props.comment ?? "", {
      role: "subhead",
      scale: 1.05 * scale,
      x: pad,
      y: top,
      maxWidth: width - pad * 2,
      color: style.colors.ink,
      maxLines: 4,
      balance: true,
    });
    const height = top + body.height + pad;
    const r = bubbleRadius(ctx, base * 1.3, height);
    const tail = base * 0.9;
    const html =
      `<div data-i style="${at(0, 0, width, height + tail)}">` +
      surface(ctx, width, height, "surface", r) +
      `<div style="${at(pad * 1.2, height - tail * 0.55, tail, tail)};background:${style.colors.surface};transform:rotate(45deg)"></div>` +
      `<div style="${at(pad, pad, avatar, avatar)};border-radius:50%;background:${style.colors.accent}">` +
      `${iconSvg("user", avatar * 0.6, onTone(style, "accent"), { left: avatar * 0.2, top: avatar * 0.2 })}</div>` +
      `<div style="${at(0, pad + Math.max(0, (avatar - label.height) / 2), width, label.height)}">${label.html}</div>` +
      body.html +
      "</div>";
    return {
      html,
      width,
      height: height + tail * 0.5,
      words: count(props.comment),
      items: 1,
    };
  };
}

const NEEDS: Record<
  SocialLayer["props"]["kind"],
  { field: keyof SocialLayer["props"]; what: string }
> = {
  chat: { field: "messages", what: "messages" },
  notifications: { field: "notifications", what: "notifications" },
  search: { field: "query", what: "a query" },
  comment: { field: "comment", what: "the comment" },
};

export function buildSocial(layer: SocialLayer, ctx: BuildContext): Built {
  const rect = ctx.layout.rect;
  const id = elementId(ctx);
  const diagnostics: Built["diagnostics"] = [];
  const needs = NEEDS[layer.props.kind];
  if (!layer.props[needs.field]) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "social-missing",
        `A ${layer.props.kind} layer needs ${needs.what}.`,
        `Set "${String(needs.field)}" in its props.`,
      ),
    );
  }
  const draw = { chat, notifications, search, comment }[layer.props.kind](layer, ctx);
  // Fits its box the way a title does: everything shrinks together until the stack fits.
  let scale = 1;
  let stack = draw(scale);
  while ((stack.height > rect.h || stack.width > rect.w + 0.5) && scale > MIN_SCALE) {
    scale *= 0.94;
    stack = draw(scale);
  }
  if (stack.height > rect.h + 0.5) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "text-overflow",
        `The ${layer.props.kind} needs ${Math.round(stack.height)} px but its box is ${Math.round(rect.h)} px (${ctx.canvas.aspect}).`,
        "Show fewer pieces, shorten the words, or give the layer more rows.",
      ),
    );
  }
  const x =
    ctx.layout.align === "start"
      ? rect.x
      : ctx.layout.align === "end"
        ? rect.x + rect.w - stack.width
        : rect.x + (rect.w - stack.width) / 2;
  const y =
    ctx.layout.valign === "start"
      ? rect.y
      : ctx.layout.valign === "end"
        ? rect.y + rect.h - stack.height
        : rect.y + (rect.h - stack.height) / 2;
  const box = { x, y, w: stack.width, h: stack.height };
  const tracked = stack.tracked ?? 0;
  return {
    html: `<div id="${id}" class="sh" style="left:${px(x)};top:${px(y)};width:${px(stack.width)};height:${px(stack.height)}">${stack.html}</div>`,
    box: rect,
    ink: box,
    size: { width: stack.width, height: stack.height },
    units: {
      items: `#${id} [data-i]`,
      ...(tracked > 0 ? { notes: `#${id} [data-kf]` } : {}),
    },
    counts: { items: stack.items, ...(tracked > 0 ? { notes: tracked } : {}) },
    fonts: [],
    // Words that arrive a piece at a time are each read once, as they land, not twice in one hold.
    readWords: stack.items > 1 ? Math.ceil(stack.words / 2) : stack.words,
    diagnostics,
  };
}

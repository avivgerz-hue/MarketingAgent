import type { Layer } from "@marketingagent/schema";
import { anchorIn } from "../layout.js";
import { layoutText } from "../text-layout.js";
import { fontCss, renderLines } from "../text-markup.js";
import { roleType } from "../type-engine.js";
import { type Built, px, type Rect } from "../types.js";
import {
  alignToText,
  type BuildContext,
  diagnostic,
  elementId,
  legibleOnGrounds,
  protectionCss,
  resolveColor,
  textToAlign,
} from "../util.js";
import { buildPathText } from "./path-text.js";

/** A word a viewer has to read: it has a letter in it. Step counters like "01 / 03" do not count. */
export function isReadable(token: string): boolean {
  return /\p{L}/u.test(token);
}

type TextLayer = Extract<Layer, { component: "text" | "title" }>;

/** Text and title share one implementation. A title is text whose role defaults to display. */
export function buildText(layer: TextLayer, ctx: BuildContext): Built {
  if (layer.props.path) return buildPathText(layer, ctx);
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const role = props.role ?? (layer.component === "title" ? "display" : "body");
  const spec = style.type[role];
  const rt = roleType(style, role, canvas, {
    slot: props.font,
    weight: props.weight,
    scale: props.scale,
    tracking: props.tracking,
    leading: props.leading,
  });
  const { font, sizePx, leading } = rt;
  const tracking = rt.trackingEm;
  const upper = (props.case ?? spec.case) === "upper";
  const align = props.align ?? alignToText(layout.align);
  const balance = props.balance ?? (role === "display" || role === "headline");
  const diagnostics = [];

  if (props.text.includes("{n}") && ctx.counterText === undefined) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "counter-without-count",
        'The text has {n} but the layer has no "count" animation.',
        'Add "in": {"preset": "count", "count": {...}} or remove {n}.',
      ),
    );
  }

  const rect = layout.rect;
  const result = layoutText({
    text: props.text,
    font,
    sizePx,
    trackingEm: tracking,
    leading,
    upper,
    maxWidth: rect.w,
    maxHeight: rect.h,
    maxLines: props.maxLines ?? (layer.component === "title" ? 5 : undefined),
    balance,
    fit: props.fit ?? "none",
    align,
    counterText: ctx.counterText,
    hanging: style.typography.hangingPunctuation,
    tabularNumbers: sizePx < 90 * canvas.unit,
  });
  for (const problem of result.problems) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "text-overflow",
        `${problem} (${canvas.aspect}, role ${role})`,
        'Give the layer more grid cells for this aspect with layout.at, shorten the text, use a smaller "role" or "scale", or set "fit": "shrink".',
      ),
    );
  }
  if (result.scale < 0.7 && props.fit !== "fill") {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "text-shrunk",
        `The text was shrunk to ${Math.round(result.scale * 100)} percent to fit (${canvas.aspect}).`,
      ),
    );
  }

  // Anchor the block by its optical edges: the cap top of the first line, the baseline of the last.
  const blockX = anchorIn(rect, result.width, 0, layout.align, "start").x;
  const inkHeight = result.lastBaseline - result.capTop;
  const top =
    layout.valign === "start"
      ? rect.y - result.capTop
      : layout.valign === "center"
        ? rect.y + (rect.h - inkHeight) / 2 - result.capTop
        : rect.y + rect.h - result.lastBaseline;

  const block: Rect = { x: blockX, y: top, w: result.width, h: result.height };
  const ink: Rect = {
    x: blockX,
    y: top + result.capTop,
    w: result.width,
    h: result.inkBottom - result.capTop,
  };
  const id = elementId(ctx);
  const rawColor = resolveColor(props.color, style, "ink");
  // Text in a pack accent or muted color stays readable on the pack's grounds (gradients included).
  const tinted = [style.colors.accent, style.colors.accent2, style.colors.muted]
    .map((c) => c.toLowerCase())
    .includes(rawColor.toLowerCase());
  const baseColor = tinted
    ? legibleOnGrounds(
        rawColor,
        style.colors.ink,
        [style.colors.ground, style.colors.groundLift],
        6.2,
      )
    : rawColor;
  const rawEmphasis = resolveColor(props.emphasis, style, "accent");
  const emphasisColor =
    props.emphasis === undefined || props.emphasis === "accent" || props.emphasis === "accent2"
      ? legibleOnGrounds(
          rawEmphasis,
          style.colors.ink,
          [style.colors.ground, style.colors.groundLift],
          4.0,
        )
      : rawEmphasis;

  // Text protection (R1): the pack's glow, in whichever of its ink and ground contrasts with the text.
  const protect = protectionCss(
    baseColor,
    [resolveColor("ground", style, "ground"), resolveColor("ink", style, "ink")],
    style.motion.techniques.protection,
  );
  const inner = renderLines(result, {
    baseColor,
    emphasisColor,
    wantWords: ctx.needs.words || ctx.needs.chars,
    wantChars: ctx.needs.chars,
    maskUnit: ctx.needs.maskUnit === "items" ? undefined : ctx.needs.maskUnit,
    // Big numbers keep their natural spacing: tabular digits leave a wide gap around a narrow 1.
    tabularNumbers: sizePx < 90 * canvas.unit,
  });
  const html =
    `<div id="${id}" class="tb" style="left:${px(block.x)};top:${px(block.y)};width:${px(block.w)};height:${px(block.h)};` +
    `color:${baseColor};${fontCss(font, result.sizePx, tracking, result.lineHeight)}${protect ? `;${protect}` : ""}">${inner}</div>`;

  const words = props.text
    .replace(/\*\*/g, "")
    .replace("{n}", ctx.counterText ?? "0")
    .split(/\s+/)
    .filter(Boolean).length;
  return {
    html,
    box: rect,
    ink,
    size: { width: block.w, height: block.h },
    units: {
      lines: `#${id} [data-l]`,
      words: `#${id} [data-w]`,
      chars: `#${id} [data-c]`,
      counter: `#${id} [data-n]`,
    },
    counts: {
      lines: result.lines.length,
      words: result.lines.reduce((n, l) => n + l.words.length, 0),
      chars: result.lines.reduce((n, l) => n + l.words.reduce((m, w) => m + w.chars.length, 0), 0),
    },
    fonts: [font],
    readWords: words,
    text: {
      value: props.text.replace(/\*\*/g, "").replace("{n}", ctx.counterText ?? "0"),
      color: baseColor,
      sizePx: result.sizePx,
      role,
      lines: result.lines.map((l) => ({
        text: l.words.map((w) => w.text).join(" "),
        width: l.width,
      })),
    },
    diagnostics,
  };
}

export { textToAlign };

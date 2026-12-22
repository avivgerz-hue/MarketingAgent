import type { Layer } from "@marketingagent/schema";
import { createHighlighterCoreSync, type HighlighterCore } from "shiki/core";
import css from "shiki/dist/langs/css.mjs";
import diff from "shiki/dist/langs/diff.mjs";
import go from "shiki/dist/langs/go.mjs";
import html from "shiki/dist/langs/html.mjs";
import javascript from "shiki/dist/langs/javascript.mjs";
import json from "shiki/dist/langs/json.mjs";
import jsx from "shiki/dist/langs/jsx.mjs";
import markdown from "shiki/dist/langs/markdown.mjs";
import python from "shiki/dist/langs/python.mjs";
import rust from "shiki/dist/langs/rust.mjs";
import bash from "shiki/dist/langs/shellscript.mjs";
import sql from "shiki/dist/langs/sql.mjs";
import toml from "shiki/dist/langs/toml.mjs";
import tsx from "shiki/dist/langs/tsx.mjs";
import typescript from "shiki/dist/langs/typescript.mjs";
import yaml from "shiki/dist/langs/yaml.mjs";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { findFont } from "../fonts.js";
import { anchorIn } from "../layout.js";
import { MeasuredFont } from "../measure.js";
import { roleType } from "../type-engine.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, contrastRatio, diagnostic, elementId, escapeHtml } from "../util.js";
import { cardCss, mix } from "./kit.js";

type CodeLayer = Extract<Layer, { component: "code" }>;

/** The languages shipped with the skill. The grammar files are MIT, from the TextMate community. */
const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  js: "javascript",
  javascript: "javascript",
  jsx: "jsx",
  tsx: "tsx",
  py: "python",
  python: "python",
  sh: "shellscript",
  bash: "shellscript",
  shell: "shellscript",
  zsh: "shellscript",
  json: "json",
  css: "css",
  html: "html",
  rs: "rust",
  rust: "rust",
  go: "go",
  yaml: "yaml",
  yml: "yaml",
  sql: "sql",
  md: "markdown",
  markdown: "markdown",
  toml: "toml",
  diff: "diff",
};

/** Placeholder colors the theme paints each category with; mapped to the pack's colors afterwards. */
const CATEGORY = {
  keyword: "#ff0001",
  string: "#ff0002",
  number: "#ff0003",
  fn: "#ff0004",
  type: "#ff0005",
  comment: "#ff0006",
  punct: "#ff0007",
  fg: "#ff0008",
  tag: "#ff0009",
} as const;
type Category = keyof typeof CATEGORY;

const THEME = {
  name: "ma-categories",
  type: "dark" as const,
  fg: CATEGORY.fg,
  bg: "#000000",
  settings: [
    { settings: { foreground: CATEGORY.fg } },
    {
      scope: ["comment", "punctuation.definition.comment"],
      settings: { foreground: CATEGORY.comment },
    },
    {
      scope: [
        "keyword",
        "storage",
        "storage.type",
        "storage.modifier",
        "keyword.control",
        "constant.language",
        "variable.language",
      ],
      settings: { foreground: CATEGORY.keyword },
    },
    {
      scope: ["string", "string.quoted", "punctuation.definition.string", "string.regexp"],
      settings: { foreground: CATEGORY.string },
    },
    {
      scope: ["constant.numeric", "constant.character", "constant.other"],
      settings: { foreground: CATEGORY.number },
    },
    {
      scope: [
        "entity.name.function",
        "support.function",
        "meta.function-call",
        "entity.name.command",
      ],
      settings: { foreground: CATEGORY.fn },
    },
    {
      scope: [
        "entity.name.type",
        "entity.name.class",
        "support.type",
        "support.class",
        "entity.other.inherited-class",
        "meta.type",
      ],
      settings: { foreground: CATEGORY.type },
    },
    {
      scope: [
        "entity.name.tag",
        "meta.tag",
        "support.type.property-name",
        "entity.other.attribute-name",
      ],
      settings: { foreground: CATEGORY.tag },
    },
    {
      scope: ["punctuation", "keyword.operator", "meta.brace"],
      settings: { foreground: CATEGORY.punct },
    },
  ],
};

let highlighter: HighlighterCore | undefined;
function shiki(): HighlighterCore {
  highlighter ??= createHighlighterCoreSync({
    themes: [THEME],
    langs: [
      ...bash,
      ...css,
      ...diff,
      ...go,
      ...html,
      ...javascript,
      ...json,
      ...jsx,
      ...markdown,
      ...python,
      ...rust,
      ...sql,
      ...toml,
      ...tsx,
      ...typescript,
      ...yaml,
    ],
    engine: createJavaScriptRegexEngine(),
  });
  return highlighter;
}

/** Pulls a color toward white or black until it reads on the background. */
function readable(color: string, bg: string, minimum: number): string {
  const towards =
    contrastRatio("#ffffff", bg) > contrastRatio("#000000", bg) ? "#ffffff" : "#000000";
  let out = color;
  for (let step = 0; step < 12 && contrastRatio(out, bg) < minimum; step += 1)
    out = mix(out, towards, 0.14);
  return out;
}

const ADD = "#3fb950";
const REMOVE = "#f85149";

export interface Token {
  text: string;
  category: Category | "plain";
  bold: boolean;
}

/** Highlighted tokens of every line. Plain text when the language is unknown. */
export function tokenize(
  code: string,
  lang: string | undefined,
): { lines: Token[][]; known: boolean } {
  const raw = code.replace(/\t/g, "  ").replace(/\n+$/, "").split("\n");
  const name = lang ? LANG_ALIASES[lang.toLowerCase()] : undefined;
  if (!name)
    return {
      lines: raw.map((text) => [{ text, category: "plain" as const, bold: false }]),
      known: false,
    };
  const byColor = new Map<string, Category>(
    Object.entries(CATEGORY).map(([k, v]) => [v, k as Category]),
  );
  // No time limit: the default stops part way through a line on a slow machine, and the same film
  // must always be colored the same way.
  const tokens = shiki().codeToTokensBase(raw.join("\n"), {
    lang: name,
    theme: "ma-categories",
    tokenizeTimeLimit: 0,
  });
  return {
    lines: tokens.map((line) =>
      line.map((t) => ({
        text: t.content,
        category: byColor.get((t.color ?? "").toLowerCase()) ?? "plain",
        bold: ((t.fontStyle ?? 0) & 2) !== 0,
      })),
    ),
    known: true,
  };
}

/**
 * A block of code in an editor window or a terminal. Every line is a unit (`items`, also
 * `lines`) so presets can reveal, dim, focus or fade them, and every character can be a unit
 * (`chars`) so typing has a rhythm. Highlighting is done here, at compile time, with Shiki and
 * the pack's own colors, so a theme can never clash with the style.
 */
export function buildCode(layer: CodeLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const kind = props.kind ?? "editor";

  let source = props.code ?? "";
  if (props.src) {
    try {
      source = Buffer.from(ctx.read?.(props.src) ?? new Uint8Array()).toString("utf8");
    } catch (error) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "bad-code-file",
          `Could not read "${props.src}": ${(error as Error).message}`,
        ),
      );
    }
  }
  if (source.trim() === "") {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "empty-code",
        "The code layer has no code.",
        "Give `code` or a `src` file.",
      ),
    );
    source = " ";
  }
  const guessed =
    props.lang ??
    (props.src ? props.src.split(".").pop() : kind === "terminal" ? "bash" : undefined);
  const parsed = tokenize(source, kind === "terminal" ? "bash" : guessed);
  if (
    !parsed.known &&
    kind === "editor" &&
    props.lang &&
    !["text", "plain", "txt"].includes(props.lang)
  ) {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "unknown-language",
        `No highlighter for "${props.lang}". It is shown as plain text.`,
        `Use one of: ${[...new Set(Object.values(LANG_ALIASES))].join(", ")}.`,
      ),
    );
  }
  const lines = parsed.lines;
  const rows = lines.length;

  // Palette: the pack's colors, adjusted to read on the panel.
  const panelDark = (props.theme ?? "dark") === "dark";
  const c = style.colors;
  const bg = panelDark
    ? mix(c.ground, "#04060a", style.mode === "dark" ? 0.5 : 0.9)
    : mix(c.ground, "#ffffff", 0.7);
  const fg = readable(
    panelDark
      ? style.mode === "dark"
        ? c.ink
        : c.ground
      : style.mode === "dark"
        ? c.ground
        : c.ink,
    bg,
    9,
  );
  const palette: Record<Category | "plain", string> = {
    keyword: readable(c.accent, bg, 4.8),
    string: readable(c.accent2, bg, 4.8),
    number: readable(mix(c.accent, c.accent2, 0.5), bg, 4.8),
    fn: readable(mix(fg, c.accent2, 0.35), bg, 6),
    type: readable(mix(c.accent2, fg, 0.45), bg, 5.5),
    comment: readable(mix(fg, bg, 0.52), bg, 3.4),
    punct: readable(mix(fg, bg, 0.3), bg, 5),
    tag: readable(c.accent, bg, 4.8),
    fg,
    plain: fg,
  };

  // Geometry.
  const mono = findFont("JetBrains Mono", 400);
  const monoBold = findFont("JetBrains Mono", 700);
  const advance = MeasuredFont.of(mono).advances("M")[0] ?? 0.6;
  const cols = Math.max(...lines.map((l) => l.reduce((n, t) => n + [...t.text].length, 0)), 8);
  const digits = String(rows).length;
  const numbers = props.numbers ?? kind === "editor";
  const leading = 1.5;
  const body = roleType(style, "body", canvas, {});
  const cap = body.sizePx * 3 * (props.size ?? 1);
  let fs = cap;
  const padRatio = 0.9;
  const barRatio = kind === "terminal" ? 2.3 : 2.5;
  const fit = (candidate: number) => {
    const pad = candidate * padRatio;
    const gutter = numbers ? (digits + 2) * advance * candidate : 0;
    const w = cols * advance * candidate + gutter + pad * 2;
    const h = rows * leading * candidate + pad * 2 + barRatio * candidate;
    return { w, h };
  };
  for (let i = 0; i < 40; i += 1) {
    const { w, h } = fit(fs);
    if (w <= rect.w && h <= rect.h) break;
    fs *= Math.min(rect.w / w, rect.h / h, 0.97);
  }
  const floor = 15 * canvas.unit;
  if (fs < floor) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "code-too-small",
        `The code would be drawn at ${round(fs / canvas.unit)}px, too small to read (${canvas.aspect}, ${cols} columns by ${rows} lines).`,
        "Show fewer lines, shorten the longest line, or give the layer more grid cells with layout.at.",
      ),
    );
  } else if (fs < 22 * canvas.unit) {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "code-small",
        `The code is small (${round(fs / canvas.unit)}px at ${canvas.aspect}).`,
        "Show fewer lines or shorten them.",
      ),
    );
  }
  const dims = fit(fs);
  const panelW = Math.min(rect.w, Math.max(dims.w, rect.w * 0.6));
  const panelH = Math.min(rect.h, dims.h);
  const at = anchorIn(
    rect,
    panelW,
    panelH,
    layout.align,
    layout.valign === "start" ? "center" : layout.valign,
  );
  const pad = fs * padRatio;
  const bar = fs * barRatio;
  const gutterW = numbers ? (digits + 2) * advance * fs : 0;
  const lineH = leading * fs;
  const cw = advance * fs;
  const rel = { x: at.x - rect.x, y: at.y - rect.y };

  const addSet = new Set(props.add ?? []);
  const removeSet = new Set(props.remove ?? []);
  const dimSet = new Set(props.dim ?? []);
  const wantChars = ctx.needs.chars;

  const fontCss = (bold: boolean) =>
    `font-family:'JetBrains Mono',monospace;font-weight:${bold ? monoBold.weight : mono.weight}`;
  let lineHtml = "";
  lines.forEach((tokens, index) => {
    const n = index + 1;
    const added = addSet.has(n);
    const removed = removeSet.has(n);
    const top = bar + pad + index * lineH;
    let _x = pad + gutterW;
    let text = "";
    const isOutput = kind === "terminal" && !/^\s*[$>]\s/.test(tokens.map((t) => t.text).join(""));
    for (const token of tokens) {
      const color = isOutput ? mix(fg, bg, 0.12) : palette[token.category];
      if (wantChars) {
        let chars = "";
        for (const ch of token.text) {
          chars += `<span data-c style="display:inline-block;white-space:pre">${escapeHtml(ch)}</span>`;
        }
        text += `<span style="color:${color};${token.bold ? "font-weight:700" : ""}">${chars}</span>`;
      } else {
        text += `<span style="color:${color};${token.bold ? "font-weight:700" : ""}">${escapeHtml(token.text)}</span>`;
      }
      _x += [...token.text].length * cw;
    }
    const tint = added ? ADD : removed ? REMOVE : undefined;
    const back = tint
      ? `background:${mix(bg, tint, 0.2)};box-shadow:inset ${px(fs * 0.22)} 0 0 ${tint};`
      : "";
    const num = numbers
      ? `<span style="position:absolute;left:${px(pad)};top:0;width:${px((digits + 0.4) * cw)};text-align:right;color:${mix(fg, bg, 0.62)}">${added ? "+" : removed ? "-" : n}</span>`
      : "";
    const flag = added ? "data-add" : removed ? "data-remove" : "";
    lineHtml += `<div class="cl" data-i data-n="${n}" ${flag} ${dimSet.has(n) ? "data-dim" : ""} style="position:absolute;left:0;top:${px(top)};width:${px(panelW)};height:${px(lineH)};line-height:${px(lineH)};white-space:pre;${back}${dimSet.has(n) ? "opacity:0.3;" : ""}${removed ? "text-decoration:line-through;text-decoration-color:rgba(248,81,73,0.55);" : ""}">${num}<span style="position:absolute;left:${px(pad + gutterW)};top:0">${text}</span></div>`;
  });

  const dot = (cx: number, color: string) =>
    `<div style="position:absolute;left:${px(cx)};top:${px(bar / 2 - fs * 0.4)};width:${px(fs * 0.8)};height:${px(fs * 0.8)};border-radius:50%;background:${color}"></div>`;
  const title = props.title ? escapeHtml(props.title) : "";
  const chrome =
    dot(pad, "#ff6058") +
    dot(pad + fs * 1.3, "#ffbd2e") +
    dot(pad + fs * 2.6, "#28c940") +
    (title
      ? `<div style="position:absolute;left:0;top:0;width:${px(panelW)};height:${px(bar)};line-height:${px(bar)};text-align:center;color:${mix(fg, bg, 0.45)};font-size:${px(fs * 0.82)};${fontCss(false)}">${title}</div>`
      : "") +
    `<div style="position:absolute;left:0;top:${px(bar - 1)};width:${px(panelW)};height:1px;background:${mix(fg, bg, 0.86)}"></div>`;

  const panel = `<div style="position:absolute;left:${px(rel.x)};top:${px(rel.y)};width:${px(panelW)};height:${px(panelH)};${cardCss(style, panelW, panelH, "surface", canvas.unit)}background:${bg};overflow:hidden;font-size:${px(fs)};${fontCss(false)};font-variant-ligatures:none;font-feature-settings:'liga' 0,'calt' 0;color:${fg}">${chrome}${lineHtml}</div>`;
  ctx.usedFonts?.push(mono, monoBold);
  const html = `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}">${panel}</div>`;
  const totalChars = lines.reduce((n, l) => n + l.reduce((m, t) => m + [...t.text].length, 0), 0);
  return {
    html,
    box: rect,
    ink: at,
    size: { width: rect.w, height: rect.h },
    units: { items: `#${id} .cl`, lines: `#${id} .cl`, chars: `#${id} [data-c]` },
    counts: { items: rows, lines: rows, chars: wantChars ? totalChars : 0 },
    fonts: [mono, monoBold],
    meta: {
      rows,
      cols,
      fontPx: fs,
      lineHeightPx: lineH,
      panel: { x: at.x, y: at.y, w: panelW, h: panelH },
    },
    readWords: Math.max(4, Math.round(totalChars / 24)),
    diagnostics,
  };
}

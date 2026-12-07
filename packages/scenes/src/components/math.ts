import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Layer } from "@marketingagent/schema";
import katex from "katex";
import { roleType } from "../type-engine.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";

type MathLayer = Extract<Layer, { component: "math" }>;

const require = createRequire(import.meta.url);

interface KatexAssets {
  css: string;
  files: Record<string, Uint8Array>;
}

let assets: KatexAssets | undefined;

/** KaTeX's stylesheet with only the woff2 sources, and the font files it refers to. */
function katexAssets(): KatexAssets {
  if (assets) return assets;
  const dist = join(dirname(require.resolve("katex/package.json")), "dist");
  const css = readFileSync(join(dist, "katex.min.css"), "utf8")
    // Keep the woff2 source of each face; the other formats are never requested.
    .replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g, "")
    .replace(/url\(fonts\//g, "url(assets/fonts/katex/");
  const files: Record<string, Uint8Array> = {};
  for (const name of readdirSync(join(dist, "fonts"))) {
    if (name.endsWith(".woff2"))
      files[`assets/fonts/katex/${name}`] = readFileSync(join(dist, "fonts", name));
  }
  assets = { css, files };
  return assets;
}

/**
 * A formula typeset with KaTeX, in the pack's ink color. KaTeX writes HTML and CSS, so the
 * result is real text the browser draws with KaTeX's own fonts. The formula is centred in its
 * box with flexbox, so the size is the only thing measured here.
 */
export function buildMath(layer: MathLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  let markup = "";
  try {
    markup = katex.renderToString(props.tex, {
      displayMode: props.display ?? true,
      output: "html",
      throwOnError: true,
      strict: "ignore",
      trust: false,
    });
  } catch (error) {
    diagnostics.push(
      diagnostic(
        ctx,
        "error",
        "bad-math",
        `KaTeX could not typeset "${props.tex}": ${(error as Error).message}`,
        "Check the TeX. Escape backslashes in JSON (write \\\\frac, not \\frac).",
      ),
    );
    markup = "";
  }
  const base = roleType(style, "headline", canvas, { scale: props.scale ?? 1 });
  const color = resolveColor(props.color, style, "ink");
  const justify =
    props.align === "left" ? "flex-start" : props.align === "right" ? "flex-end" : "center";
  const { css, files } = katexAssets();
  const html =
    `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)};display:flex;align-items:center;justify-content:${justify};color:${color};font-size:${round(base.sizePx)}px">` +
    `<div data-i class="mathbox">${markup}</div></div>`;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: { items: `#${id} [data-i]` },
    counts: { items: 1 },
    fonts: [],
    css: `${css}\n.mathbox .katex { font-size: 1em; }\n.mathbox .katex-display { margin: 0; }`,
    files,
    readWords: Math.max(2, props.tex.split(/\\[a-z]+|[^\w]+/i).filter(Boolean).length),
    diagnostics,
  };
}

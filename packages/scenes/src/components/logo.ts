import { createRandom } from "@marketingagent/motion";
import type { Layer } from "@marketingagent/schema";
import { imageSize } from "../demo/image-size.js";
import { anchorIn } from "../layout.js";
import { circleIn, type LogoPart, parseSvgLogo } from "../logo-svg.js";
import { MeasuredFont } from "../measure.js";
import { flattenPath, pointAt } from "../path.js";
import { layoutText } from "../text-layout.js";
import { fontCss, renderLines } from "../text-markup.js";
import { roleType } from "../type-engine.js";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";

type LogoLayer = Extract<Layer, { component: "logo" }>;

interface Mark {
  /** SVG path data (or shape elements) in the viewBox. */
  parts: string[];
  /** The parts with the look they had in the file. */
  styled: LogoPart[];
  /** A bitmap logo: the file, drawn as an image. It can be masked and lit, not drawn on. */
  raster?: { src: string } | undefined;
  viewBox: [number, number, number, number];
  /** The first path as 0 to 100 data, when the mark was given as `d`, for particles. */
  flat?: string | undefined;
}

/** The parts of an SVG file (shapes, groups, transforms, fills), with its viewBox. */
export function readSvgMark(svg: string): Mark | undefined {
  const parsed = parseSvgLogo(svg);
  if (parsed.parts.length === 0) return undefined;
  return { parts: parsed.parts.map((p) => p.d), styled: parsed.parts, viewBox: parsed.viewBox };
}

const RASTER = /\.(png|jpe?g|webp)$/i;

/**
 * A logo lockup that can reveal itself six ways. The markup carries what each reveal needs
 * (stroked and filled copies, pieces with flight data, glitch units, an extruded stack, particles);
 * the template picks the animation that matches the style.
 */
export function buildLogo(layer: LogoLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const fill = resolveColor(props.fill, style, "ink");
  const stroke = resolveColor(props.stroke ?? props.fill, style, "ink");
  const accent = style.colors.accent;
  const rand = createRandom(`${ctx.sceneId}:${layer.id}`);

  let mark: Mark | undefined;
  if (props.d)
    mark = {
      parts: [props.d],
      styled: [{ d: props.d, bbox: { x: 0, y: 0, w: 100, h: 100 } }],
      viewBox: [0, 0, 100, 100],
      flat: props.d,
    };
  else if (props.src && RASTER.test(props.src)) {
    const size = imageSize(ctx.read?.(props.src) ?? new Uint8Array());
    if (size)
      mark = {
        parts: [],
        styled: [],
        raster: { src: props.src },
        viewBox: [0, 0, size.width, size.height],
      };
    else
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "bad-logo",
          `The logo image "${props.src}" could not be read.`,
          "Use a PNG, JPEG or WebP file, or an SVG.",
        ),
      );
  } else if (props.src) {
    try {
      mark = readSvgMark(Buffer.from(ctx.read?.(props.src) ?? new Uint8Array()).toString("utf8"));
    } catch {
      mark = undefined;
    }
    if (!mark) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "bad-logo",
          `The logo file "${props.src}" has no paths, rectangles or circles to draw.`,
          "Use an SVG file, or give the mark as path data in `d`.",
        ),
      );
    }
  }

  const portrait = rect.w < rect.h * 1.05;
  const rt = roleType(style, "display", canvas, {});
  const gap = rect.h * 0.06;
  // Space: the mark is a square; the wordmark takes the rest, fit to it.
  const markSize = mark
    ? portrait
      ? Math.min(rect.w * 0.5, rect.h * 0.38)
      : Math.min(rect.h * 0.78, rect.w * 0.26)
    : 0;
  const aspect = mark ? mark.viewBox[2] / Math.max(1e-6, mark.viewBox[3]) : 1;
  // A wide mark (a horizontal lockup) gets its width, up to a limit; a tall one keeps the square.
  const markW = mark
    ? Math.min(markSize * Math.min(3, Math.max(1, aspect)), portrait ? rect.w * 0.8 : rect.w * 0.6)
    : 0;
  const wordMax = portrait ? rect.w : rect.w - markW - (mark ? gap * 1.6 : 0);
  let word: ReturnType<typeof layoutText> | undefined;
  if (props.text) {
    word = layoutText({
      text: props.text,
      font: rt.font,
      sizePx: rt.sizePx * 1.4,
      trackingEm: rt.trackingEm,
      leading: 1,
      upper: style.type.display.case === "upper",
      maxWidth: wordMax,
      maxHeight: portrait ? rect.h * 0.22 : markSize ? markSize * 0.9 : rect.h * 0.7,
      balance: false,
      fit: "fill",
      align: "left",
    });
  }
  const tagRt = roleType(style, "subhead", canvas, { scale: 0.7 });
  const tag = props.tagline
    ? layoutText({
        text: props.tagline,
        font: tagRt.font,
        sizePx: tagRt.sizePx,
        trackingEm: tagRt.trackingEm,
        leading: tagRt.leading,
        upper: false,
        maxWidth: rect.w,
        balance: true,
        fit: "shrink",
        align: portrait ? "center" : "left",
      })
    : undefined;

  // Lockup geometry, centred in the box.
  const wordW = word?.width ?? 0;
  const wordH = word ? word.lastBaseline - word.capTop : 0;
  const totalW = portrait ? Math.max(markW, wordW) : markW + (mark && word ? gap * 1.6 : 0) + wordW;
  const totalH = portrait ? markSize + (mark && word ? gap : 0) + wordH : Math.max(markSize, wordH);
  const tagH = tag ? tag.height + gap * 1.2 : 0;
  const box = anchorIn(
    rect,
    totalW,
    totalH + tagH,
    layout.align === "start" ? "center" : layout.align,
    layout.valign === "start" ? "center" : layout.valign,
  );
  const markAt: Rect = portrait
    ? { x: box.x + (totalW - markW) / 2, y: box.y, w: markW, h: markSize }
    : { x: box.x, y: box.y + (totalH - markSize) / 2, w: markW, h: markSize };
  const wordAt = {
    x: portrait ? box.x + (totalW - wordW) / 2 : box.x + markW + (mark ? gap * 1.6 : 0),
    y: portrait ? box.y + markSize + (mark ? gap : 0) : box.y + (totalH - wordH) / 2,
  };

  const rel = (x: number, y: number) => ({ x: x - rect.x, y: y - rect.y });
  let html = "";
  let items = 0;
  let _paths = 0;

  // The mark: a stroked copy (draws on), a filled copy (fades in), and pieces (fly in).
  if (mark) {
    const m = rel(markAt.x, markAt.y);
    const [vx, vy, vw, vh] = mark.viewBox;
    const svgOpen = (extra = "", clip = "") =>
      `<svg ${extra} xmlns="http://www.w3.org/2000/svg" width="${round(markW)}" height="${round(markSize)}" viewBox="${vx} ${vy} ${vw} ${vh}" style="position:absolute;left:${px(m.x)};top:${px(m.y)};overflow:visible;${clip}">`;
    const keep = props.colors === "file";
    /** The mark's parts in one color, or in the colors the file gave them. */
    const paint = (color: string, only?: number) =>
      mark.styled
        .map((part, i) => {
          if (only !== undefined && i !== only) return "";
          const own = keep ? part.fill : undefined;
          const lineOnly = part.fill === "none" && part.stroke;
          const fillAttr = lineOnly ? "none" : (own ?? color);
          const strokeAttr = part.stroke
            ? ` stroke="${keep ? part.stroke : color}" stroke-width="${round(part.strokeWidth ?? 1)}" stroke-linecap="round" stroke-linejoin="round"`
            : "";
          const t = part.transform ? ` transform="${part.transform}"` : "";
          const o = part.opacity !== undefined ? ` opacity="${part.opacity}"` : "";
          return `<path d="${escapeHtml(part.d)}"${t}${o} fill="${fillAttr}"${strokeAttr}/>`;
        })
        .join("");
    const sw = (Math.max(vw, vh) / 100) * 2.6;
    const strokeEls = mark.styled
      .map(
        (part) =>
          `<path d="${escapeHtml(part.d)}"${part.transform ? ` transform="${part.transform}"` : ""} pathLength="1" data-p fill="none" stroke="${props.colors === "file" && part.stroke ? part.stroke : stroke}" stroke-width="${round(part.strokeWidth ?? sw)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
      .join("");
    _paths = mark.parts.length;
    if (mark.raster) {
      const url = escapeHtml(ctx.asset(mark.raster.src));
      const place = `position:absolute;left:${px(m.x)};top:${px(m.y)};width:${px(markW)};height:${px(markSize)};`;
      html += `<div data-i style="${place}background:url('${url}') center/contain no-repeat"></div>`;
      items += 1;
      if (props.style === "sweep") html += sweep(place, `url('${url}')`, markW);
    } else if (props.style === "sweep") {
      const flat = mark.styled
        .map(
          (part) =>
            `<path d="${escapeHtml(part.d)}"${part.transform ? ` transform="${part.transform}"` : ""} fill="${part.fill === "none" ? "none" : "#000"}"${part.stroke ? ` stroke="#000" stroke-width="${round(part.strokeWidth ?? 1)}"` : ""}/>`,
        )
        .join("");
      const silhouette =
        `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${vx} ${vy} ${vw} ${vh}'>${flat}</svg>`.replaceAll(
          '"',
          "'",
        );
      html += `${svgOpen("data-i")}${paint(fill)}</svg>`;
      items += 1;
      html += sweep(
        `position:absolute;left:${px(m.x)};top:${px(m.y)};width:${px(markW)};height:${px(markSize)};`,
        `url('data:image/svg+xml;utf8,${encodeURIComponent(silhouette).replaceAll("'", "%27")}')`,
        markW,
      );
    } else if (props.style === "morph") {
      const first = mark.styled[0];
      const look = keep && first?.fill && first.fill !== "none" ? first.fill : fill;
      html += `${svgOpen()}<path data-p d="${circleIn(mark.viewBox)}" fill="${look}"/></svg>`;
      html += `${svgOpen("data-lb")}${paint(fill)}</svg>`;
    } else if (props.style === "stroke") {
      html += `${svgOpen()}${strokeEls}</svg>`;
      html += `${svgOpen('data-i data-role="fill"')}${paint(fill)}</svg>`;
      items += 1;
    } else if (props.style === "assemble") {
      const pieces = mark.parts.length >= 3 ? mark.parts.length : 6;
      for (let i = 0; i < pieces; i += 1) {
        const angle = (i / pieces) * Math.PI * 2 + rand.range(-0.4, 0.4);
        const far = rect.w * rand.range(0.35, 0.6);
        const clipId = `${id}-cl${i}`;
        const strip = vw / pieces;
        const clip =
          mark.parts.length >= 3
            ? ""
            : `<clipPath id="${clipId}"><rect x="${round(vx + i * strip)}" y="${vy}" width="${round(strip + 0.2)}" height="${vh}"/></clipPath>`;
        html += `${svgOpen(`data-i data-fx="${round(Math.cos(angle) * far)}" data-fy="${round(Math.sin(angle) * far)}" data-fr="${round(rand.range(-180, 180))}" data-fs="${round(rand.range(0.2, 0.7))}"`)}${clip}<g ${mark.parts.length >= 3 ? "" : `clip-path="url(#${clipId})"`}>${mark.parts.length >= 3 ? paint(i % 3 === 0 ? accent : fill, i) : paint(i % 3 === 0 ? accent : fill)}</g></svg>`;
        items += 1;
      }
    } else if (props.style === "particles" && mark.flat) {
      const flat = flattenPath(mark.flat, markSize, markSize);
      const count = 140;
      for (let i = 0; i < count; i += 1) {
        const p = pointAt(flat, (i / count) * flat.length);
        html += particle(
          rel(markAt.x + p.x, markAt.y + p.y),
          markSize * 0.03,
          i % 7 === 0 ? accent : fill,
          rect,
          rand,
        );
        items += 1;
      }
      // The solid mark the particles settle into, faded in by the template.
      html += `${svgOpen("data-lb")}${paint(fill)}</svg>`;
    } else if (props.style === "turn") {
      const layers = 9;
      for (let i = layers; i >= 0; i -= 1) {
        const depth = (i / layers) * markSize * 0.16;
        const shade =
          i === 0
            ? fill
            : `color-mix(in srgb, ${fill} ${round(46 + (1 - i / layers) * 34)}%, #000)`;
        html += `${svgOpen("", `transform:translateZ(${round(-depth)}px)`)}${paint(shade)}</svg>`;
      }
    } else {
      html += `${svgOpen("data-i")}${paint(fill)}</svg>`;
      items += 1;
    }
  }

  // The wordmark.
  if (word && props.text) {
    const w = rel(wordAt.x, wordAt.y - word.capTop);
    if (props.style === "particles") {
      const outline = MeasuredFont.of(rt.font).outline(
        word.lines.map((l) => l.words.map((x) => x.text).join(" ")).join(" "),
        word.sizePx,
        rt.trackingEm,
      );
      const spacing = Math.max(5, word.sizePx * 0.05);
      let carry = 0;
      for (const line of outline) {
        for (let k = 1; k < line.length; k += 1) {
          const a = line[k - 1] as { x: number; y: number };
          const b = line[k] as { x: number; y: number };
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          let t = spacing - carry;
          while (t <= d) {
            const f = t / d;
            html += particle(
              rel(
                wordAt.x + a.x + (b.x - a.x) * f,
                wordAt.y - word.capTop + word.lastBaseline + a.y + (b.y - a.y) * f,
              ),
              word.sizePx * 0.016,
              fill,
              rect,
              rand,
            );
            items += 1;
            t += spacing;
          }
          carry = (carry + d) % spacing;
        }
      }
      const solid = renderLines(word, {
        baseColor: fill,
        emphasisColor: accent,
        wantWords: false,
        wantChars: false,
        tabularNumbers: false,
      });
      html += `<div class="tb" data-lb style="left:${px(w.x)};top:${px(w.y)};width:${px(word.width)};height:${px(word.height)};color:${fill};${fontCss(rt.font, word.sizePx, rt.trackingEm, word.lineHeight)}">${solid}</div>`;
    } else {
      const wantChars = props.style === "glitch" || props.style === "assemble";
      const inner = renderLines(word, {
        baseColor: fill,
        emphasisColor: accent,
        wantWords: wantChars,
        wantChars,
        tabularNumbers: false,
      });
      const glitchAttr = props.style === "glitch" ? " data-i" : "";
      html += `<div class="tb"${glitchAttr} style="left:${px(w.x)};top:${px(w.y)};width:${px(word.width)};height:${px(word.height)};color:${fill};${fontCss(rt.font, word.sizePx, rt.trackingEm, word.lineHeight)}">${inner}</div>`;
      if (props.style === "glitch") items += 1;
    }
  }
  if (tag) {
    const tw = portrait ? rect.w : Math.max(wordW, tag.width);
    const t = rel(portrait ? rect.x : wordAt.x, box.y + totalH + gap * 1.2);
    const inner = renderLines(tag, {
      baseColor: style.colors.muted,
      emphasisColor: accent,
      wantWords: false,
      wantChars: false,
      tabularNumbers: false,
    });
    html += `<div class="tb" data-tag style="left:${px(t.x)};top:${px(t.y)};width:${px(tw)};height:${px(tag.height)};color:${style.colors.muted};${fontCss(tagRt.font, tag.sizePx, tagRt.trackingEm, tag.lineHeight)}">${inner}</div>`;
  }

  ctx.usedFonts?.push(rt.font, tagRt.font);
  const root3d = props.style === "turn" ? "transform-style:preserve-3d;" : "";
  const out = `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)};${root3d}">${html}</div>`;
  return {
    html: out,
    box: rect,
    ink: { x: box.x, y: box.y, w: totalW, h: totalH + tagH },
    size: { width: rect.w, height: rect.h },
    units: {
      items: `#${id} [data-i]`,
      paths: `#${id} [data-p]`,
      lines: `#${id} .tb:not([data-tag]) [data-l]`,
      chars: `#${id} [data-c]`,
      words: `#${id} [data-w]`,
      notes: `#${id} [data-tag]`,
      labels: `#${id} [data-lb]`,
    },
    counts: {
      items,
      notes: tag ? 1 : 0,
      lines: word?.lines.length ?? 0,
      chars:
        word?.lines.reduce((n, l) => n + l.words.reduce((m, x) => m + x.chars.length, 0), 0) ?? 0,
      words: word?.lines.reduce((n, l) => n + l.words.length, 0) ?? 0,
    },
    fonts: [rt.font, tagRt.font],
    readWords: (props.text?.split(/\s+/).length ?? 0) + (props.tagline?.split(/\s+/).length ?? 0),
    diagnostics,
  };
}

/**
 * A band of light that travels across a mark and is clipped to its silhouette: the container is
 * masked by the mark (an image with alpha, or a vector silhouette), the band moves through it.
 */
function sweep(place: string, mask: string, markW: number): string {
  const band = markW * 0.24;
  const rest = markW * 1.2;
  const start = -(rest + band * 1.4);
  return `<div style="${place}overflow:hidden;-webkit-mask:${mask} center/contain no-repeat;mask:${mask} center/contain no-repeat"><div data-lb data-fx="${round(start)}" data-fy="0" data-fr="0" data-fs="1" style="position:absolute;left:${px(rest)};top:-20%;width:${px(band)};height:140%;background:linear-gradient(100deg,rgba(255,255,255,0),rgba(255,255,255,0.92) 50%,rgba(255,255,255,0));transform:skewX(-16deg)"></div></div>`;
}

function particle(
  at: { x: number; y: number },
  size: number,
  color: string,
  rect: Rect,
  rand: ReturnType<typeof createRandom>,
): string {
  const fx = rand.range(-rect.w * 0.55, rect.w * 0.55);
  const fy = rand.range(-rect.h * 0.55, rect.h * 0.55);
  const s = Math.max(2.5, size);
  return `<div data-i data-fx="${round(fx)}" data-fy="${round(fy)}" data-fr="0" data-fs="${round(rand.range(0.3, 1.6))}" style="position:absolute;left:${px(at.x - s / 2)};top:${px(at.y - s / 2)};width:${px(s)};height:${px(s)};border-radius:50%;background:${color}"></div>`;
}

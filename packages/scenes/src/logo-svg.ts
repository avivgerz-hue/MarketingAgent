import { parsePath } from "@marketingagent/motion";

/** One drawable piece of a logo, with the look it had in the file. */
export interface LogoPart {
  /** Path data (any SVG path commands). Shapes are converted to paths. */
  d: string;
  /** A color, or "none". Undefined means the file did not say, so the brand ink is used. */
  fill?: string | undefined;
  stroke?: string | undefined;
  strokeWidth?: number | undefined;
  opacity?: number | undefined;
  /** Accumulated transform of the groups the piece sat in. */
  transform?: string | undefined;
  /** Bounding box in the viewBox's units (after the transform), for analysis. */
  bbox: { x: number; y: number; w: number; h: number };
}

export interface ParsedLogo {
  viewBox: [number, number, number, number];
  parts: LogoPart[];
  /** True when the file has <text>, which cannot be drawn without its font. */
  hasText: boolean;
  /** True when fills reference gradients or patterns (they are drawn with the first stop color). */
  hasGradient: boolean;
  warnings: string[];
}

const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g))
    out[(m[1] as string).toLowerCase()] = (m[3] ?? m[4] ?? "").trim();
  const style = out.style;
  if (style)
    for (const decl of style.split(";")) {
      const [k, v] = decl.split(":");
      if (k && v) out[k.trim().toLowerCase()] = v.trim();
    }
  return out;
}

const n = (v: string | undefined, d = 0) => {
  const x = Number.parseFloat(v ?? "");
  return Number.isFinite(x) ? x : d;
};

function shapeToPath(name: string, a: Record<string, string>): string | undefined {
  switch (name) {
    case "path":
      return a.d;
    case "rect": {
      const [x, y, w, h] = [n(a.x), n(a.y), n(a.width), n(a.height)];
      if (w <= 0 || h <= 0) return undefined;
      const rx = Math.min(n(a.rx, n(a.ry)), w / 2);
      const ry = Math.min(n(a.ry, rx), h / 2);
      if (rx <= 0 || ry <= 0) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
    }
    case "circle": {
      const [cx, cy, r] = [n(a.cx), n(a.cy), n(a.r)];
      return r > 0
        ? `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
        : undefined;
    }
    case "ellipse": {
      const [cx, cy, rx, ry] = [n(a.cx), n(a.cy), n(a.rx), n(a.ry)];
      return rx > 0 && ry > 0
        ? `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`
        : undefined;
    }
    case "line":
      return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`;
    case "polygon":
    case "polyline": {
      const v = (a.points ?? "").match(NUM)?.map(Number) ?? [];
      if (v.length < 4) return undefined;
      let d = `M${v[0]} ${v[1]}`;
      for (let i = 2; i + 1 < v.length; i += 2) d += `L${v[i]} ${v[i + 1]}`;
      return name === "polygon" ? `${d}Z` : d;
    }
    default:
      return undefined;
  }
}

type Mat = [number, number, number, number, number, number];
const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
const mul = (a: Mat, b: Mat): Mat => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/** Reads translate, scale, rotate, skew and matrix transforms into one matrix. */
export function parseTransform(text: string | undefined): Mat {
  let m: Mat = IDENTITY;
  for (const t of (text ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = (t[2] ?? "").match(NUM)?.map(Number) ?? [];
    const name = t[1];
    let step: Mat = IDENTITY;
    if (name === "translate") step = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (name === "scale") step = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (name === "rotate") {
      const a = ((v[0] ?? 0) * Math.PI) / 180;
      const r: Mat = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
      step =
        v.length >= 3
          ? mul(mul([1, 0, 0, 1, v[1] as number, v[2] as number], r), [
              1,
              0,
              0,
              1,
              -(v[1] as number),
              -(v[2] as number),
            ])
          : r;
    } else if (name === "skewx") step = [1, 0, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (name === "skewy") step = [1, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    else if (name === "matrix" && v.length === 6) step = v as Mat;
    m = mul(m, step);
  }
  return m;
}

const matrixToCss = (m: Mat): string | undefined =>
  m.every((x, i) => Math.abs(x - (IDENTITY[i] as number)) < 1e-9)
    ? undefined
    : `matrix(${m.map((x) => Math.round(x * 10000) / 10000).join(" ")})`;

function bboxOf(d: string, m: Mat): LogoPart["bbox"] {
  let xs: number[] = [];
  let ys: number[] = [];
  try {
    for (const sub of parsePath(d))
      for (const p of sub.points) {
        xs.push(m[0] * p.x + m[2] * p.y + m[4]);
        ys.push(m[1] * p.x + m[3] * p.y + m[5]);
      }
  } catch {
    xs = [0];
    ys = [0];
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const colorOf = (v: string | undefined, gradients: Map<string, string>): string | undefined => {
  if (!v || v === "inherit") return undefined;
  const ref = /url\(\s*['"]?#([^)'"]+)/.exec(v)?.[1];
  if (ref) return gradients.get(ref) ?? undefined;
  return v.toLowerCase() === "currentcolor" ? undefined : v;
};

/**
 * Reads an SVG logo into drawable parts. It is a tolerant scanner, not a validator: shapes become
 * paths, group transforms and inherited fills and strokes are applied, gradients fall back to
 * their first stop. Scripts, images and filters are ignored (and never executed).
 */
export function parseSvgLogo(svg: string): ParsedLogo {
  const warnings: string[] = [];
  const open = /<svg\b([^>]*)>/i.exec(svg);
  const root = open ? attrs(open[0]) : {};
  const vb = root.viewbox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  let viewBox: [number, number, number, number] =
    vb && vb.length === 4 && vb.every(Number.isFinite)
      ? (vb as [number, number, number, number])
      : [0, 0, n(root.width, 100), n(root.height, 100)];
  const gradients = new Map<string, string>();
  for (const g of svg.matchAll(/<(linearGradient|radialGradient)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const id = attrs(g[2] ?? "").id;
    const stop = /<stop\b([^>]*)>/i.exec(g[3] ?? "");
    const color = stop ? (attrs(stop[0])["stop-color"] ?? attrs(stop[0]).color) : undefined;
    if (id && color) gradients.set(id, color);
  }
  const hasGradient = gradients.size > 0 || /<pattern\b/i.test(svg);
  const hasText = /<text\b/i.test(svg);
  if (hasText)
    warnings.push(
      "The file has <text>. Text needs its font, so it is skipped: convert it to outlines.",
    );
  if (/<image\b/i.test(svg)) warnings.push("The file embeds a bitmap <image>, which is skipped.");

  const parts: LogoPart[] = [];
  type Frame = {
    name: string;
    m: Mat;
    fill?: string | undefined;
    stroke?: string | undefined;
    sw?: number | undefined;
    opacity: number;
    skip: boolean;
  };
  const stack: Frame[] = [{ name: "root", m: IDENTITY, opacity: 1, skip: false }];
  const body = svg.replace(/<!--[\s\S]*?-->/g, "").replace(/<script[\s\S]*?<\/script>/gi, "");
  for (const tag of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b([^>]*?)(\/?)>/g)) {
    const closing = tag[1] === "/";
    const name = (tag[2] as string).toLowerCase();
    const selfClosing = tag[4] === "/";
    const top = stack[stack.length - 1] as Frame;
    if (closing) {
      if (stack.length > 1 && top.name === name) stack.pop();
      continue;
    }
    const a = attrs(tag[0]);
    const hidden = [
      "defs",
      "clippath",
      "mask",
      "symbol",
      "style",
      "title",
      "desc",
      "lineargradient",
      "radialgradient",
      "pattern",
      "filter",
      "text",
      "metadata",
    ].includes(name);
    const frame: Frame = {
      name,
      m: mul(top.m, parseTransform(a.transform)),
      fill: colorOf(a.fill, gradients) ?? (a.fill === "none" ? "none" : top.fill),
      stroke: colorOf(a.stroke, gradients) ?? (a.stroke === "none" ? "none" : top.stroke),
      sw: a["stroke-width"] ? n(a["stroke-width"]) : top.sw,
      opacity: top.opacity * (a.opacity ? n(a.opacity, 1) : 1),
      skip: top.skip || hidden || a.display === "none",
    };
    if (name === "svg" && stack.length === 1 && /^svg$/.test(name)) {
      if (!selfClosing) stack.push({ ...frame, m: IDENTITY, skip: false });
      continue;
    }
    const d = frame.skip ? undefined : shapeToPath(name, a);
    if (d) {
      const fill = frame.fill ?? (frame.stroke && frame.stroke !== "none" ? "none" : undefined);
      parts.push({
        d,
        fill,
        stroke: frame.stroke && frame.stroke !== "none" ? frame.stroke : undefined,
        strokeWidth: frame.stroke && frame.stroke !== "none" ? (frame.sw ?? 1) : undefined,
        opacity: frame.opacity < 1 ? frame.opacity : undefined,
        transform: matrixToCss(frame.m),
        bbox: bboxOf(d, frame.m),
      });
    }
    if (!selfClosing) stack.push(frame);
  }
  if (!open?.[0].match(/viewBox/i) && parts.length > 0) {
    // No viewBox: use the content so nothing is cut off.
    const x = Math.min(...parts.map((p) => p.bbox.x));
    const y = Math.min(...parts.map((p) => p.bbox.y));
    const r = Math.max(...parts.map((p) => p.bbox.x + p.bbox.w));
    const b = Math.max(...parts.map((p) => p.bbox.y + p.bbox.h));
    if (!root.width && !root.height) viewBox = [x, y, r - x, b - y];
  }
  return { viewBox, parts, hasText, hasGradient, warnings };
}

/** All of a logo's parts as one path of straight segments, transforms applied. Used by the morph. */
export function bakeParts(parts: LogoPart[]): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  let out = "";
  for (const part of parts) {
    if (part.fill === "none") continue;
    const m = parseTransform(part.transform);
    for (const sub of parsePath(part.d)) {
      if (sub.points.length < 2) continue;
      out += sub.points
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"}${r(m[0] * p.x + m[2] * p.y + m[4])} ${r(m[1] * p.x + m[3] * p.y + m[5])}`,
        )
        .join("");
      out += "Z";
    }
  }
  return out;
}

/** A circle that sits in the middle of a viewBox: where a morph starts. */
export function circleIn(viewBox: [number, number, number, number], share = 0.36): string {
  const [x, y, w, h] = viewBox;
  const r = Math.min(w, h) * share;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return `M${r4(cx - r)} ${r4(cy)}A${r4(r)} ${r4(r)} 0 1 0 ${r4(cx + r)} ${r4(cy)}A${r4(r)} ${r4(r)} 0 1 0 ${r4(cx - r)} ${r4(cy)}Z`;
}
const r4 = (v: number) => Math.round(v * 100) / 100;

// ---- choosing a reveal ---------------------------------------------------------------------------

export type RevealStyle = "stroke" | "assemble" | "mask" | "morph" | "sweep";

export interface LogoAnalysis {
  kind: "vector" | "raster" | "wordmark";
  /** Drawable pieces (vector only). */
  parts: number;
  /** Every piece is an outline with no fill: line art. */
  lineArt: boolean;
  /** Pieces that do not overlap each other, so they can fly in separately. */
  separate: number;
  /** Path commands in the whole file: how intricate it is. */
  complexity: number;
  /** Distinct fill colors. */
  colors: number;
  /** The file gives its pieces colors of its own (fills or strokes). */
  hasColor: boolean;
  gradient: boolean;
  /** Width over height of the mark. */
  aspect: number;
}

const overlap = (a: LogoPart["bbox"], b: LogoPart["bbox"]) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.max(1e-9, Math.min(a.w * a.h, b.w * b.h));
};

export function analyzeLogo(
  input: ParsedLogo | { raster: { width: number; height: number } } | { wordmark: true },
): LogoAnalysis {
  if ("wordmark" in input)
    return {
      kind: "wordmark",
      parts: 0,
      lineArt: false,
      separate: 0,
      complexity: 0,
      colors: 0,
      hasColor: false,
      gradient: false,
      aspect: 3,
    };
  if ("raster" in input)
    return {
      kind: "raster",
      parts: 1,
      lineArt: false,
      separate: 0,
      complexity: 0,
      colors: 0,
      hasColor: true,
      gradient: false,
      aspect: input.raster.width / Math.max(1, input.raster.height),
    };
  const parts = input.parts;
  const separate = parts.filter((p, i) =>
    parts.every((q, j) => i === j || overlap(p.bbox, q.bbox) < 0.25),
  ).length;
  const fills = new Set(parts.map((p) => p.fill).filter((f) => f && f !== "none"));
  return {
    kind: "vector",
    parts: parts.length,
    lineArt:
      parts.length > 0 &&
      // Mostly outlines: two thirds of the pieces have no fill, or only a stroke.
      parts.filter((p) => p.fill === "none" || (p.fill === undefined && p.stroke !== undefined))
        .length /
        parts.length >=
        0.66,
    separate,
    complexity: parts.reduce((n, p) => n + (p.d.match(/[a-zA-Z]/g)?.length ?? 0), 0),
    colors: fills.size,
    hasColor: parts.some((p) => (p.fill && p.fill !== "none") || p.stroke),
    gradient: input.hasGradient,
    aspect: input.viewBox[2] / Math.max(1e-6, input.viewBox[3]),
  };
}

/**
 * Which reveal suits this logo, and why. Line art is drawn on; a logo made of several separate
 * pieces assembles; one simple solid shape morphs out of a circle; an intricate or polished mark
 * (gradients, many colors) takes a light sweep; a bitmap can only be masked or lit; a wordmark
 * wipes in. `energy` (0 to 1, from the brand's tone) tips close calls toward the livelier reveal.
 */
export function chooseReveal(
  a: LogoAnalysis,
  energy = 0.5,
): { style: RevealStyle; reason: string } {
  if (a.kind === "wordmark")
    return energy > 0.65
      ? {
          style: "assemble",
          reason: "a wordmark only, and the brand is lively, so its letters pop in",
        }
      : { style: "mask", reason: "a wordmark only, so it wipes in line by line" };
  if (a.kind === "raster")
    return a.aspect > 2.4 || energy < 0.5
      ? { style: "mask", reason: "a bitmap logo cannot be drawn or taken apart, so it wipes in" }
      : {
          style: "sweep",
          reason:
            "a bitmap logo cannot be drawn or taken apart, so a light sweeps across its shape",
        };
  if (a.lineArt)
    return { style: "stroke", reason: "line art: every piece is an outline, so it draws on" };
  if (a.separate >= 3 && a.parts <= 14)
    return {
      style: "assemble",
      reason: `${a.separate} separate pieces that do not overlap, so they fly together`,
    };
  if (a.gradient || a.complexity > 40)
    return {
      style: "sweep",
      reason: a.gradient
        ? "a gradient mark, so a light sweep shows the gradient off"
        : "an intricate mark, so a light sweep shows it off without taking it apart",
    };
  if (a.parts <= 3 && a.complexity <= 40)
    return {
      style: "morph",
      reason: "one or two simple solid shapes, so a circle morphs into the mark",
    };
  return {
    style: "mask",
    reason: "a solid mark that is neither line art nor separable, so it wipes in",
  };
}

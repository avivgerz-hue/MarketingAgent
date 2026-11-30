import { createRandom, parsePath, smoothPath } from "@marketingagent/motion";
import type { Layer } from "@marketingagent/schema";
import { KIT, kitThemes, type Prim, type Role } from "../illustrations/kit.js";
import { personPrims } from "../illustrations/people.js";
import { anchorIn } from "../layout.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";
import { mix } from "./kit.js";

type IllustrationLayer = Extract<Layer, { component: "illustration" }>;
type Look = "flat" | "hard" | "cutout" | "sketch" | "outline";

const N = (n: number) => Number(n.toFixed(2));

/** Flattens a primitive to points, for the hand drawn look. */
function outlineOf(prim: Prim): { points: [number, number][]; closed: boolean } | undefined {
  switch (prim[0]) {
    case "r": {
      const [, x, y, w, h] = prim;
      return {
        points: [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
        closed: true,
      };
    }
    case "c":
    case "e": {
      const [cx, cy, rx, ry] =
        prim[0] === "c"
          ? [prim[1], prim[2], prim[3], prim[3]]
          : [prim[1], prim[2], prim[3], prim[4]];
      return {
        points: Array.from({ length: 28 }, (_, i) => {
          const a = (i / 28) * Math.PI * 2;
          return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number];
        }),
        closed: true,
      };
    }
    case "l":
      return {
        points: [
          [prim[1], prim[2]],
          [prim[3], prim[4]],
        ],
        closed: false,
      };
    case "p":
    case "s": {
      const subpaths = parsePath(prim[1]);
      const first = subpaths[0];
      return first
        ? { points: first.points.map((q) => [q.x, q.y] as [number, number]), closed: first.closed }
        : undefined;
    }
  }
}

/** The look of a pack's illustrations: from the pack's shape language. */
export function lookOf(style: BuildContext["style"]): Look {
  return (style.shape as { illustration?: Look }).illustration ?? "flat";
}

type Palette = (role: Role) => string;

function paletteOf(ctx: BuildContext, props: IllustrationLayer["props"]): Palette {
  const { style } = ctx;
  const c = style.colors;
  const main = props.tone ? resolveColor(props.tone, style, "accent") : c.accent;
  const table: Record<string, string> = {
    a: main,
    b: c.accent2,
    i: c.ink,
    s: c.surface,
    m: c.muted,
    g: c.ground,
    l: c.line,
    S: props.shirt ? resolveColor(props.shirt, style, "accent") : main,
    P: props.pants ? resolveColor(props.pants, style, "ink") : mix(c.ink, c.ground, 0.25),
    K: props.skin ? resolveColor(props.skin, style, "surface") : mix("#e0ac82", c.surface, 0.25),
    H: props.hair ? resolveColor(props.hair, style, "ink") : mix(c.ink, "#4a3020", 0.55),
  };
  return (role) => (role.startsWith("#") ? role : (table[role] as string));
}

/**
 * Draws primitives in a pack's illustration look. `flat` fills with the pack's colors; `hard` adds
 * an ink outline and an offset shadow; `cutout` makes paper pieces with a soft shadow; `sketch`
 * redraws every shape as a wobbly double line (seeded, so it is the same every time); `outline`
 * keeps lines only.
 */
export function renderPrims(
  prims: readonly Prim[],
  color: Palette,
  look: Look,
  seed: string,
  ink: string,
  ground: string,
): { svg: string; strokes: number } {
  const rand = createRandom(`${seed}:sketch`);
  let strokes = 0;
  const fillOf = (role: Role): string => color(role);

  const geometry = (
    prim: Prim,
    fill: string,
    stroke: string,
    strokeWidth: number,
    mark: boolean,
  ): string => {
    const attr = `fill="${fill}" stroke="${stroke}" stroke-width="${N(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${mark ? ' pathLength="1" data-p' : ""}`;
    switch (prim[0]) {
      case "r":
        return `<rect x="${N(prim[1])}" y="${N(prim[2])}" width="${N(prim[3])}" height="${N(prim[4])}" rx="${N(Math.min(prim[5], prim[3] / 2, prim[4] / 2))}" ${attr}/>`;
      case "c":
        return `<circle cx="${N(prim[1])}" cy="${N(prim[2])}" r="${N(prim[3])}" ${attr}/>`;
      case "e":
        return `<ellipse cx="${N(prim[1])}" cy="${N(prim[2])}" rx="${N(prim[3])}" ry="${N(prim[4])}" ${attr}/>`;
      case "p":
        return `<path d="${prim[1]}" ${attr}/>`;
      case "l":
        return `<path d="M${N(prim[1])} ${N(prim[2])} L${N(prim[3])} ${N(prim[4])}" fill="none" stroke="${stroke === "none" ? fill : stroke}" stroke-width="${N(prim[5] + (stroke === "none" ? 0 : strokeWidth * 2))}" stroke-linecap="round"${mark ? ' pathLength="1" data-p' : ""}/>`;
      case "s":
        return `<path d="${prim[1]}" fill="none" stroke="${stroke === "none" ? fill : stroke}" stroke-width="${N(prim[2] + (stroke === "none" ? 0 : strokeWidth * 2))}" stroke-linecap="round" stroke-linejoin="round"${mark ? ' pathLength="1" data-p' : ""}/>`;
    }
  };

  const solid = (prim: Prim): { fill: string; isLine: boolean } => {
    const role =
      prim[0] === "l"
        ? prim[6]
        : prim[0] === "s"
          ? prim[3]
          : prim[0] === "r"
            ? prim[6]
            : prim[0] === "c"
              ? prim[4]
              : prim[0] === "e"
                ? prim[5]
                : prim[2];
    return { fill: fillOf(role), isLine: prim[0] === "l" || prim[0] === "s" };
  };

  if (look === "sketch") {
    const out: string[] = [];
    for (const prim of prims) {
      const outline = outlineOf(prim);
      if (!outline) continue;
      const { fill, isLine } = solid(prim);
      const wobble = (points: [number, number][], amount: number) =>
        points.map(([x, y]) => ({
          x: x + rand.range(-amount, amount),
          y: y + rand.range(-amount, amount),
        }));
      if (!isLine) {
        // A pale wash so the object still reads as a solid, then two passes of line.
        out.push(
          `<path d="${smoothPath(wobble(outline.points, 0.5), outline.closed)}" fill="${mix(fill, ground, 0.72)}" stroke="none"/>`,
        );
      }
      const width = isLine
        ? Math.max(
            1.6,
            (prim[0] === "l" ? prim[5] : (prim as readonly ["s", string, number, Role])[2]) * 0.34,
          )
        : 2;
      for (let pass = 0; pass < 2; pass += 1) {
        strokes += 1;
        out.push(
          `<path d="${smoothPath(wobble(outline.points, pass === 0 ? 0.8 : 1.3), outline.closed)}" fill="none" stroke="${isLine ? fill : ink}" stroke-width="${N(width)}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" data-p/>`,
        );
      }
    }
    return { svg: out.join(""), strokes };
  }

  if (look === "outline") {
    const out = prims.map((prim) => {
      const { fill, isLine } = solid(prim);
      const accent = fill !== ink && fill !== ground;
      strokes += 1;
      return isLine
        ? geometry(prim, "none", accent ? fill : ink, 0, true)
        : geometry(prim, ground, accent ? fill : ink, 2.4, true);
    });
    return { svg: out.join(""), strokes };
  }

  const body = prims.map((prim) => {
    const { fill } = solid(prim);
    if (look === "hard") return geometry(prim, fill, ink, 2.6, false);
    if (look === "cutout") return geometry(prim, fill, ground, 1.6, false);
    return geometry(prim, fill, "none", 0, false);
  });
  if (look === "cutout") {
    // The same pieces in a dark soft tone, a little lower and to the side, as the paper's shadow.
    const shadow = prims.map((prim) => geometry(prim, ink, ink, 1.6, false));
    return {
      svg: `<g transform="translate(2.2 3.2)" opacity="0.22">${shadow.join("")}</g>${body.join("")}`,
      strokes,
    };
  }
  return { svg: body.join(""), strokes };
}

/** Isometric blocks as prims: top, left and right faces, painter's order. */
function isoPrims(
  blocks: NonNullable<IllustrationLayer["props"]["blocks"]>,
  color: (c: string | undefined) => string,
): Prim[] {
  const cos = Math.cos(Math.PI / 6);
  const sin = Math.sin(Math.PI / 6);
  const project = (x: number, y: number, z: number): [number, number] => [
    (x - y) * cos,
    (x + y) * sin - z,
  ];
  const faces: { order: number; prims: Prim[]; points: [number, number][] }[] = [];
  for (const block of blocks) {
    const w = block.w ?? 1;
    const d = block.d ?? 1;
    const h = block.h ?? 1;
    const z = block.z ?? 0;
    const base = color(block.color);
    const top = mix(base, "#ffffff", 0.28) as `#${string}`;
    const left = mix(base, "#000000", 0.12) as `#${string}`;
    const right = mix(base, "#000000", 0.32) as `#${string}`;
    const pts = {
      a: project(block.x, block.y, z),
      b: project(block.x + w, block.y, z),
      c: project(block.x + w, block.y + d, z),
      d: project(block.x, block.y + d, z),
      a2: project(block.x, block.y, z + h),
      b2: project(block.x + w, block.y, z + h),
      c2: project(block.x + w, block.y + d, z + h),
      d2: project(block.x, block.y + d, z + h),
    };
    const path = (...p: [number, number][]) =>
      `M${p.map(([x, y]) => `${N(x)} ${N(y)}`).join(" L")} Z`;
    faces.push({
      order: block.x + block.y + z * 1.5 + w + d,
      points: Object.values(pts),
      prims: [
        ["p", path(pts.d, pts.c, pts.c2, pts.d2), left],
        ["p", path(pts.c, pts.b, pts.b2, pts.c2), right],
        ["p", path(pts.a2, pts.b2, pts.c2, pts.d2), top],
      ],
    });
  }
  faces.sort((p, q) => p.order - q.order);
  const all = faces.flatMap((f) => f.points);
  const minX = Math.min(...all.map((q) => q[0]));
  const maxX = Math.max(...all.map((q) => q[0]));
  const minY = Math.min(...all.map((q) => q[1]));
  const maxY = Math.max(...all.map((q) => q[1]));
  const scale = 88 / Math.max(maxX - minX, maxY - minY, 1);
  const ox = 50 - ((minX + maxX) / 2) * scale;
  const oy = 50 - ((minY + maxY) / 2) * scale;
  // Re-project the faces into the 0 to 100 box.
  return faces.flatMap((f) =>
    f.prims.map((prim) => {
      if (prim[0] !== "p") return prim;
      const d = prim[1].replace(
        /(-?\d+\.?\d*) (-?\d+\.?\d*)/g,
        (_m, x, y) => `${N(Number(x) * scale + ox)} ${N(Number(y) * scale + oy)}`,
      );
      return ["p", d, prim[2]] as Prim;
    }),
  );
}

export function buildIllustration(layer: IllustrationLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const size = Math.min(rect.w, rect.h);
  const placed = anchorIn(rect, size, size, layout.align, layout.valign);
  const color = paletteOf(ctx, props);
  const look = lookOf(style);

  let prims: Prim[] = [];
  if (props.kind === "object") {
    const found = props.name ? KIT[props.name] : undefined;
    if (!found) {
      const themes = Object.entries(kitThemes())
        .map(([theme, names]) => `${theme}: ${names.join(", ")}`)
        .join("; ");
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "unknown-illustration",
          `There is no illustration object "${props.name ?? ""}".`,
          `Use a name like money/coin. Objects: ${themes}.`,
        ),
      );
    } else prims = [...found];
  } else if (props.kind === "person") {
    prims = personPrims(props.pose ?? "stand");
  } else {
    prims = isoPrims(props.blocks ?? [{ x: 0, y: 0 }], (c) =>
      resolveColor(c as never, style, "accent"),
    );
  }

  const { svg, strokes } = renderPrims(
    prims,
    color,
    look,
    `${ctx.sceneId}:${ctx.layerId}`,
    style.colors.ink,
    style.colors.ground,
  );
  const flip = props.flip ? "transform:scaleX(-1);" : "";
  const shadow =
    look === "hard"
      ? `filter:drop-shadow(${round(Math.max(3, size * 0.035))}px ${round(Math.max(3, size * 0.035))}px 0 ${style.colors.ink});`
      : "";
  const html =
    `<div id="${id}" class="sh" style="left:${px(placed.x)};top:${px(placed.y)};width:${px(size)};height:${px(size)};${flip}${shadow}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(size)}" height="${round(size)}" viewBox="0 0 100 100" overflow="visible">${svg}</svg></div>`;
  void canvas;
  return {
    html,
    box: rect,
    ink: placed,
    size: { width: size, height: size },
    units: { paths: `#${id} [data-p]` },
    counts: { paths: strokes },
    fonts: [],
    readWords: 0,
    diagnostics,
  };
}

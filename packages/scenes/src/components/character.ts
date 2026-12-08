import {
  type Action,
  type Expression,
  lipSync,
  type Performance,
  POSES,
  type Viseme,
} from "@marketingagent/motion";
import type { CharacterId, Layer } from "@marketingagent/schema";
import { anchorIn } from "../layout.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, resolveColor } from "../util.js";
import { lookOf } from "./illustration.js";
import { mix } from "./kit.js";

type CharacterLayer = Extract<Layer, { component: "character" }>;

/**
 * The six base characters. Each is data: proportions, hair, a few features and which pack colors
 * its clothes take. Skin and hair are the character's own, everything else comes from the pack, so
 * the same character reads as a different cast member in every style.
 */
export interface CharacterDef {
  id: CharacterId;
  name: string;
  skin: string;
  hair: string;
  hairStyle: "bob" | "ponytail" | "spiky" | "bald" | "bun" | "none";
  /** Pack color of the top and the trousers. */
  top: "accent" | "accent2" | "ink" | "muted";
  bottom: "surface" | "ink" | "line" | "accent2" | "muted";
  /** Width of the torso and limbs, height of the whole figure, size of the head. */
  build: { w: number; h: number; head: number };
  glasses?: boolean;
  beard?: boolean;
  robot?: boolean;
  /** Eye color for the pupils. */
  eyes: string;
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  mo: {
    id: "mo",
    name: "Mo",
    skin: "#e8b48a",
    hair: "#3b2a22",
    hairStyle: "bob",
    top: "accent",
    bottom: "surface",
    build: { w: 1.05, h: 1, head: 1.05 },
    eyes: "#2b1d16",
  },
  juno: {
    id: "juno",
    name: "Juno",
    skin: "#f0c7a2",
    hair: "#9a4a2a",
    hairStyle: "ponytail",
    top: "accent2",
    bottom: "ink",
    build: { w: 0.9, h: 1.06, head: 0.96 },
    eyes: "#1f3a33",
  },
  pip: {
    id: "pip",
    name: "Pip",
    skin: "#d79b6c",
    hair: "#e5b84a",
    hairStyle: "spiky",
    top: "accent",
    bottom: "accent2",
    build: { w: 0.92, h: 0.84, head: 1.2 },
    eyes: "#2b1d16",
  },
  otto: {
    id: "otto",
    name: "Otto",
    skin: "#c98d63",
    hair: "#46372f",
    hairStyle: "bald",
    top: "ink",
    bottom: "surface",
    build: { w: 1.28, h: 1.02, head: 1.08 },
    beard: true,
    eyes: "#2b1d16",
  },
  ada: {
    id: "ada",
    name: "Ada",
    skin: "#8d5a3c",
    hair: "#1f1713",
    hairStyle: "bun",
    top: "accent",
    bottom: "line",
    build: { w: 0.96, h: 1.02, head: 1 },
    glasses: true,
    eyes: "#1a120d",
  },
  bix: {
    id: "bix",
    name: "Bix",
    skin: "#b9c2c8",
    hair: "#8b949a",
    hairStyle: "none",
    top: "accent2",
    bottom: "muted",
    build: { w: 1, h: 0.98, head: 1.1 },
    robot: true,
    eyes: "#10151a",
  },
};

export const CHARACTER_ORDER = Object.keys(CHARACTERS) as CharacterId[];

/** Where the figure sits in its own coordinates. */
export const RIG_VIEW = { x: -90, y: -102, w: 180, h: 178 } as const;

const f = (n: number) => String(Math.round(n * 100) / 100);

interface Palette {
  skin: string;
  skinShade: string;
  hair: string;
  top: string;
  topShade: string;
  bottom: string;
  shoe: string;
  ink: string;
  dark: string;
  white: string;
  stroke: string;
  strokeWidth: number;
}

function paletteOf(def: CharacterDef, ctx: BuildContext): Palette {
  const { style } = ctx;
  const c = style.colors;
  const look = lookOf(style);
  const top = c[def.top];
  const bottom = mix(c[def.bottom], c.ground, def.bottom === "surface" ? 0 : 0.2);
  const ink = c.ink;
  const stroke =
    look === "hard" || look === "sketch" || look === "outline"
      ? ink
      : look === "cutout"
        ? c.ground
        : "none";
  return {
    skin: def.skin,
    skinShade: mix(def.skin, "#000000", 0.14),
    hair: def.hair,
    top,
    topShade: mix(top, "#000000", 0.18),
    bottom,
    shoe: mix(c.ink, c.ground, 0.35),
    ink,
    dark: "#2a1418",
    white: "#fbfaf6",
    stroke,
    strokeWidth: look === "hard" ? 2.2 : look === "cutout" ? 1.4 : 1.6,
  };
}

/** A limb: a rounded bar of a length, hanging down from the origin. */
const bar = (w: number, length: number, fill: string, p: Palette) =>
  `<rect x="${f(-w / 2)}" y="${f(-w / 2)}" width="${f(w)}" height="${f(length + w / 2)}" rx="${f(w / 2)}" fill="${fill}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"/>`;

function handShapes(p: Palette): string {
  const s = `stroke="${p.stroke}" stroke-width="${p.strokeWidth * 0.8}"`;
  const skin = p.skin;
  const hand = (shape: string, body: string) => `<g data-shape-of="${shape}">${body}</g>`;
  return [
    hand("relaxed", `<ellipse cx="0" cy="5.5" rx="4.4" ry="5.6" fill="${skin}" ${s}/>`),
    hand(
      "open",
      `<ellipse cx="0" cy="5" rx="5.2" ry="5.2" fill="${skin}" ${s}/>` +
        [-4.2, -1.4, 1.4, 4.2]
          .map(
            (x, i) =>
              `<rect x="${f(x - 1.1)}" y="${f(7 + (i === 1 || i === 2 ? 3 : 1.5))}" width="2.2" height="${i === 1 || i === 2 ? 5 : 4}" rx="1.1" fill="${skin}" ${s}/>`,
          )
          .join(""),
    ),
    hand("fist", `<rect x="-4.8" y="0.5" width="9.6" height="9" rx="3.6" fill="${skin}" ${s}/>`),
    hand(
      "point",
      `<ellipse cx="0" cy="4.6" rx="4.6" ry="4.8" fill="${skin}" ${s}/>` +
        `<rect x="-1.5" y="7" width="3" height="10" rx="1.5" fill="${skin}" ${s}/>`,
    ),
    hand(
      "thumb",
      `<rect x="-4.8" y="1" width="9.6" height="9" rx="3.6" fill="${skin}" ${s}/>` +
        `<rect x="-6.8" y="0" width="3" height="8" rx="1.5" fill="${skin}" transform="rotate(30 -5 4)" ${s}/>`,
    ),
    hand("flat", `<rect x="-4.2" y="0" width="8.4" height="13" rx="3.8" fill="${skin}" ${s}/>`),
  ].join("");
}

function hairBack(def: CharacterDef, p: Palette): string {
  const s = `fill="${p.hair}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"`;
  switch (def.hairStyle) {
    case "ponytail":
      return `<path d="M -14 -44 C -34 -42 -36 -14 -26 -2 C -22 -10 -16 -24 -14 -30 Z" ${s}/>`;
    case "bob":
      return `<path d="M -22 -34 Q -25 -2 -16 -2 L 16 -2 Q 25 -2 22 -34 Z" ${s}/>`;
    case "bun":
      return `<circle cx="0" cy="-57" r="8.5" ${s}/>`;
    default:
      return "";
  }
}

function hairFront(def: CharacterDef, p: Palette): string {
  const s = `fill="${p.hair}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"`;
  switch (def.hairStyle) {
    case "bob":
      return `<path d="M -21 -30 C -23 -62 23 -62 21 -30 C 18 -36 14 -42 8 -42 C 2 -38 -8 -37 -14 -42 C -17 -38 -19 -34 -21 -30 Z" ${s}/>`;
    case "ponytail":
      return `<path d="M -20 -30 C -23 -62 21 -63 20 -32 C 14 -38 8 -44 0 -45 C -8 -44 -16 -40 -20 -30 Z" ${s}/>`;
    case "bun":
      return `<path d="M -20 -30 C -23 -60 23 -60 20 -30 C 15 -40 6 -45 0 -45 C -8 -45 -16 -40 -20 -30 Z" ${s}/>`;
    case "spiky":
      return `<path d="M -21 -30 L -23 -44 L -15 -40 L -13 -56 L -6 -46 L 0 -60 L 6 -46 L 13 -56 L 15 -40 L 23 -44 L 21 -30 C 16 -38 8 -43 0 -43 C -8 -43 -16 -38 -21 -30 Z" ${s}/>`;
    default:
      return "";
  }
}

function headArt(def: CharacterDef, p: Palette): string {
  const stroke = `stroke="${p.stroke}" stroke-width="${p.strokeWidth}"`;
  const skin = def.robot
    ? `<rect x="-21" y="-51" width="42" height="44" rx="11" fill="${p.skin}" ${stroke}/>` +
      `<rect x="-14" y="-40" width="28" height="15" rx="6" fill="${p.dark}"/>` +
      `<line x1="0" y1="-51" x2="0" y2="-60" stroke="${p.hair}" stroke-width="2.2"/>` +
      `<circle cx="0" cy="-62" r="3.2" fill="${p.top}"/>`
    : `<ellipse cx="0" cy="-28" rx="20.5" ry="22" fill="${p.skin}" ${stroke}/>` +
      `<ellipse cx="-20.2" cy="-27" rx="3.2" ry="4.4" fill="${p.skin}" ${stroke}/>` +
      `<ellipse cx="20.2" cy="-27" rx="3.2" ry="4.4" fill="${p.skin}" ${stroke}/>`;
  const beard = def.beard
    ? `<path d="M -20 -30 Q -21 -4 0 -4 Q 21 -4 20 -30 Q 14 -17 0 -17 Q -14 -17 -20 -30 Z" fill="${p.hair}" ${stroke}/>` +
      `<path d="M -8 -20 Q 0 -24 8 -20 Q 0 -17 -8 -20 Z" fill="${p.hair}"/>`
    : "";
  const eyes = ([-1, 1] as const)
    .map((side) => {
      const x = side * 8.2;
      const tag = side < 0 ? "L" : "R";
      const cy = def.robot ? -32.5 : -29;
      const white = def.robot ? p.top : p.white;
      return (
        `<ellipse data-face="eye${tag}" data-ry="6.2" cx="${x}" cy="${cy}" rx="5.2" ry="6.2" fill="${white}" ${def.robot ? "" : `stroke="${p.stroke}" stroke-width="${p.strokeWidth * 0.6}"`}/>` +
        (def.robot
          ? ""
          : `<circle data-face="pupil${tag}" data-cx="${x}" data-cy="${cy}" cx="${x}" cy="${cy}" r="2.7" fill="${def.eyes}"/>`)
      );
    })
    .join("");
  const brows = def.robot
    ? ""
    : ([-1, 1] as const)
        .map((side) => {
          const tag = side < 0 ? "L" : "R";
          return `<g data-face="brow${tag}" data-pivot="${side * 8.4},-39.5"><rect x="-5.5" y="-1.1" width="11" height="2.3" rx="1.15" fill="${def.beard || def.hairStyle !== "bald" ? p.hair : p.skinShade}"/></g>`;
        })
        .join("");
  const glasses = def.glasses
    ? `<g fill="none" stroke="${p.ink}" stroke-width="1.5"><circle cx="-8.2" cy="-29" r="8.4"/><circle cx="8.2" cy="-29" r="8.4"/><path d="M -0.2 -29.6 L 0.2 -29.6"/></g>`
    : "";
  const nose = def.robot
    ? ""
    : `<path d="M -1.4 -24 Q 0 -21 1.8 -22.6" fill="none" stroke="${p.skinShade}" stroke-width="1.6" stroke-linecap="round"/>`;
  const mouth =
    `<g transform="translate(0 ${def.robot ? -12 : -14})">` +
    `<path data-face="mouth" data-dark="${p.dark}" d="M -6 0 Q 0 3 6 0" fill="none" stroke="${def.robot ? p.top : def.beard ? p.skin : p.dark}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path data-face="teeth" d="" fill="${p.white}" display="none"/>` +
    `</g>`;
  return `<g transform="scale(${f(def.build.head * 1.12)})">${hairBack(def, p)}${skin}${beard}${nose}${eyes}${brows}${glasses}${mouth}${hairFront(def, p)}</g>`;
}

/** The whole figure in rig units: hip at the origin, feet near y = 66. */
export function characterArt(def: CharacterDef, ctx: BuildContext): string {
  const p = paletteOf(def, ctx);
  const w = def.build.w;
  const stroke = `stroke="${p.stroke}" stroke-width="${p.strokeWidth}"`;
  const torso =
    `<path d="M ${f(-16 * w)} -35 Q 0 -41 ${f(16 * w)} -35 L ${f(13.5 * w)} 2 L ${f(-13.5 * w)} 2 Z" fill="${p.top}" ${stroke}/>` +
    `<path d="M ${f(-15 * w)} -3 L ${f(15 * w)} -3 L ${f(13.5 * w)} 2 L ${f(-13.5 * w)} 2 Z" fill="${p.topShade}"/>` +
    (def.robot
      ? `<rect x="-6" y="-26" width="12" height="9" rx="3" fill="${p.dark}"/><circle cx="-2" cy="-21.5" r="1.8" fill="${p.white}"/>`
      : "");
  const sleeve = (side: "L" | "R") => {
    const dir = side === "L" ? -1 : 1;
    const hand = `<g data-hand="${side}" transform="translate(0 24) scale(1.05)">${handShapes(p)}</g>`;
    const fore = `<g data-bone="elbow${side}" data-pivot="0,26" data-sign="${side === "L" ? 1 : -1}">${bar(9.4 * w, 24, p.skin, p)}${hand}</g>`;
    return `<g data-bone="arm${side}" data-pivot="${f(dir * 17 * w)},-32" data-sign="${side === "L" ? 1 : -1}">${bar(12.5 * w, 26, p.top, p)}${fore}</g>`;
  };
  const leg = (side: "L" | "R") => {
    const dir = side === "L" ? -1 : 1;
    const shin = `<g data-bone="knee${side}" data-pivot="0,30" data-sign="1">${bar(11.5 * w, 30, p.bottom, p)}<ellipse cx="${f(dir * 1.6)}" cy="33" rx="8.4" ry="4.2" fill="${p.shoe}" ${stroke}/></g>`;
    return `<g data-bone="thigh${side}" data-pivot="${f(dir * 8 * w)},0" data-sign="1">${bar(13 * w, 30, p.bottom, p)}${shin}</g>`;
  };
  const head = `<g data-bone="head" data-pivot="0,-38" data-sign="1"><rect x="-4.5" y="-7" width="9" height="9" fill="${p.skinShade}"/>${headArt(def, p)}</g>`;
  const pelvis = `<rect x="${f(-13.5 * w)}" y="-4" width="${f(27 * w)}" height="11" rx="4" fill="${p.bottom}" ${stroke}/>`;
  return (
    `<g data-rig-body="1"><g transform="scale(${f(def.build.h)})">` +
    leg("L") +
    leg("R") +
    pelvis +
    `<g data-bone="lean" data-pivot="0,0" data-sign="1">${torso}${sleeve("L")}${sleeve("R")}${head}</g>` +
    `</g></g>`
  );
}

/** The mouth shapes a speaker makes over a scene: film phonemes become scene-local keys. */
export function speechVisemes(
  ctx: Pick<BuildContext, "filmStart" | "fps" | "speech">,
  speaker: string | undefined,
  duration: number,
): [number, Viseme][] {
  if (!speaker || !ctx.speech?.[speaker] || !ctx.fps) return [];
  const start = ctx.filmStart ?? 0;
  const phonemes = ctx.speech[speaker]
    .map(([p, a, b]) => ({ p, start: a - start, end: b - start }))
    .filter((ph) => ph.end > 0 && ph.start < duration);
  return lipSync(phonemes, { fps: ctx.fps }).map((k) => [k.t, k.v]);
}

export function buildCharacter(layer: CharacterLayer, ctx: BuildContext): Built {
  const { layout } = ctx;
  const props = layer.props;
  const def = CHARACTERS[props.character];
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics = [];
  const aspect = RIG_VIEW.w / RIG_VIEW.h;
  const height = Math.min(rect.h, rect.w / aspect);
  const width = height * aspect;
  const placed = anchorIn(rect, width, height, layout.align, layout.valign);

  const actions: Action[] = [];
  if (props.pose && POSES[props.pose]) actions.push({ at: 0, pose: props.pose, reach: 0.001 });
  for (const action of props.actions ?? []) actions.push(action as Action);
  const duration = 120;
  const performance: Performance & { duration: number } = {
    seed: props.seed ?? 1,
    expression: (props.expression ?? "neutral") as Expression,
    actions,
    visemes: speechVisemes(ctx, props.speaks, duration),
    idle: props.idle ?? true,
    duration,
  };
  if (props.speaks && !ctx.speech?.[props.speaks]) {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "no-speech",
        `The character speaks as "${props.speaks}" but no voice line has speaker "${props.speaks}", or the voice step has not run yet.`,
        'Give the lines a "speaker" and run the voice step.',
      ),
    );
  }
  const flip = props.flip ? "transform:scaleX(-1);" : "";
  const look = lookOf(ctx.style);
  const shadow =
    look === "hard"
      ? `filter:drop-shadow(${round(Math.max(3, height * 0.02))}px ${round(Math.max(3, height * 0.02))}px 0 ${resolveColor("ink", ctx.style, "ink")});`
      : "";
  const spec = JSON.stringify(performance).replace(/"/g, "&quot;");
  const html =
    `<div id="${id}" class="sh" style="left:${px(placed.x)};top:${px(placed.y)};width:${px(width)};height:${px(height)};${flip}${shadow}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" data-rig="${spec}" width="${round(width)}" height="${round(height)}" viewBox="${RIG_VIEW.x} ${RIG_VIEW.y} ${RIG_VIEW.w} ${RIG_VIEW.h}" overflow="visible">${characterArt(def, ctx)}</svg></div>`;
  return {
    html,
    box: rect,
    ink: { x: placed.x, y: placed.y, w: width, h: height },
    size: { width, height },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics,
  };
}

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packDir } from "@marketingagent/scenes";
import type { StylePack } from "@marketingagent/schema";

/**
 * The master finishing pass as an FFmpeg filter graph: color grade (the pack's own .cube lookup
 * table), chromatic aberration, light leaks, vignette and film grain. Every part is a pure
 * function of the frame and its time, with fixed noise seeds, so the same film finishes to the
 * same pixels. Depth of field and motion blur are not here: they are made while rendering.
 */

export interface FinishGraph {
  /** Complete -filter_complex value. Input 0 is the film; the result is labelled [out]. */
  graph: string;
  /** What the graph switched on, for reports. */
  stages: string[];
}

export interface FinishInput {
  pack: StylePack;
  width: number;
  height: number;
  fps: number;
  /** Fixed noise seed, normally the film's seed, so grain is the same every time. */
  seed: number;
  /** Time of the first frame, so effects that drift with time match the film for a single frame. */
  startSec?: number | undefined;
  /** The pixel format of the result. Stills are written as rgb24 PNG. */
  pixelFormat?: "yuv420p" | "rgb24" | undefined;
}

const f = (n: number, places = 4) => Number(n.toFixed(places));

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Absolute path of a pack's grade lookup table, or undefined when it has none. */
export function gradePath(pack: StylePack): string | undefined {
  const path = fileURLToPath(new URL("grade.cube", packDir(pack.id)));
  return existsSync(path) ? path : undefined;
}

/** FFmpeg wants the colons and quotes of a file name escaped inside a filter argument. */
function filterPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/[:'[\],;]/g, (c) => `\\${c}`);
}

/** Builds the filter graph, or undefined when the pack's finishing values are all off. */
export function buildFinishGraph(input: FinishInput): FinishGraph | undefined {
  const { pack, width, height, fps, seed } = input;
  const t0 = input.startSec ?? 0;
  const T = t0 > 0 ? `(T+${f(t0, 3)})` : "T";
  const fin = pack.finish;
  const stages: string[] = [];
  const chain: string[] = [];
  let label = "0:v";
  let n = 0;
  const next = () => {
    n += 1;
    return `v${n}`;
  };
  const step = (expr: string) => {
    const out = next();
    chain.push(`[${label}]${expr}[${out}]`);
    label = out;
  };

  // Bloom, flare and leaks screen light over the picture, which only means anything in RGB: on
  // YUV frames the two color planes get screened too and every dark turns purple.
  const screens = fin.bloom > 0 || fin.flare > 0 || fin.leaks > 0;
  if (screens) step("format=gbrp");

  // 1. Color grade, mixed with the original by `grade`.
  const lut = gradePath(pack);
  if (lut && fin.grade > 0) {
    const a = next();
    const b = next();
    const out = next();
    chain.push(`[${label}]split=2[${a}][${b}]`);
    chain.push(`[${b}]lut3d=file='${filterPath(lut)}':interp=tetrahedral[${b}g]`);
    chain.push(`[${a}][${b}g]blend=all_mode=normal:all_opacity=${f(fin.grade)}[${out}]`);
    label = out;
    stages.push(`grade ${f(fin.grade * 100, 0)}%`);
  }

  // 1b. Bloom: the bright parts are cut out, blurred twice at a quarter of the size (cheap and
  //     soft) and screened back over the picture, so lights glow instead of just being white.
  if (fin.bloom > 0) {
    const a = next();
    const b = next();
    const bright = next();
    const tight = next();
    const wide = next();
    const one = next();
    const out = next();
    const qw = Math.max(16, Math.round(width / 4 / 2) * 2);
    const qh = Math.max(16, Math.round(height / 4 / 2) * 2);
    chain.push(`[${label}]split=2[${a}][${b}]`);
    chain.push(
      `[${b}]scale=${qw}:${qh}:flags=bilinear,lutrgb=r='clip((val-176)*3.2,0,255)':g='clip((val-176)*3.2,0,255)':b='clip((val-176)*3.2,0,255)',split=2[${bright}][${tight}]`,
    );
    chain.push(
      `[${tight}]gblur=sigma=${f(qw * 0.012, 2)},scale=${width}:${height}:flags=bilinear[${one}]`,
    );
    chain.push(
      `[${bright}]gblur=sigma=${f(qw * 0.04, 2)},scale=${width}:${height}:flags=bilinear[${wide}]`,
    );
    chain.push(
      `[${a}][${one}]blend=all_mode=screen:all_opacity=${f(Math.min(1, fin.bloom * 0.9))}[${out}b]`,
    );
    chain.push(
      `[${out}b][${wide}]blend=all_mode=screen:all_opacity=${f(Math.min(1, fin.bloom * 0.7))}[${out}]`,
    );
    label = out;
    stages.push(`bloom ${f(fin.bloom * 100, 0)}%`);
  }

  // 1c. Anamorphic flare: only the brightest points, smeared very wide and very thin, tinted
  //     blue, the streak a cinema lens draws across a light.
  if (fin.flare > 0) {
    const a = next();
    const b = next();
    const streak = next();
    const out = next();
    const qw = Math.max(16, Math.round(width / 4 / 2) * 2);
    const qh = Math.max(16, Math.round(height / 4 / 2) * 2);
    chain.push(`[${label}]split=2[${a}][${b}]`);
    chain.push(
      `[${b}]scale=${qw}:${qh}:flags=bilinear,lutrgb=r='clip((val-228)*9,0,255)':g='clip((val-228)*9,0,255)':b='clip((val-228)*9,0,255)',gblur=sigma=${f(qw * 0.16, 2)}:sigmaV=0.8,colorchannelmixer=rr=0.35:gg=0.62:bb=1.3,scale=${width}:${height}:flags=bilinear[${streak}]`,
    );
    chain.push(
      `[${a}][${streak}]blend=all_mode=screen:all_opacity=${f(Math.min(1, fin.flare * 1.4))}[${out}]`,
    );
    label = out;
    stages.push(`flare ${f(fin.flare * 100, 0)}%`);
  }

  // 2. Chromatic aberration: the red image is a little larger than the others, so color
  //    fringes grow toward the edges, as in a real lens. The shift is a share of the width.
  if (fin.aberration > 0) {
    const grow = 1 + f(fin.aberration * 0.006, 5);
    const a = next();
    const b = next();
    const red = next();
    const rest = next();
    const out = next();
    chain.push(`[${label}]split=2[${a}][${b}]`);
    chain.push(
      `[${a}]lutrgb=g=0:b=0,scale=${Math.round(width * grow)}:${Math.round(height * grow)}:flags=bicubic,crop=${width}:${height}[${red}]`,
    );
    chain.push(`[${b}]lutrgb=r=0[${rest}]`);
    chain.push(`[${red}][${rest}]blend=all_mode=addition[${out}]`);
    label = out;
    stages.push(`aberration ${f(fin.aberration * 100, 0)}%`);
  }

  // 3. Light leaks: one slow, soft, warm blob drifting across the frame, screened over the film.
  //    It is drawn at 1/12 size and scaled up, which is cheap and keeps it soft.
  if (fin.leaks > 0) {
    const [lr, lg, lb] = rgb(pack.colors.accent);
    const w = Math.max(16, Math.round(width / 12));
    const h = Math.max(9, Math.round(height / 12));
    const leak = next();
    const out = next();
    const radius = (w * w) / 14;
    const blob = (cx: string, cy: string, scaleExpr: string) =>
      `${scaleExpr}*exp(-((X-${cx})*(X-${cx})+(Y-${cy})*(Y-${cy}))/${f(radius, 1)})`;
    const main = blob(
      `(${w}*0.78+${w}*0.12*sin(${T}*0.55+${seed % 7}))`,
      `(${h}*0.25+${h}*0.15*cos(${T}*0.43))`,
      "1",
    );
    const second = blob(
      `(${w}*0.1+${w}*0.1*cos(${T}*0.37+1))`,
      `(${h}*0.85+${h}*0.1*sin(${T}*0.5))`,
      "0.6",
    );
    const level = `(${main}+${second})`;
    chain.push(
      `color=c=black:s=${w}x${h}:r=${fps},format=gbrp,geq=r='${f(lr / 255)}*255*${level}':g='${f(lg / 255)}*210*${level}':b='${f(lb / 255)}*160*${level}',scale=${width}:${height}:flags=bicubic[${leak}]`,
    );
    chain.push(
      `[${label}][${leak}]blend=all_mode=screen:all_opacity=${f(Math.min(0.6, fin.leaks * 0.55))}:shortest=1[${out}]`,
    );
    label = out;
    stages.push(`light leaks ${f(fin.leaks * 100, 0)}%`);
  }

  // Back to luma and color planes: the grain below is luma only.
  if (screens) step("format=yuv444p");

  // 4. Vignette. A larger lens angle darkens the corners more (FFmpeg's falloff is cos(angle)^4).
  if (fin.vignette > 0) {
    const angle = 0.05 + fin.vignette * 0.75;
    step(`vignette=angle=${f(angle)}:eval=init`);
    stages.push(`vignette ${f(fin.vignette * 100, 0)}%`);
  }

  // 4b. Gate weave: the whole frame drifts a pixel or two, slowly and never the same way twice
  //     in a row, from sine waves with seeded phases. The picture is enlarged just enough to hide the edges.
  if (fin.weave > 0) {
    const lt = t0 > 0 ? `(t+${f(t0, 3)})` : "t";
    const amp = f(fin.weave * 0.0022 * width, 3);
    const grow = f(1 + (2 * amp * 1.5) / width, 5);
    const sw = Math.round((width * grow) / 2) * 2;
    const sh = Math.round((height * grow) / 2) * 2;
    const p1 = f((seed % 13) * 0.7, 2);
    const p2 = f((seed % 7) * 1.3, 2);
    step(
      `scale=${sw}:${sh}:flags=bicubic,crop=${width}:${height}:x='(iw-${width})/2+${amp}*(0.65*sin(${lt}*7.3+${p1})+0.35*sin(${lt}*2.1+${p2}))':y='(ih-${height})/2+${amp}*(0.6*sin(${lt}*5.9+${p2})+0.4*sin(${lt}*1.7+${p1}))'`,
    );
    stages.push(`gate weave ${f(fin.weave * 100, 0)}%`);
  }

  // 5. Film grain on luma, a new pattern every frame from a fixed seed.
  if (fin.grain > 0) {
    step(`noise=c0s=${f(fin.grain * 32, 1)}:c0f=t+u:all_seed=${(seed % 1000) + 1}`);
    stages.push(`grain ${f(fin.grain * 100, 0)}%`);
  }

  if (chain.length === 0) return undefined;
  chain.push(`[${label}]format=${input.pixelFormat ?? "yuv420p"}[out]`);
  return { graph: chain.join(";"), stages };
}

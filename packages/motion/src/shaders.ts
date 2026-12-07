import { createRandom, hashSeed } from "./random.js";

/**
 * Procedural backgrounds drawn on a small canvas with the 2D API, so they run on the CPU in
 * Chrome's software renderer and cost the same on every machine. Time is the film clock in seconds
 * (frame divided by fps), the seed fixes every random choice, and nothing is remembered between
 * frames, so any frame can be drawn alone and the same frame is always the same.
 *
 * Quality is the CPU fallback level: `high` draws at up to 960 pixels wide with the most detail,
 * `medium` at 480 and `low` at 240 with the cheapest version of each.
 */

export const SHADER_KINDS = [
  "mesh",
  "flow",
  "aurora",
  "halftone",
  "scanlines",
  "grain",
  "paper",
  "particles",
] as const;
export type ShaderKind = (typeof SHADER_KINDS)[number];
export type ShaderQuality = "high" | "medium" | "low";

/** The canvas width each quality draws at. */
export const SHADER_WIDTH: Record<ShaderQuality, number> = { high: 960, medium: 480, low: 240 };

export interface ShaderSettings {
  kind: ShaderKind;
  /** Seconds on the film clock, already multiplied by the speed. */
  time: number;
  seed: number;
  quality: ShaderQuality;
  /** Up to four colors, as CSS color strings: the first is the main one. */
  colors: string[];
  /** 0 to 1: how much of the picture the effect covers. */
  intensity: number;
}

/** The subset of the 2D context the shaders use, so they can be tested without a browser. */
export interface Context2D {
  canvas: { width: number; height: number };
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  filter?: string;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a: number, b: number): void;
  closePath(): void;
  fill(): void;
  stroke(): void;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): { addColorStop(offset: number, color: string): void };
  createLinearGradient(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): { addColorStop(offset: number, color: string): void };
  createImageData(w: number, h: number): { data: Uint8ClampedArray };
  putImageData(data: { data: Uint8ClampedArray }, x: number, y: number): void;
}

// ---- noise -------------------------------------------------------------------------------

/** A hash of three integers and a seed to a number in [0, 1). */
function hash3(seed: number, x: number, y: number, z: number): number {
  let h =
    (seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth value noise in [0, 1] over three dimensions. */
export function noise3(seed: number, x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const zf = fade(z - zi);
  const at = (dx: number, dy: number, dz: number) => hash3(seed, xi + dx, yi + dy, zi + dz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), xf), lerp(at(0, 1, 0), at(1, 1, 0), xf), yf),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), xf), lerp(at(0, 1, 1), at(1, 1, 1), xf), yf),
    zf,
  );
}

/** Fractal noise of a few octaves, in [0, 1]. */
export function fbm(seed: number, x: number, y: number, z: number, octaves = 3): number {
  let total = 0;
  let amplitude = 0.5;
  let norm = 0;
  let scale = 1;
  for (let i = 0; i < octaves; i += 1) {
    total += noise3(seed + i * 101, x * scale, y * scale, z * scale) * amplitude;
    norm += amplitude;
    amplitude /= 2;
    scale *= 2;
  }
  return total / norm;
}

// ---- the shaders -------------------------------------------------------------------------

const withAlpha = (css: string, alpha: number): string => {
  const hex = /^#([0-9a-f]{6})$/i.exec(css);
  if (hex) {
    const n = Number.parseInt(hex[1] as string, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha.toFixed(3)})`;
  }
  const rgb = /^rgba?\(([^)]+)\)/.exec(css);
  if (rgb) {
    const [r, g, b] = (rgb[1] as string).split(",").map((v) => v.trim());
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return css;
};

const color = (colors: string[], i: number) => colors[i % colors.length] ?? "#888888";

function mesh(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const count = s.quality === "low" ? 3 : 5;
  const rand = createRandom(`${s.seed}:mesh`);
  for (let i = 0; i < count; i += 1) {
    const fx = rand.range(0.05, 0.14);
    const fy = rand.range(0.05, 0.14);
    const px = rand.range(0, 6.28);
    const py = rand.range(0, 6.28);
    const cx = (0.5 + 0.38 * Math.sin(s.time * fx * 6.28 + px)) * w;
    const cy = (0.5 + 0.34 * Math.cos(s.time * fy * 6.28 + py)) * h;
    const radius = Math.max(w, h) * rand.range(0.38, 0.62);
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, withAlpha(color(s.colors, i), 0.62 * s.intensity));
    gradient.addColorStop(1, withAlpha(color(s.colors, i), 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }
}

function aurora(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const rand = createRandom(`${s.seed}:aurora`);
  const ribbons = s.quality === "low" ? 2 : 4;
  if (s.quality !== "low") ctx.filter = `blur(${Math.max(2, Math.round(w / 90))}px)`;
  ctx.globalCompositeOperation = "screen";
  const step = s.quality === "high" ? 6 : 12;
  for (let i = 0; i < ribbons; i += 1) {
    const base = rand.range(0.2, 0.55) * h;
    const amp = rand.range(0.08, 0.2) * h;
    const k1 = rand.range(1.2, 2.6);
    const k2 = rand.range(3, 5.5);
    const sp1 = rand.range(0.12, 0.3);
    const sp2 = rand.range(0.18, 0.4);
    const ph = rand.range(0, 6.28);
    const top = rand.range(0.12, 0.3) * h;
    const gradient = ctx.createLinearGradient(0, base - top, 0, base + top * 2.4);
    gradient.addColorStop(0, withAlpha(color(s.colors, i), 0));
    gradient.addColorStop(0.35, withAlpha(color(s.colors, i), 0.55 * s.intensity));
    gradient.addColorStop(1, withAlpha(color(s.colors, i), 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) {
      const u = x / w;
      const y =
        base +
        Math.sin(u * k1 * 6.28 + s.time * sp1 * 6.28 + ph) * amp +
        Math.sin(u * k2 * 6.28 - s.time * sp2 * 6.28) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
}

function flow(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const count = s.quality === "high" ? 520 : s.quality === "medium" ? 280 : 110;
  const steps = s.quality === "low" ? 10 : 18;
  const rand = createRandom(`${s.seed}:flow`);
  const seedInt = hashSeed(`${s.seed}:field`);
  ctx.lineWidth = Math.max(1, w / 520);
  for (let i = 0; i < count; i += 1) {
    let x = rand.next() * w;
    let y = rand.next() * h;
    ctx.strokeStyle = withAlpha(color(s.colors, i), 0.2 * s.intensity + 0.08);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < steps; k += 1) {
      const angle = fbm(seedInt, (x / w) * 2.4, (y / h) * 2.4, s.time * 0.07, 2) * Math.PI * 4;
      x += Math.cos(angle) * (w / 120);
      y += Math.sin(angle) * (w / 120);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function halftone(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const cell = Math.max(6, Math.round(w / (s.quality === "low" ? 22 : 34)));
  const seedInt = hashSeed(`${s.seed}:halftone`);
  ctx.fillStyle = withAlpha(color(s.colors, 0), 0.5 * s.intensity + 0.12);
  for (let y = cell / 2; y < h + cell; y += cell) {
    for (let x = cell / 2; x < w + cell; x += cell) {
      // A slow field drifts across the grid; the dots are big where it is high.
      const field = fbm(seedInt, (x / w) * 2.2, (y / h) * 2.2, s.time * 0.06, 2);
      const radius = cell * 0.5 * Math.max(0, Math.min(1, (field - 0.28) * 1.9));
      if (radius < 0.4) continue;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function scanlines(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const gap = Math.max(2, Math.round(h / (s.quality === "low" ? 90 : 135)));
  ctx.fillStyle = withAlpha(color(s.colors, 0), 0.1 * s.intensity + 0.02);
  for (let y = 0; y < h; y += gap) ctx.fillRect(0, y, w, Math.max(1, gap / 3));
  // A band of light rolls slowly down the screen, like a CRT's refresh.
  const bandH = h * 0.22;
  const y = ((s.time * 0.09) % 1.4) * h * 1.4 - bandH;
  const gradient = ctx.createLinearGradient(0, y, 0, y + bandH);
  gradient.addColorStop(0, withAlpha(color(s.colors, 1), 0));
  gradient.addColorStop(0.5, withAlpha(color(s.colors, 1), 0.1 * s.intensity));
  gradient.addColorStop(1, withAlpha(color(s.colors, 1), 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, y, w, bandH);
}

function grain(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const image = ctx.createImageData(w, h);
  const frame = Math.floor(s.time * 24);
  const light = color(s.colors, 0);
  const n = Number.parseInt(light.startsWith("#") ? light.slice(1, 7) : "ffffff", 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const strength = 90 * s.intensity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = hash3(s.seed, x, y, frame);
      const i = (y * w + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.max(0, (v - 0.5) * 2 * strength);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function paper(ctx: Context2D, s: ShaderSettings): void {
  // Fibres: stretched noise at two scales, warm and faint. It does not move.
  const { width: w, height: h } = ctx.canvas;
  const image = ctx.createImageData(w, h);
  const seedInt = hashSeed(`${s.seed}:paper`);
  const tint = color(s.colors, 0);
  const n = Number.parseInt(tint.startsWith("#") ? tint.slice(1, 7) : "3a2a1a", 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const fibre = noise3(seedInt, x / (w / 90), y / (h / 24), 0);
      const grainy = hash3(seedInt, x, y, 3);
      const v = fibre * 0.6 + grainy * 0.4;
      const i = (y * w + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.max(0, (v - 0.48) * 120 * s.intensity);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function particles(ctx: Context2D, s: ShaderSettings): void {
  const { width: w, height: h } = ctx.canvas;
  const count = s.quality === "high" ? 180 : s.quality === "medium" ? 90 : 36;
  const rand = createRandom(`${s.seed}:particles`);
  for (let i = 0; i < count; i += 1) {
    const x0 = rand.next();
    const y0 = rand.next();
    const vx = rand.range(-0.018, 0.018);
    const vy = rand.range(-0.05, -0.012);
    const size = rand.range(0.8, 3.2) * (w / 480);
    const twinkle = rand.range(0.4, 1.4);
    const phase = rand.range(0, 6.28);
    // Positions wrap around the frame: x and y are fractions that loop forever.
    const x = (((x0 + vx * s.time) % 1) + 1) % 1;
    const y = (((y0 + vy * s.time) % 1) + 1) % 1;
    const alpha = (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(s.time * twinkle * 2 + phase))) * s.intensity;
    ctx.fillStyle = withAlpha(color(s.colors, i), alpha);
    ctx.beginPath();
    ctx.arc(x * w, y * h, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

const DRAW: Record<ShaderKind, (ctx: Context2D, s: ShaderSettings) => void> = {
  mesh,
  flow,
  aurora,
  halftone,
  scanlines,
  grain,
  paper,
  particles,
};

/** Draws one frame of a shader on a cleared canvas. */
export function drawShader(ctx: Context2D, settings: ShaderSettings): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  DRAW[settings.kind](ctx, settings);
}

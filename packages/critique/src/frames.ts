import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describeError, type Runner, run, tail } from "@marketingagent/engine";

export class FrameError extends Error {
  override name = "FrameError";
}

/** A run of frames of one size, packed one after the other. */
export interface FrameStack {
  width: number;
  height: number;
  channels: 1 | 3;
  count: number;
  data: Uint8Array;
}

export interface Image {
  width: number;
  height: number;
  channels: 1 | 3;
  data: Uint8Array;
}

export const frameAt = (stack: FrameStack, i: number): Image => {
  const size = stack.width * stack.height * stack.channels;
  return {
    width: stack.width,
    height: stack.height,
    channels: stack.channels,
    data: stack.data.subarray(i * size, (i + 1) * size),
  };
};

async function ffmpeg(runner: Runner, args: string[]): Promise<void> {
  const result = await runner("ffmpeg", ["-v", "error", "-y", ...args], { timeoutMs: 300_000 });
  if (result.spawnError || result.code !== 0) {
    throw new FrameError(
      `FFmpeg could not decode frames: ${result.spawnError ?? tail(result.stderr)}`,
    );
  }
}

/** Every frame of a video as gray, scaled to `width`, for the measurements over time. */
export async function decodeGray(
  video: string,
  options: { width: number; workDir: string; runner?: Runner },
): Promise<FrameStack> {
  const runner = options.runner ?? run;
  await mkdir(options.workDir, { recursive: true });
  const raw = join(options.workDir, "gray.raw");
  const probe = await runner("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    video,
  ]);
  const [w, h] = probe.stdout.trim().split(",").map(Number);
  if (!w || !h) throw new FrameError(`Cannot read the size of ${video}.`);
  const width = Math.min(options.width, w);
  const height = Math.round((h * width) / w / 2) * 2;
  await ffmpeg(runner, [
    "-i",
    video,
    "-vf",
    `scale=${width}:${height}:flags=area`,
    "-pix_fmt",
    "gray",
    "-f",
    "rawvideo",
    raw,
  ]);
  const data = new Uint8Array(await readFile(raw));
  await rm(raw, { force: true });
  return { width, height, channels: 1, count: Math.floor(data.length / (width * height)), data };
}

/** Chosen frames of a video (by frame number) as RGB at the video's own size. */
export async function decodeRgbFrames(
  video: string,
  frames: number[],
  options: { workDir: string; runner?: Runner },
): Promise<FrameStack> {
  const runner = options.runner ?? run;
  await mkdir(options.workDir, { recursive: true });
  const probe = await runner("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    video,
  ]);
  const [width, height] = probe.stdout.trim().split(",").map(Number);
  if (!width || !height) throw new FrameError(`Cannot read the size of ${video}.`);
  const order = [...new Set(frames)].sort((a, b) => a - b);
  const raw = join(options.workDir, "rgb.raw");
  const select = order.map((n) => `eq(n\\,${n})`).join("+");
  await ffmpeg(runner, [
    "-i",
    video,
    "-vf",
    `select='${select}'`,
    "-fps_mode",
    "passthrough",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    raw,
  ]);
  const data = new Uint8Array(await readFile(raw));
  await rm(raw, { force: true });
  return {
    width,
    height,
    channels: 3,
    count: Math.floor(data.length / (width * height * 3)),
    data,
  };
}

/** The same chosen frames, in the order asked for, looked up by frame number. */
export function indexOf(frames: number[]): Map<number, number> {
  const order = [...new Set(frames)].sort((a, b) => a - b);
  return new Map(order.map((n, i) => [n, i]));
}

/** A lossless still (PNG) as RGB. */
export async function decodeImage(
  file: string,
  options: { workDir: string; runner?: Runner },
): Promise<Image> {
  const runner = options.runner ?? run;
  await mkdir(options.workDir, { recursive: true });
  const probe = await runner("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    file,
  ]);
  const [width, height] = probe.stdout.trim().split(",").map(Number);
  if (!width || !height) throw new FrameError(`Cannot read the size of ${file}.`);
  const raw = join(options.workDir, `img-${Math.abs(hash(file))}.raw`);
  try {
    await ffmpeg(runner, ["-i", file, "-pix_fmt", "rgb24", "-f", "rawvideo", raw]);
    return { width, height, channels: 3, data: new Uint8Array(await readFile(raw)) };
  } catch (error) {
    throw error instanceof FrameError ? error : new FrameError(describeError(error));
  } finally {
    await rm(raw, { force: true });
  }
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
  return h;
}

// ---- pixel helpers ---------------------------------------------------------------------------

/** Relative luminance of an sRGB color, 0 to 1, as WCAG defines it. */
export function luminance(r: number, g: number, b: number): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

export function parseHex(hex: string): [number, number, number] | undefined {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) {
    const short = /^#([0-9a-f]{3})$/i.exec(hex.trim());
    if (!short) return undefined;
    const [r, g, b] = (short[1] as string).split("").map((c) => Number.parseInt(c + c, 16));
    return [r as number, g as number, b as number];
  }
  const n = Number.parseInt(m[1] as string, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luma 0 to 1 of an RGB or gray image, as a flat array. */
export function lumaOf(image: Image): Float32Array {
  const n = image.width * image.height;
  const out = new Float32Array(n);
  if (image.channels === 1) {
    for (let i = 0; i < n; i += 1) out[i] = (image.data[i] as number) / 255;
  } else {
    for (let i = 0; i < n; i += 1) {
      out[i] =
        (0.2126 * (image.data[i * 3] as number) +
          0.7152 * (image.data[i * 3 + 1] as number) +
          0.0722 * (image.data[i * 3 + 2] as number)) /
        255;
    }
  }
  return out;
}

import { mkdir, open, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Runner, run, tail } from "@marketingagent/engine";

export class FfmpegError extends Error {
  override name = "FfmpegError";
}

async function ffmpeg(
  runner: Runner,
  args: string[],
  what: string,
  timeoutMs = 20 * 60_000,
): Promise<void> {
  const result = await runner("ffmpeg", ["-hide_banner", "-v", "error", "-y", ...args], {
    timeoutMs,
  });
  if (result.spawnError) throw new FfmpegError(`ffmpeg could not start: ${result.spawnError}`);
  if (result.code !== 0)
    throw new FfmpegError(`ffmpeg failed while ${what}: ${tail(result.stderr)}`);
}

/** A PNG's bit depth and color type, from its header. Undefined when it cannot be read. */
async function pngFormat(path: string): Promise<string | undefined> {
  try {
    const file = await open(path, "r");
    try {
      const head = Buffer.alloc(26);
      const { bytesRead } = await file.read(head, 0, head.length, 0);
      return bytesRead === head.length ? `${head[24]}/${head[25]}` : undefined;
    } finally {
      await file.close();
    }
  } catch {
    return undefined;
  }
}

/** True when the captures are not all stored alike: Chrome leaves alpha out of some of them. */
async function mixedFormats(dir: string, first: number, count: number): Promise<boolean> {
  const formats = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      pngFormat(join(dir, `frame_${String(first + i).padStart(6, "0")}.png`)),
    ),
  );
  return new Set(formats.filter((format) => format !== undefined)).size > 1;
}

/**
 * Encodes numbered PNG frames into a clip. Clips are intermediates that get re-encoded once at
 * the end, so they are made near lossless and cut on every second so any of them can be joined.
 */
export async function encodeClip(
  frameDir: string,
  firstFrame: number,
  frames: number,
  fps: number,
  output: string,
  runner: Runner = run,
  blur: { subframes: number; window: number } = { subframes: 1, window: 1 },
): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const { subframes, window } = blur;
  let source = join(frameDir, "frame_%06d.png");
  let start = firstFrame;
  let blended: string | undefined;
  let evened: string | undefined;
  if (subframes > 1) {
    // FFmpeg rebuilds its filters whenever the pixel format changes, which restarts the frame
    // counter and the averaging below. Give every capture one format before blending.
    if (await mixedFormats(frameDir, firstFrame, frames * subframes)) {
      evened = `${output}.even`;
      await rm(evened, { recursive: true, force: true });
      await mkdir(evened, { recursive: true });
      await ffmpeg(
        runner,
        [
          "-framerate",
          String(fps * subframes),
          "-start_number",
          String(firstFrame),
          "-i",
          source,
          "-frames:v",
          String(frames * subframes),
          "-pix_fmt",
          "rgb24",
          "-fps_mode",
          "passthrough",
          "-start_number",
          "1",
          join(evened, "frame_%06d.png"),
        ],
        "giving the sub-frames one pixel format",
      );
      source = join(evened, "frame_%06d.png");
      start = 1;
    }
    // Motion blur: the frames on disk are `subframes` per output frame. Average `window` in a
    // row and keep one result per output frame, the one whose window starts at the frame's own
    // time. The blended frames are written out as numbered images first, so the encode below
    // never has to reason about timestamps, which FFmpeg gets wrong for this chain.
    blended = `${output}.blend`;
    await rm(blended, { recursive: true, force: true });
    await mkdir(blended, { recursive: true });
    await ffmpeg(
      runner,
      [
        "-framerate",
        String(fps * subframes),
        "-start_number",
        String(start),
        "-i",
        source,
        "-vf",
        `trim=end_frame=${frames * subframes},tmix=frames=${window},select='eq(mod(n,${subframes}),${window - 1})'`,
        "-fps_mode",
        "passthrough",
        "-start_number",
        "1",
        join(blended, "frame_%06d.png"),
      ],
      "blending sub-frames into motion blur",
    );
    source = join(blended, "frame_%06d.png");
    start = 1;
  }
  try {
    await ffmpeg(
      runner,
      [
        "-framerate",
        String(fps),
        "-start_number",
        String(start),
        "-i",
        source,
        "-frames:v",
        String(frames),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "10",
        "-pix_fmt",
        "yuv420p",
        "-g",
        String(Math.max(1, Math.round(fps))),
        "-an",
        output,
      ],
      "encoding a clip",
    );
  } finally {
    if (blended) await rm(blended, { recursive: true, force: true });
    if (evened) await rm(evened, { recursive: true, force: true });
  }
}

export interface AssembleOptions {
  clips: readonly string[];
  fps: number;
  crf: number;
  preset: string;
  /** Cap the bitrate (megabits per second) so grain cannot blow up the file. */
  maxrateMbps?: number | undefined;
  output: string;
  workDir: string;
  /** A finished mix to put under the picture, trimmed to the length of the film. */
  audio?: { path: string; durationSec: number } | undefined;
  /** The master finishing filter graph (grade, aberration, leaks, vignette, grain). */
  finish?: { graph: string } | undefined;
}

/**
 * Joins clips in order and encodes the delivery file: H.264, yuv420p, faststart. With `audio`
 * the mix is encoded as AAC in the same pass; without it the file has no audio stream.
 */
export async function assembleVideo(options: AssembleOptions, runner: Runner = run): Promise<void> {
  await mkdir(dirname(options.output), { recursive: true });
  await mkdir(options.workDir, { recursive: true });
  const list = join(options.workDir, "concat.txt");
  await writeFile(
    list,
    options.clips.map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"),
  );
  try {
    await ffmpeg(
      runner,
      [
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        list,
        ...(options.audio ? ["-i", options.audio.path] : []),
        ...(options.finish ? ["-filter_complex", options.finish.graph] : []),
        "-map",
        options.finish ? "[out]" : "0:v:0",
        ...(options.audio ? ["-map", "1:a:0"] : []),
        "-c:v",
        "libx264",
        "-preset",
        options.preset,
        "-crf",
        String(options.crf),
        ...(options.maxrateMbps
          ? ["-maxrate", `${options.maxrateMbps}M`, "-bufsize", `${options.maxrateMbps * 2}M`]
          : []),
        "-pix_fmt",
        "yuv420p",
        "-r",
        String(options.fps),
        ...(options.audio
          ? [
              "-c:a",
              "aac",
              "-b:a",
              "192k",
              "-ar",
              "48000",
              "-ac",
              "2",
              "-t",
              options.audio.durationSec.toFixed(4),
            ]
          : ["-an"]),
        "-movflags",
        "+faststart",
        options.output,
      ],
      "assembling the film",
    );
  } finally {
    await rm(list, { force: true });
  }
}

export async function encodeWebm(
  input: string,
  output: string,
  runner: Runner = run,
): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  await ffmpeg(
    runner,
    [
      "-i",
      input,
      "-c:v",
      "libvpx-vp9",
      "-crf",
      "32",
      "-b:v",
      "0",
      "-row-mt",
      "1",
      "-pix_fmt",
      "yuv420p",
      // keep the sound when the film has it (Opus is what WebM carries)
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c:a",
      "libopus",
      "-b:a",
      "128k",
      output,
    ],
    "encoding WebM",
  );
}

export interface GifOptions {
  width: number;
  fps: number;
}

/** A GIF in two passes: first the best 256 colors for this video, then the encode using them. */
export async function encodeGif(
  input: string,
  output: string,
  options: GifOptions,
  workDir: string,
  runner: Runner = run,
): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  await mkdir(workDir, { recursive: true });
  const palette = join(workDir, "palette.png");
  const scale = `fps=${options.fps},scale=${options.width}:-1:flags=lanczos`;
  try {
    await ffmpeg(
      runner,
      ["-i", input, "-vf", `${scale},palettegen=stats_mode=diff:max_colors=128`, palette],
      "building the GIF palette",
    );
    await ffmpeg(
      runner,
      [
        "-i",
        input,
        "-i",
        palette,
        "-lavfi",
        `${scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
        "-loop",
        "0",
        output,
      ],
      "encoding the GIF",
    );
  } finally {
    await rm(palette, { force: true });
  }
}

export interface Tile {
  file: string;
  label: string;
}

/** Tiles images into one contact sheet with a label under each. */
export async function makeSheet(
  tiles: readonly Tile[],
  output: string,
  columns: number,
  tileWidth: number,
  fontFile: string,
  runner: Runner = run,
): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const rows = Math.ceil(tiles.length / columns);
  const inputs = tiles.flatMap((t) => ["-i", t.file]);
  const labelHeight = Math.round(tileWidth * 0.075);
  const escapeFilter = (text: string) => text.replace(/[\\':%]/g, (c) => `\\${c}`);
  const scaled = tiles
    .map((t, i) => {
      const base = `[${i}:v]scale=${tileWidth}:-2,pad=iw:ih+${labelHeight}:0:0:color=0x1b1b1b`;
      // no label, no drawtext: a build of FFmpeg without text drawing still makes the sheet
      if (t.label === "" || fontFile === "") return `${base}[t${i}]`;
      return `${base},drawtext=fontfile='${escapeFilter(fontFile)}':text='${escapeFilter(t.label)}':fontcolor=0xeeeeee:fontsize=${Math.round(labelHeight * 0.55)}:x=8:y=h-${labelHeight}+${Math.round(labelHeight * 0.22)}[t${i}]`;
    })
    .join(";");
  const stack = tiles.map((_, i) => `[t${i}]`).join("");
  await ffmpeg(
    runner,
    [
      ...inputs,
      "-filter_complex",
      tiles.length === 1
        ? `${scaled};[t0]null[out]`
        : `${scaled};${stack}xstack=inputs=${tiles.length}:layout=${xstackLayout(tiles.length, columns)}:fill=0x1b1b1b[out]`,
      "-map",
      "[out]",
      "-frames:v",
      "1",
      output,
    ],
    `building a ${columns} by ${rows} contact sheet`,
  );
}

/** Layout string for xstack: each tile's position as a sum of the widths and heights before it. */
export function xstackLayout(count: number, columns: number): string {
  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = col === 0 ? "0" : Array.from({ length: col }, (_, c) => `w${i - col + c}`).join("+");
    const y = row === 0 ? "0" : Array.from({ length: row }, (_, r) => `h${r * columns}`).join("+");
    parts.push(`${x}_${y}`);
  }
  return parts.join("|");
}

/** Runs the finishing graph over one PNG, replacing it. */
export async function finishStill(
  file: string,
  graph: string,
  runner: Runner = run,
): Promise<void> {
  const temp = `${file}.finishing.png`;
  await ffmpeg(
    runner,
    ["-i", file, "-filter_complex", graph, "-map", "[out]", "-frames:v", "1", temp],
    "finishing a still",
  );
  await rename(temp, file);
}

export interface GridCell {
  file: string;
  label: string;
  /** Colors of the label bar under the cell, as 6 digit hex. Default: dark with light text. */
  labelBackground?: string | undefined;
  labelColor?: string | undefined;
}

export interface GridOptions {
  columns: number;
  /** Width of one cell's picture in pixels. */
  cellWidth: number;
  gap: number;
  /** Height of the label bar under each cell. */
  labelHeight: number;
  /** Height of the header with the title, 0 for none. */
  headerHeight: number;
  title?: string | undefined;
  subtitle?: string | undefined;
  fps: number;
  /** Length of the result in seconds. Shorter cells are held on their last frame. */
  durationSec: number;
  fontFile: string;
  fontFileRegular?: string | undefined;
  background: string;
  titleColor: string;
  crf?: number | undefined;
  /** Centre the result on a canvas of exactly this size, for example 1920 by 1080. */
  canvas?: { width: number; height: number } | undefined;
}

const hexOf = (hex: string | undefined, fallback: string) =>
  `0x${(hex ?? fallback).replace("#", "")}`;

/**
 * Tiles several videos into one grid video, each with its label in a bar underneath and an
 * optional title above. Every cell is scaled to the same width, held on its last frame if it is
 * short, and cut to the same length, so a grid of different films still plays as one.
 */
export async function makeGridVideo(
  cells: readonly GridCell[],
  output: string,
  options: GridOptions,
  runner: Runner = run,
): Promise<{ width: number; height: number }> {
  await mkdir(dirname(output), { recursive: true });
  const { columns, cellWidth, gap, labelHeight, headerHeight } = options;
  const rows = Math.ceil(cells.length / columns);
  const escapeText = (text: string) => text.replace(/[\\':%]/g, (c) => `\\${c}`);
  const font = escapeText(options.fontFile);
  const pictureHeight = Math.round((cellWidth * 9) / 16 / 2) * 2;
  const cellHeight = pictureHeight + labelHeight;
  const fontSize = Math.round(labelHeight * 0.52);

  const parts = cells.map((cell, i) => {
    const bg = hexOf(cell.labelBackground, "#161616");
    const fg = hexOf(cell.labelColor, "#f2f2f2");
    return (
      `[${i}:v]fps=${options.fps},scale=${cellWidth}:${pictureHeight}:flags=lanczos,` +
      `tpad=stop_mode=clone:stop_duration=${options.durationSec},trim=duration=${options.durationSec},setpts=PTS-STARTPTS,` +
      `pad=iw:ih+${labelHeight}:0:0:color=${bg},` +
      `drawtext=fontfile='${font}':text='${escapeText(cell.label)}':fontcolor=${fg}:fontsize=${fontSize}:x=${Math.round(labelHeight * 0.4)}:y=h-${labelHeight}+(${labelHeight}-text_h)/2,` +
      `pad=iw+${gap}:ih+${gap}:${gap}/2:${gap}/2:color=${hexOf(options.background, "#101010")}[c${i}]`
    );
  });
  const stack = cells.map((_, i) => `[c${i}]`).join("");
  const cellW = cellWidth + gap;
  const cellH = cellHeight + gap;
  const layout = cells
    .map((_, i) => `${(i % columns) * cellW}_${Math.floor(i / columns) * cellH}`)
    .join("|");
  const bodyWidth = columns * cellW;
  const bodyHeight = rows * cellH;
  const totalWidth = bodyWidth;
  const totalHeight = bodyHeight + headerHeight;
  const bg = hexOf(options.background, "#101010");
  const header =
    headerHeight > 0
      ? `,pad=iw:ih+${headerHeight}:0:${headerHeight}:color=${bg}` +
        (options.title
          ? `,drawtext=fontfile='${font}':text='${escapeText(options.title)}':fontcolor=${hexOf(options.titleColor, "#ffffff")}:fontsize=${Math.round(headerHeight * 0.42)}:x=${gap * 2}:y=${Math.round(headerHeight * 0.18)}`
          : "") +
        (options.subtitle
          ? `,drawtext=fontfile='${escapeText(options.fontFileRegular ?? options.fontFile)}':text='${escapeText(options.subtitle)}':fontcolor=${hexOf(options.titleColor, "#ffffff")}@0.7:fontsize=${Math.round(headerHeight * 0.2)}:x=${gap * 2}:y=${Math.round(headerHeight * 0.66)}`
          : "")
      : "";
  const canvas = options.canvas;
  if (canvas && (canvas.width < totalWidth || canvas.height < totalHeight)) {
    throw new FfmpegError(
      `The grid is ${totalWidth}x${totalHeight}, which does not fit a ${canvas.width}x${canvas.height} canvas. Use a smaller --cell-width.`,
    );
  }
  const fit = canvas ? `,pad=${canvas.width}:${canvas.height}:(ow-iw)/2:(oh-ih)/2:color=${bg}` : "";
  await ffmpeg(
    runner,
    [
      ...cells.flatMap((c) => ["-i", c.file]),
      "-filter_complex",
      `${parts.join(";")};${stack}xstack=inputs=${cells.length}:layout=${layout}:fill=${bg}[grid];[grid]format=yuv420p${header}${fit}[out]`,
      "-map",
      "[out]",
      "-r",
      String(options.fps),
      "-t",
      String(options.durationSec),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      String(options.crf ?? 17),
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      output,
    ],
    `building a ${columns} by ${rows} grid video`,
  );
  return canvas ? { ...canvas } : { width: totalWidth, height: totalHeight };
}

import { mkdir, rm, writeFile } from "node:fs/promises";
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
): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  await ffmpeg(
    runner,
    [
      "-framerate",
      String(fps),
      "-start_number",
      String(firstFrame),
      "-i",
      join(frameDir, "frame_%06d.png"),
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
}

export interface AssembleOptions {
  clips: readonly string[];
  fps: number;
  crf: number;
  preset: string;
  output: string;
  workDir: string;
  /** A finished mix to put under the picture, trimmed to the length of the film. */
  audio?: { path: string; durationSec: number } | undefined;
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
        "-map",
        "0:v:0",
        ...(options.audio ? ["-map", "1:a:0"] : []),
        "-c:v",
        "libx264",
        "-preset",
        options.preset,
        "-crf",
        String(options.crf),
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
    .map(
      (t, i) =>
        `[${i}:v]scale=${tileWidth}:-2,pad=iw:ih+${labelHeight}:0:0:color=0x1b1b1b,` +
        `drawtext=fontfile='${escapeFilter(fontFile)}':text='${escapeFilter(t.label)}':fontcolor=0xeeeeee:fontsize=${Math.round(labelHeight * 0.55)}:x=8:y=h-${labelHeight}+${Math.round(labelHeight * 0.22)}[t${i}]`,
    )
    .join(";");
  const stack = tiles.map((_, i) => `[t${i}]`).join("");
  await ffmpeg(
    runner,
    [
      ...inputs,
      "-filter_complex",
      `${scaled};${stack}xstack=inputs=${tiles.length}:layout=${xstackLayout(tiles.length, columns)}:fill=0x1b1b1b[out]`,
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

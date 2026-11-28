import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { describeError, type Runner, run, tail } from "./exec.js";

export interface MediaInfo {
  path: string;
  durationSec: number;
  sizeBytes: number;
  video?: {
    codec: string;
    width: number;
    height: number;
    fps: number;
    pixelFormat: string;
    frameCount?: number;
  };
  audio?: { codec: string; sampleRate: number; channels: number };
}

export class MediaError extends Error {
  override name = "MediaError";
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  pix_fmt?: string;
  nb_frames?: string;
  sample_rate?: string;
  channels?: number;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string; size?: string };
}

function parseRate(rate: string | undefined): number {
  if (!rate) return 0;
  const [num, den] = rate.split("/").map(Number);
  if (!num || !den) return 0;
  return num / den;
}

/** Reads container and stream facts from a media file with ffprobe. */
export async function probeMedia(path: string, runner: Runner = run): Promise<MediaInfo> {
  const result = await runner(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
    { timeoutMs: 30_000 },
  );
  if (result.spawnError) throw new MediaError(`ffprobe could not start: ${result.spawnError}`);
  if (result.code !== 0) throw new MediaError(`ffprobe failed for ${path}: ${tail(result.stderr)}`);

  let parsed: FfprobeOutput;
  try {
    parsed = JSON.parse(result.stdout) as FfprobeOutput;
  } catch (error) {
    throw new MediaError(`ffprobe returned invalid JSON for ${path}: ${describeError(error)}`);
  }

  const streams = parsed.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const info: MediaInfo = {
    path,
    durationSec: Number(parsed.format?.duration ?? 0),
    sizeBytes: Number(parsed.format?.size ?? 0),
  };
  if (video) {
    info.video = {
      codec: video.codec_name ?? "unknown",
      width: video.width ?? 0,
      height: video.height ?? 0,
      fps: parseRate(video.avg_frame_rate) || parseRate(video.r_frame_rate),
      pixelFormat: video.pix_fmt ?? "unknown",
      ...(video.nb_frames ? { frameCount: Number(video.nb_frames) } : {}),
    };
  }
  if (audio) {
    info.audio = {
      codec: audio.codec_name ?? "unknown",
      sampleRate: Number(audio.sample_rate ?? 0),
      channels: audio.channels ?? 0,
    };
  }
  return info;
}

export interface ExtractedFrame {
  timeSec: number;
  path: string;
}

export interface ExtractFramesOptions {
  /** Scale output to this width, keeping the aspect ratio. Omit to keep the source size. */
  width?: number | undefined;
  runner?: Runner | undefined;
}

/** Writes one PNG per requested time, named frame-001.png, frame-002.png, in request order. */
export async function extractFrames(
  video: string,
  timesSec: readonly number[],
  outDir: string,
  options: ExtractFramesOptions = {},
): Promise<ExtractedFrame[]> {
  const runner = options.runner ?? run;
  if (timesSec.length === 0) throw new MediaError("extractFrames needs at least one time");
  await mkdir(outDir, { recursive: true });

  // A time at or past the last frame's own timestamp decodes nothing, so clamp to the last frame.
  let latest = Number.POSITIVE_INFINITY;
  try {
    const info = await probeMedia(video, runner);
    const fps = info.video?.fps || 30;
    latest = Math.max(0, info.durationSec - 1.5 / fps);
  } catch {
    // Without a probe the times are used as given, and a missing frame is still reported below.
  }

  const frames: ExtractedFrame[] = [];
  for (const [index, requested] of timesSec.entries()) {
    const timeSec = Math.min(requested, latest);
    const path = join(outDir, `frame-${String(index + 1).padStart(3, "0")}.png`);
    const filters = options.width ? ["-vf", `scale=${options.width}:-2`] : [];
    const result = await runner(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-ss",
        String(Math.max(0, timeSec)),
        "-i",
        video,
        "-frames:v",
        "1",
        ...filters,
        path,
      ],
      { timeoutMs: 60_000 },
    );
    if (result.spawnError) throw new MediaError(`ffmpeg could not start: ${result.spawnError}`);
    if (result.code !== 0) {
      throw new MediaError(`ffmpeg failed extracting frame at ${timeSec}s: ${tail(result.stderr)}`);
    }
    if (!existsSync(path)) {
      throw new MediaError(
        `There is no frame at ${requested}s in ${video}. It is ${Number.isFinite(latest) ? `${(latest + 0.05).toFixed(2)}s` : "shorter"} long.`,
      );
    }
    frames.push({ timeSec: requested, path });
  }
  return frames;
}

export interface ContactSheetOptions {
  columns?: number | undefined;
  /** Width of each tile in pixels. */
  tileWidth?: number | undefined;
  runner?: Runner | undefined;
}

/** Extracts frames at the given times and tiles them into one PNG for visual review. */
export async function contactSheet(
  video: string,
  timesSec: readonly number[],
  outFile: string,
  workDir: string,
  options: ContactSheetOptions = {},
): Promise<{ path: string; frames: ExtractedFrame[] }> {
  const runner = options.runner ?? run;
  const columns = Math.max(1, Math.min(options.columns ?? 4, timesSec.length));
  const rows = Math.ceil(timesSec.length / columns);
  const tileWidth = options.tileWidth ?? 480;
  // Start from an empty folder: tiles left by an earlier sheet would be tiled in with these.
  await rm(workDir, { recursive: true, force: true });
  const frames = await extractFrames(video, timesSec, workDir, { width: tileWidth, runner });

  const result = await runner(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-framerate",
      "1",
      "-i",
      join(workDir, "frame-%03d.png"),
      "-vf",
      `tile=${columns}x${rows}:padding=8:margin=8:color=0x111111`,
      "-frames:v",
      "1",
      outFile,
    ],
    { timeoutMs: 60_000 },
  );
  if (result.spawnError) throw new MediaError(`ffmpeg could not start: ${result.spawnError}`);
  if (result.code !== 0)
    throw new MediaError(`ffmpeg contact sheet failed: ${tail(result.stderr)}`);
  return { path: outFile, frames };
}

/**
 * One hash for every decoded video frame in a file. Two renders of the same
 * composition must produce the same value; this is how we prove determinism.
 */
export async function videoFrameDigest(
  path: string,
  runner: Runner = run,
): Promise<{ digest: string; frames: number }> {
  const result = await runner(
    "ffmpeg",
    ["-v", "error", "-i", path, "-map", "0:v:0", "-f", "framemd5", "-"],
    {
      timeoutMs: 120_000,
    },
  );
  if (result.spawnError) throw new MediaError(`ffmpeg could not start: ${result.spawnError}`);
  if (result.code !== 0) throw new MediaError(`ffmpeg framemd5 failed: ${tail(result.stderr)}`);
  const lines = result.stdout
    .split(/\r?\n/)
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  // Last comma-separated field of each line is the frame's MD5.
  const hashes = lines.map((line) => line.split(",").at(-1)?.trim() ?? "");
  const digest = createHash("sha256").update(hashes.join("\n")).digest("hex");
  return { digest, frames: hashes.length };
}

export interface FrameStats {
  timeSec: number;
  /** Luma values on the 0 to 255 scale (video range is roughly 16 to 235). */
  yMin: number;
  yAvg: number;
  yMax: number;
}

/** Brightness statistics of the frame at a time. Used to prove a render is not blank. */
export async function frameStats(
  path: string,
  timeSec: number,
  runner: Runner = run,
): Promise<FrameStats> {
  const result = await runner(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      String(Math.max(0, timeSec)),
      "-i",
      path,
      "-frames:v",
      "1",
      "-vf",
      "signalstats,metadata=print:file=-",
      "-f",
      "null",
      "-",
    ],
    { timeoutMs: 60_000 },
  );
  if (result.spawnError) throw new MediaError(`ffmpeg could not start: ${result.spawnError}`);
  if (result.code !== 0) throw new MediaError(`ffmpeg signalstats failed: ${tail(result.stderr)}`);
  const read = (key: string): number => {
    const match = new RegExp(`lavfi\\.signalstats\\.${key}=([\\d.]+)`).exec(result.stdout);
    if (!match) throw new MediaError(`ffmpeg did not report ${key} at ${timeSec}s`);
    return Number(match[1]);
  };
  return { timeSec, yMin: read("YMIN"), yAvg: read("YAVG"), yMax: read("YMAX") };
}

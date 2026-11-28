import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { run } from "@marketingagent/engine";
import type { Aspect } from "@marketingagent/schema";
import { encodeGif, encodeWebm } from "./ffmpeg.js";
import { modeSettings, type RenderMode } from "./modes.js";
import { renderStillAt } from "./probe.js";
import { type Project, ProjectError } from "./project.js";
import { aspectDir, compileProject, renderFilm, type Services } from "./render.js";

export const EXPORT_FORMATS = ["mp4", "webm", "gif", "png", "poster"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportRequest {
  aspect: Aspect;
  mode: RenderMode;
  format: ExportFormat;
  /** For png: the time to capture. */
  at?: number | undefined;
  output?: string | undefined;
  fps?: number | undefined;
  workers?: number | "auto" | undefined;
  /** GIF size limit in megabytes. Default 8. */
  maxMb?: number | undefined;
  gifWidth?: number | undefined;
  gifFps?: number | undefined;
}

export interface ExportResult {
  format: ExportFormat;
  aspect: Aspect;
  output: string;
  bytes: number;
  details: Record<string, unknown>;
}

const MIN_GIF_WIDTH = 240;
const GIF_ATTEMPTS = 6;

export function parseFormat(raw: string | undefined): ExportFormat {
  if (raw && (EXPORT_FORMATS as readonly string[]).includes(raw)) return raw as ExportFormat;
  throw new ProjectError(
    "usage",
    `--format must be one of ${EXPORT_FORMATS.join(", ")}${raw ? `, got "${raw}"` : ""}.`,
  );
}

/** When the film looks best as a thumbnail: the settled end of its last scene, unless meta.poster says. */
export function posterTime(project: Project, aspect: Aspect): number {
  if (project.video.meta.poster !== undefined) return project.video.meta.poster;
  const film = compileProject(project, aspect, modeSettings("draft", project.video));
  const last = film.scenes.at(-1);
  if (!last) return 0;
  return last.timing.start + Math.min(last.highlights.settled, last.timing.duration - 1 / film.fps);
}

export async function exportFilm(
  project: Project,
  services: Services,
  request: ExportRequest,
): Promise<ExportResult> {
  const runner = services.runner ?? run;
  const { aspect } = request;
  const id = project.video.meta.id;
  const named = (extension: string, suffix = "") =>
    resolve(
      request.output ??
        join(project.paths.exports, `${id}-${aspectDir(aspect)}${suffix}.${extension}`),
    );

  if (request.format === "png" || request.format === "poster") {
    const atSec =
      request.format === "poster" ? (request.at ?? posterTime(project, aspect)) : request.at;
    if (atSec === undefined)
      throw new ProjectError(
        "usage",
        "Exporting a png needs --at <seconds>. Use --format poster for the automatic poster frame.",
      );
    const output = named("png", request.format === "poster" ? "-poster" : `-${atSec}s`);
    const still = await renderStillAt(project, services, {
      aspect,
      mode: request.mode,
      atSec,
      output,
      fps: request.fps,
    });
    return {
      format: request.format,
      aspect,
      output: still.output,
      bytes: (await stat(still.output)).size,
      details: { atSec: still.atSec, size: still.size },
    };
  }

  const film = await renderFilm(project, services, {
    aspect,
    mode: request.mode,
    fps: request.fps,
    workers: request.workers,
  });
  const output = named(request.format);
  await mkdir(dirname(output), { recursive: true });

  if (request.format === "mp4") {
    // The render is already H.264, yuv420p, faststart. Exporting copies it to where it was asked for.
    await copyFile(film.output, output);
    return {
      format: "mp4",
      aspect,
      output,
      bytes: (await stat(output)).size,
      details: { fps: film.fps, size: film.size, durationSec: film.durationSec },
    };
  }
  if (request.format === "webm") {
    await encodeWebm(film.output, output, runner);
    return {
      format: "webm",
      aspect,
      output,
      bytes: (await stat(output)).size,
      details: { codec: "vp9", size: film.size },
    };
  }

  // GIF: a hard size limit, met by shrinking until it fits. Written aside, then moved into place,
  // so a failed attempt never destroys a GIF that was already there.
  const limit = (request.maxMb ?? 8) * 1024 * 1024;
  const megabytes = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${(bytes / 1024 / 1024).toFixed(2)} MB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const warnings: string[] = [];
  if (film.durationSec > 20)
    warnings.push(
      `The film is ${film.durationSec.toFixed(0)} s long. GIFs this long are large and slow to load. Consider --format mp4.`,
    );
  let width = Math.min(request.gifWidth ?? 640, film.size.width);
  width -= width % 2;
  let fps = Math.min(request.gifFps ?? 15, film.fps);
  const work = join(project.paths.work, "gif");
  const attemptFile = `${output}.part.gif`;
  try {
    let bytes = 0;
    for (let attempt = 1; attempt <= GIF_ATTEMPTS; attempt += 1) {
      await encodeGif(film.output, attemptFile, { width, fps }, work, runner);
      bytes = (await stat(attemptFile)).size;
      if (bytes <= limit) {
        await rename(attemptFile, output);
        return {
          format: "gif",
          aspect,
          output,
          bytes,
          details: { width, fps, attempts: attempt, limitMb: request.maxMb ?? 8, warnings },
        };
      }
      if (width <= MIN_GIF_WIDTH && fps <= 10) break;
      width = Math.max(MIN_GIF_WIDTH, Math.floor((width * 0.8) / 2) * 2);
      fps = Math.max(10, fps - 2);
    }
    throw new ProjectError(
      "gif-too-large",
      `The GIF is still ${megabytes(bytes)} at ${width} px wide, over the ${megabytes(limit)} limit. Use a shorter film, raise --max-mb, or export mp4 or webm instead.`,
    );
  } finally {
    await rm(attemptFile, { force: true });
    await rm(work, { recursive: true, force: true });
  }
}

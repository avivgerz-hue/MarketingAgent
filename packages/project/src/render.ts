import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  buildStitchedProject,
  type CaptionFile,
  type CompiledFilm,
  compileFilm,
  type FilmSegment,
  hasErrors,
  planSegments,
} from "@marketingagent/compiler";
import {
  type MediaInfo,
  PRODUCT,
  type ProgressSink,
  probeMedia,
  type RenderEngine,
  type Runner,
  run,
} from "@marketingagent/engine";
import { lintProject } from "@marketingagent/lint";
import { type Diagnostic, writeProject } from "@marketingagent/scenes";
import { type Aspect, hashOf, shortHash } from "@marketingagent/schema";
import { ClipCache } from "./cache.js";
import { assembleVideo, encodeClip } from "./ffmpeg.js";
import { type ModeSettings, modeSettings, type RenderMode } from "./modes.js";
import { type Project, ProjectError } from "./project.js";

export interface Services {
  engine: RenderEngine;
  runner?: Runner | undefined;
  onProgress?: ProgressSink | undefined;
}

export interface RenderFilmOptions {
  aspect: Aspect;
  mode: RenderMode;
  fps?: number | undefined;
  workers?: number | "auto" | undefined;
  /** Render every segment again, ignoring the cache. */
  force?: boolean | undefined;
  /** Where to write the film. Default: renders/<aspect>/<id>-<mode>.mp4 */
  output?: string | undefined;
  /** Put the finished mix under the picture when there is one. Default: true. */
  audio?: boolean | undefined;
}

export interface SegmentReport {
  label: string;
  key: string;
  frames: number;
  /** True when the clip came from the cache and nothing was rendered. */
  cached: boolean;
}

export interface RenderFilmResult {
  aspect: Aspect;
  mode: RenderMode;
  output: string;
  media: MediaInfo;
  fps: number;
  size: { width: number; height: number };
  totalFrames: number;
  durationSec: number;
  segments: SegmentReport[];
  rendered: number;
  reused: number;
  diagnostics: Diagnostic[];
  /** The mix that was put under the picture, if any. */
  audio?: string | undefined;
  timings: {
    compileMs: number;
    renderMs: number;
    encodeMs: number;
    assembleMs: number;
    totalMs: number;
  };
}

export function aspectDir(aspect: Aspect): string {
  return aspect.replace(":", "x");
}

export function formatDiagnostics(diagnostics: readonly Diagnostic[]): string {
  return diagnostics
    .map(
      (d) =>
        `  ${d.severity} ${d.code}${d.scene ? ` in ${d.scene}${d.layer ? `/${d.layer}` : ""}` : ""}: ${d.message}${d.fix ? `\n    fix: ${d.fix}` : ""}`,
    )
    .join("\n");
}

/** Compiles the film for one aspect and mode, refusing to go on when it has errors. */
export function compileProject(
  project: Project,
  aspect: Aspect,
  settings: ModeSettings,
): CompiledFilm {
  if (!project.video.meta.aspects.includes(aspect)) {
    throw new ProjectError(
      "usage",
      `This video is not set up for ${aspect}. Its meta.aspects are ${project.video.meta.aspects.join(", ")}.`,
    );
  }
  const film = compileFilm({
    video: project.video,
    aspect,
    shortSide: settings.shortSide,
    fps: settings.fps,
    readAsset: project.readAsset,
    captions: loadCaptions(project, aspect),
  });
  if (hasErrors(film.diagnostics)) {
    const errors = film.diagnostics.filter((d) => d.severity === "error");
    throw new ProjectError(
      "compile-failed",
      `The film has ${errors.length} problem${errors.length === 1 ? "" : "s"} on ${aspect}:\n${formatDiagnostics(film.diagnostics)}`,
      undefined,
      film.diagnostics,
    );
  }
  return film;
}

/** Where `captions` writes the cues for an aspect. 16:9 is the plain name. */
export function captionsPath(aspect: Aspect): string {
  return aspect === "16:9" ? "audio/captions.json" : `audio/captions.${aspectDir(aspect)}.json`;
}

/** The caption cues for an aspect, or undefined when none have been made. */
export function loadCaptions(project: Project, aspect: Aspect): CaptionFile | undefined {
  if (project.video.captions?.enabled === false) return undefined;
  const path = captionsPath(aspect);
  if (!existsSync(join(project.paths.root, path))) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(project.readAsset(path)).toString("utf8")) as CaptionFile;
    if (!Array.isArray(parsed.cues)) throw new Error("no cues");
    return parsed;
  } catch (error) {
    throw new ProjectError(
      "invalid-video",
      `${path} is not a captions file (${error instanceof Error ? error.message : String(error)}). Run \`${PRODUCT.cli} captions\` again.`,
    );
  }
}

/** The finished mix, when the project has one. */
export function mixPath(project: Project): string | undefined {
  const rel = project.video.audio?.mix ?? "audio/mix.wav";
  const full = resolve(project.paths.root, rel);
  return existsSync(full) ? full : undefined;
}

export function clipKey(segment: FilmSegment, engineFingerprint: string): string {
  return shortHash(hashOf({ segment: segment.key, engine: engineFingerprint }), 24);
}

/** Lints the generated project with our rules and the engine's. Generated code must obey them too. */
export async function lintGenerated(engine: RenderEngine, projectDir: string): Promise<void> {
  const ours = await lintProject(projectDir);
  const theirs = await engine.lint(projectDir);
  if (!ours.ok || !theirs.ok) {
    const lines = [
      ...ours.findings
        .filter((f) => f.severity === "error")
        .map((f) => `  ${f.file}:${f.line} ${f.rule}: ${f.message}`),
      ...theirs.findings
        .filter((f) => f.severity === "error")
        .map((f) => `  ${f.file ?? "-"} ${f.code}: ${f.message}`),
    ];
    throw new ProjectError(
      "lint-failed",
      `The generated project fails lint. This is a bug in MarketingAgent, not in your video.json:\n${lines.join("\n")}`,
    );
  }
}

export async function renderFilm(
  project: Project,
  services: Services,
  options: RenderFilmOptions,
): Promise<RenderFilmResult> {
  const started = Date.now();
  const runner = services.runner ?? run;
  const emit = services.onProgress ?? (() => undefined);
  const settings = modeSettings(options.mode, project.video, options.fps);
  const { aspect } = options;

  emit({ type: "stage", stage: "compile", aspect, mode: options.mode });
  const film = compileProject(project, aspect, settings);
  const segments = planSegments(film);
  const fingerprint = await services.engine.fingerprint();
  const cache = new ClipCache(project.paths.cache);
  const keyed = segments.map((segment) => ({ segment, key: clipKey(segment, fingerprint) }));
  const cachedFlags = await Promise.all(
    keyed.map(async ({ key }) => !options.force && (await cache.has(key))),
  );
  const dirty = keyed.filter((_, i) => !cachedFlags[i]);
  const compileMs = Date.now() - started;

  emit({
    type: "stage",
    stage: "plan",
    segments: segments.length,
    cached: segments.length - dirty.length,
    toRender: dirty.length,
    labels: dirty.map((d) => d.segment.label),
  });

  const work = join(project.paths.work, `${aspectDir(aspect)}-${options.mode}`);
  let renderMs = 0;
  let encodeMs = 0;
  if (dirty.length > 0) {
    const stitched = buildStitchedProject(
      film,
      dirty.map((d) => d.segment.spec),
    );
    const projectDir = join(work, "project");
    await rm(work, { recursive: true, force: true });
    await mkdir(projectDir, { recursive: true });
    await writeProject(projectDir, stitched.files);
    await lintGenerated(services.engine, projectDir);

    emit({
      type: "stage",
      stage: "render",
      frames: stitched.totalFrames,
      fps: settings.fps,
      size: film.canvas,
    });
    const renderStart = Date.now();
    const frames = await services.engine.renderFrames(projectDir, {
      outDir: join(work, "frames"),
      startSec: 0,
      endSec: stitched.totalFrames / settings.fps,
      fps: settings.fps,
      workers: options.workers,
      onProgress: services.onProgress,
    });
    renderMs = Date.now() - renderStart;

    const encodeStart = Date.now();
    for (const [i, { segment, key }] of dirty.entries()) {
      emit({
        type: "stage",
        stage: "encode",
        label: segment.label,
        index: i + 1,
        total: dirty.length,
      });
      const clip = join(work, `${key}.mp4`);
      await encodeClip(
        frames.dir,
        frames.firstIndex + (stitched.starts[i] ?? 0),
        segment.frames,
        settings.fps,
        clip,
        runner,
      );
      await cache.put(key, clip, {
        label: segment.label,
        frames: segment.frames,
        createdFor: fingerprint,
      });
    }
    encodeMs = Date.now() - encodeStart;
    await rm(work, { recursive: true, force: true });
  }

  emit({ type: "stage", stage: "assemble", clips: keyed.length });
  const assembleStart = Date.now();
  const output =
    options.output ??
    join(project.paths.renders, aspectDir(aspect), `${project.video.meta.id}-${options.mode}.mp4`);
  const mix = options.audio === false ? undefined : mixPath(project);
  await assembleVideo(
    {
      ...(mix ? { audio: { path: mix, durationSec: film.timing.duration } } : {}),
      clips: keyed.map(({ key }) => cache.path(key)),
      fps: settings.fps,
      crf: settings.crf,
      preset: settings.preset,
      output,
      workDir: join(project.paths.work, "assemble"),
    },
    runner,
  );
  const media = await probeMedia(output, runner);
  const assembleMs = Date.now() - assembleStart;

  const expectedFrames = film.timing.totalFrames;
  if (media.video?.frameCount !== undefined && media.video.frameCount !== expectedFrames) {
    throw new ProjectError(
      "compile-failed",
      `The assembled film has ${media.video.frameCount} frames but the timeline has ${expectedFrames}.`,
    );
  }
  emit({ type: "stage", stage: "done", output });

  return {
    aspect,
    mode: options.mode,
    output,
    media,
    fps: settings.fps,
    size: { width: film.canvas.width, height: film.canvas.height },
    totalFrames: expectedFrames,
    durationSec: film.timing.duration,
    segments: keyed.map(({ segment, key }, i) => ({
      label: segment.label,
      key,
      frames: segment.frames,
      cached: Boolean(cachedFlags[i]),
    })),
    rendered: dirty.length,
    reused: segments.length - dirty.length,
    diagnostics: film.diagnostics,
    ...(mix ? { audio: mix } : {}),
    timings: { compileMs, renderMs, encodeMs, assembleMs, totalMs: Date.now() - started },
  };
}

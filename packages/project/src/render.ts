import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { cpus, totalmem } from "node:os";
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
  recommendWorkers,
  run,
} from "@marketingagent/engine";
import { lintProject } from "@marketingagent/lint";
import { type Diagnostic, writeProject } from "@marketingagent/scenes";
import { type Aspect, hashOf, shortHash } from "@marketingagent/schema";
import { animaticGraph } from "./animatic.js";
import { ClipCache } from "./cache.js";
import { assembleVideo, encodeClip } from "./ffmpeg.js";
import { buildFinishGraph } from "./finish.js";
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
  /**
   * The most the clip cache may hold, in megabytes, checked after every render. The clips of the
   * film just made are never removed. Default 4096; MARKETINGAGENT_CACHE_MB overrides the default.
   */
  cacheLimitMB?: number | undefined;
  /** Where to write the film. Default: renders/<aspect>/<id>-<mode>.mp4 */
  output?: string | undefined;
  /** An animatic draws beats, hit flashes and scene names on the picture. Off when the pixels are to be measured. Default: true. */
  overlay?: boolean | undefined;
  /** Put the finished mix under the picture when there is one. Default: true. */
  audio?: boolean | undefined;
  /**
   * The master finishing pass: motion blur, depth of field, color grade, grain, vignette, and
   * the pack's lens and light effects. Default: on for master renders, off for drafts.
   */
  finish?: boolean | undefined;
  /** Set false to leave out motion blur in a master. It is most of a master's render time. Default true. */
  blur?: boolean | undefined;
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
  /** What the finishing pass applied, empty for a draft. */
  finish: string[];
  /** Sub-frames rendered beyond one per output frame, the cost of motion blur. */
  extraFrames: number;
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

/** Compiles the film for one aspect and mode, whatever its problems are. They are in `film.diagnostics`. */
export function compileProjectLoose(
  project: Project,
  aspect: Aspect,
  settings: ModeSettings,
  finish = false,
  platforms?: string[],
): CompiledFilm {
  if (!project.video.meta.aspects.includes(aspect)) {
    throw new ProjectError(
      "usage",
      `This video is not set up for ${aspect}. Its meta.aspects are ${project.video.meta.aspects.join(", ")}.`,
    );
  }
  return compileFilm({
    video: project.video,
    aspect,
    shortSide: settings.shortSide,
    fps: settings.fps,
    readAsset: project.readAsset,
    captions: loadCaptions(project, aspect),
    finish,
    ...(platforms ? { platforms } : {}),
  });
}

/** Compiles the film for one aspect and mode, refusing to go on when it has errors. */
export function compileProject(
  project: Project,
  aspect: Aspect,
  settings: ModeSettings,
  finish = false,
  platforms?: string[],
): CompiledFilm {
  const film = compileProjectLoose(project, aspect, settings, finish, platforms);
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

/**
 * Browser workers for one render. The engine alone would use one, which left a 4 core laptop
 * idle: a 30 s draft took 67 s with one worker and 28 s with four. Without an explicit count (or with
 * "auto") this uses what the machine can carry, leaving a core and about 1.5 GB per worker free.
 */
export function workerCount(options: Pick<RenderFilmOptions, "workers" | "mode">): number {
  if (typeof options.workers === "number") return options.workers;
  if (options.mode === "animatic") return Math.min(6, cpus().length);
  return recommendWorkers({ cores: cpus().length, totalMemBytes: totalmem() });
}

/** The clip cache size limit in bytes: the option, else MARKETINGAGENT_CACHE_MB, else 4 GB. */
export function cacheLimitBytes(optionMB?: number): number {
  const fromEnv = Number(process.env.MARKETINGAGENT_CACHE_MB);
  const mb =
    optionMB !== undefined && optionMB >= 0
      ? optionMB
      : Number.isFinite(fromEnv) && process.env.MARKETINGAGENT_CACHE_MB
        ? fromEnv
        : 4096;
  return Math.round(mb * 1024 * 1024);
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
  const finish = options.finish ?? (options.mode === "master" || options.mode === "master-4k");
  const film = compileProject(project, aspect, settings, finish);
  const segments = planSegments(film, { finish, blur: options.blur });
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
    await rm(work, { recursive: true, force: true });
    await mkdir(work, { recursive: true });
    // Segments with motion blur are rendered at several times the frame rate, so each frame rate
    // is its own render project. Most films have one or two groups.
    const groups = new Map<string, typeof dirty>();
    for (const item of dirty) {
      const spec = item.segment.spec;
      const id = `${spec.subframes ?? 1}x${spec.window ?? 1}`;
      groups.set(id, [...(groups.get(id) ?? []), item]);
    }
    let encoded = 0;
    for (const [id, group] of groups) {
      const first = group[0]?.segment.spec;
      // Frames captured per output frame: only those the shutter is open for, all of them averaged.
      const window = first?.window ?? 1;
      const rate = settings.fps * window;
      const stitched = buildStitchedProject(
        film,
        group.map((d) => d.segment.spec),
      );
      const projectDir = join(work, `project-${id}`);
      await mkdir(projectDir, { recursive: true });
      await writeProject(projectDir, stitched.files);
      await lintGenerated(services.engine, projectDir);

      emit({
        type: "stage",
        stage: "render",
        frames: stitched.totalFrames,
        fps: rate,
        size: film.canvas,
      });
      const renderStart = Date.now();
      const frames = await services.engine.renderFrames(projectDir, {
        outDir: join(work, `frames-${id}`),
        startSec: 0,
        endSec: stitched.totalFrames / rate,
        fps: rate,
        // An animatic is rendered alone and for speed: every core, since a browser worker costs far less than the wait.
        workers: workerCount(options),
        onProgress: services.onProgress,
      });
      renderMs += Date.now() - renderStart;

      const encodeStart = Date.now();
      const encodeOne = async (
        i: number,
        segment: (typeof group)[number]["segment"],
        key: string,
      ) => {
        encoded += 1;
        emit({
          type: "stage",
          stage: "encode",
          label: segment.label,
          index: encoded,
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
          { subframes: window, window },
        );
        // A clip that does not have exactly the frames the plan expects must never be cached.
        const made = await probeMedia(clip, runner);
        if (made.video?.frameCount !== undefined && made.video.frameCount !== segment.frames) {
          throw new ProjectError(
            "compile-failed",
            `The clip for ${segment.label} has ${made.video.frameCount} frames but ${segment.frames} were expected.`,
          );
        }
        await cache.put(key, clip, {
          label: segment.label,
          frames: segment.frames,
          createdFor: fingerprint,
        });
      };
      // Small clips encode side by side; a master clip already uses every core on its own.
      const lanes =
        options.mode === "animatic" || options.mode === "draft" ? Math.min(4, cpus().length) : 1;
      let next = 0;
      await Promise.all(
        Array.from({ length: lanes }, async () => {
          while (next < group.length) {
            const i = next;
            next += 1;
            const item = group[i];
            if (item) await encodeOne(i, item.segment, item.key);
          }
        }),
      );
      encodeMs += Date.now() - encodeStart;
    }
    // MARKETINGAGENT_KEEP_WORK=1 leaves the render project behind, to look at the generated files.
    if (process.env.MARKETINGAGENT_KEEP_WORK !== "1")
      await rm(work, { recursive: true, force: true });
  }

  // clips that were reused count as used now, so the size limit keeps what the current film needs
  await Promise.all(keyed.map(({ key }, i) => (cachedFlags[i] ? cache.touch(key) : undefined)));

  emit({ type: "stage", stage: "assemble", clips: keyed.length });
  const assembleStart = Date.now();
  const output =
    options.output ??
    join(project.paths.renders, aspectDir(aspect), `${project.video.meta.id}-${options.mode}.mp4`);
  const mix = options.audio === false ? undefined : mixPath(project);
  const graph = finish
    ? buildFinishGraph({
        pack: film.style,
        width: film.canvas.width,
        height: film.canvas.height,
        fps: settings.fps,
        seed: project.video.meta.seed,
      })
    : undefined;
  const assemble = (animatic: string | undefined) =>
    assembleVideo(
      {
        ...(graph ? { finish: { graph: graph.graph } } : {}),
        ...(animatic ? { finish: { graph: animatic } } : {}),
        ...(mix ? { audio: { path: mix, durationSec: film.timing.duration } } : {}),
        clips: keyed.map(({ key }) => cache.path(key)),
        fps: settings.fps,
        crf: settings.crf,
        preset: settings.preset,
        maxrateMbps: settings.maxrateMbps,
        output,
        workDir: join(project.paths.work, "assemble"),
      },
      runner,
    );
  if (options.mode === "animatic" && options.overlay !== false) {
    // beats, hit points and scene names on the picture; some FFmpeg builds cannot draw text
    await assemble(animaticGraph(film)).catch(() => assemble(animaticGraph(film, false)));
  } else {
    await assemble(undefined);
  }
  const media = await probeMedia(output, runner);
  const assembleMs = Date.now() - assembleStart;
  await cache.trim(cacheLimitBytes(options.cacheLimitMB), new Set(keyed.map(({ key }) => key)));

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
    finish: graph?.stages ?? [],
    extraFrames: segments.reduce(
      (sum, segment) => sum + segment.frames * ((segment.spec.window ?? 1) - 1),
      0,
    ),
    timings: { compileMs, renderMs, encodeMs, assembleMs, totalMs: Date.now() - started },
  };
}

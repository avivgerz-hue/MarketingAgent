import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMotion,
  buildStitchedProject,
  type CompiledFilm,
  planSegments,
  type SegmentSpec,
  transitionRefs,
} from "@marketingagent/compiler";
import { type AuditFinding, type AuditReport, run } from "@marketingagent/engine";
import { writeProject } from "@marketingagent/scenes";
import type { Aspect } from "@marketingagent/schema";
import { finishStill, makeSheet } from "./ffmpeg.js";
import { buildFinishGraph } from "./finish.js";
import { type ModeSettings, modeSettings, type RenderMode } from "./modes.js";
import { type Project, ProjectError } from "./project.js";
import { aspectDir, compileProject, lintGenerated, type Services } from "./render.js";

/** The one frame segment that shows what is on screen at a film frame. */
export function specAtFrame(film: CompiledFilm, frame: number): SegmentSpec {
  if (!Number.isInteger(frame) || frame < 0 || frame >= film.timing.totalFrames) {
    throw new ProjectError(
      "usage",
      `There is no frame at ${(frame / film.fps).toFixed(2)} s. The film is ${film.timing.duration.toFixed(2)} s long.`,
    );
  }
  for (const ref of transitionRefs(film)) {
    if (frame >= ref.filmStart && frame < ref.filmStart + ref.frames) {
      return {
        kind: "transition",
        index: ref.index,
        fromFrame: frame - ref.filmStart,
        frames: 1,
        filmStart: frame,
        subframes: 1,
        window: 1,
      };
    }
  }
  const scene = film.scenes.find((s) => frame >= s.timing.startFrame && frame < s.timing.endFrame);
  if (!scene) throw new ProjectError("usage", `No scene is on screen at frame ${frame}.`);
  return {
    kind: "body",
    scene: scene.index,
    fromFrame: frame - scene.timing.startFrame,
    frames: 1,
    filmStart: frame,
    subframes: 1,
    window: 1,
  };
}

export interface StillRequest {
  aspect: Aspect;
  mode: RenderMode;
  atSec: number;
  output?: string | undefined;
  fps?: number | undefined;
  /** Apply the master finishing pass to the frame. Default: on for master, off for draft. */
  finish?: boolean | undefined;
}

export interface StillOutput {
  output: string;
  atSec: number;
  frame: number;
  aspect: Aspect;
  size: { width: number; height: number };
}

async function prepare(
  project: Project,
  services: Services,
  aspect: Aspect,
  settings: ModeSettings,
  specs: SegmentSpec[],
  tag: string,
  film: CompiledFilm,
) {
  const dir = join(project.paths.work, `${aspectDir(aspect)}-${settings.mode}-${tag}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, "project"), { recursive: true });
  const stitched = buildStitchedProject(film, specs);
  await writeProject(join(dir, "project"), stitched.files);
  await lintGenerated(services.engine, join(dir, "project"));
  return { dir, projectDir: join(dir, "project"), stitched };
}

/** One frame of the film at a time, as a PNG. It is the frame the video has at that moment. */
export async function renderStillAt(
  project: Project,
  services: Services,
  request: StillRequest,
): Promise<StillOutput> {
  const settings = modeSettings(request.mode, project.video, request.fps);
  const finish = request.finish ?? (request.mode === "master" || request.mode === "master-4k");
  const film = compileProject(project, request.aspect, settings, finish);
  const frame = Math.round(request.atSec * settings.fps + 1e-9);
  const spec = specAtFrame(film, frame);
  const { dir, projectDir } = await prepare(
    project,
    services,
    request.aspect,
    settings,
    [spec],
    "still",
    film,
  );
  const output = resolve(
    request.output ??
      join(
        project.paths.renders,
        aspectDir(request.aspect),
        `${project.video.meta.id}-${request.mode}-${frame}.png`,
      ),
  );
  try {
    await services.engine.renderStill(projectDir, {
      atSec: 0,
      fps: settings.fps,
      output,
      onProgress: services.onProgress,
    });
    if (finish) {
      const graph = buildFinishGraph({
        pack: film.style,
        width: film.canvas.width,
        height: film.canvas.height,
        fps: settings.fps,
        seed: project.video.meta.seed,
        startSec: frame / settings.fps,
        pixelFormat: "rgb24",
      });
      if (graph) await finishStill(output, graph.graph, services.runner ?? run);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return {
    output,
    atSec: frame / settings.fps,
    frame,
    aspect: request.aspect,
    size: { width: film.canvas.width, height: film.canvas.height },
  };
}

export interface SheetRequest {
  aspect: Aspect;
  mode?: RenderMode | undefined;
  /** Film times to show. Default: one frame per scene once it has settled, plus the middle of every transition. */
  at?: number[] | undefined;
  output?: string | undefined;
}

export interface SheetTile {
  label: string;
  atSec: number;
}

export interface SheetOutput {
  output: string;
  aspect: Aspect;
  tiles: SheetTile[];
}

function defaultSamples(film: CompiledFilm): { spec: SegmentSpec; label: string; atSec: number }[] {
  const samples: { spec: SegmentSpec; label: string; atSec: number }[] = [];
  for (const scene of film.scenes) {
    const local = Math.min(
      scene.timing.frames - 1,
      Math.max(0, Math.round(scene.highlights.settled * film.fps)),
    );
    samples.push({
      spec: {
        kind: "body",
        scene: scene.index,
        fromFrame: local,
        frames: 1,
        filmStart: scene.timing.startFrame + local,
        subframes: 1,
        window: 1,
      },
      label: scene.id,
      atSec: (scene.timing.startFrame + local) / film.fps,
    });
  }
  for (const ref of transitionRefs(film)) {
    const mid = Math.floor(ref.frames / 2);
    samples.push({
      spec: {
        kind: "transition",
        index: ref.index,
        fromFrame: mid,
        frames: 1,
        filmStart: ref.filmStart + mid,
        subframes: 1,
        window: 1,
      },
      label: `${ref.from.id} > ${ref.to.id} (${ref.type})`,
      atSec: (ref.filmStart + mid) / film.fps,
    });
  }
  return samples.sort((a, b) => a.atSec - b.atSec);
}

/** A contact sheet to look at: the settled frame of every scene and the middle of every transition. */
export async function renderSheet(
  project: Project,
  services: Services,
  request: SheetRequest,
): Promise<SheetOutput> {
  const mode = request.mode ?? "draft";
  const settings = modeSettings(mode, project.video);
  const film = compileProject(project, request.aspect, settings);
  const samples = request.at
    ? request.at.map((t) => {
        const frame = Math.round(t * film.fps + 1e-9);
        return {
          spec: specAtFrame(film, frame),
          label: `${t.toFixed(2)} s`,
          atSec: frame / film.fps,
        };
      })
    : defaultSamples(film);
  const { dir, projectDir, stitched } = await prepare(
    project,
    services,
    request.aspect,
    settings,
    samples.map((s) => s.spec),
    "sheet",
    film,
  );
  const output = resolve(
    request.output ??
      join(project.paths.renders, aspectDir(request.aspect), `${project.video.meta.id}-sheet.png`),
  );
  try {
    const frames = await services.engine.renderFrames(projectDir, {
      outDir: join(dir, "frames"),
      startSec: 0,
      endSec: stitched.totalFrames / settings.fps,
      fps: settings.fps,
      onProgress: services.onProgress,
    });
    const tiles = samples.map((sample, i) => ({
      file: join(
        frames.dir,
        `frame_${String(frames.firstIndex + (stitched.starts[i] ?? 0)).padStart(6, "0")}.png`,
      ),
      label: `${sample.label}  ${sample.atSec.toFixed(2)}s`.trim(),
    }));
    const columns = request.aspect === "9:16" ? 4 : 3;
    const tileWidth = request.aspect === "9:16" ? 270 : request.aspect === "1:1" ? 400 : 480;
    const runner = services.runner ?? run;
    try {
      await makeSheet(
        tiles,
        output,
        columns,
        tileWidth,
        fileURLToPath(
          new URL("../../../styles/fonts/inter/inter-latin-600-normal.woff2", import.meta.url),
        ),
        runner,
      );
    } catch {
      // Some FFmpeg builds cannot draw text. A sheet without labels is still worth having.
      await makeSheet(
        tiles.map((t) => ({ ...t, label: "" })),
        output,
        columns,
        tileWidth,
        "",
        runner,
      ).catch(async () => {
        throw new ProjectError(
          "compile-failed",
          "Could not build the contact sheet with this FFmpeg.",
        );
      });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return {
    output,
    aspect: request.aspect,
    tiles: samples.map((s) => ({ label: s.label, atSec: s.atSec })),
  };
}

export interface FrameFilesRequest {
  aspect: Aspect;
  mode?: RenderMode | undefined;
  /** Film frame numbers (at the mode's frame rate). */
  frames: number[];
  /** A frame past the end of the film shows its last frame, instead of being refused. For callers that plan on the film's own frame rate and render at the mode's. */
  clamp?: boolean | undefined;
}

export interface FrameFiles {
  /** Lossless PNG for each requested frame. */
  files: Map<number, string>;
  size: { width: number; height: number };
  fps: number;
  cleanup(): Promise<void>;
}

/** Lossless frames at chosen moments of the film, rendered once. The caller removes them with `cleanup`. */
export async function renderFrameFiles(
  project: Project,
  services: Services,
  request: FrameFilesRequest,
): Promise<FrameFiles> {
  const mode = request.mode ?? "draft";
  const settings = modeSettings(mode, project.video);
  const film = compileProject(project, request.aspect, settings);
  const last = film.timing.totalFrames - 1;
  const asked = request.clamp
    ? request.frames.map((f) => Math.max(0, Math.min(f, last)))
    : request.frames;
  const wanted = [...new Set(asked)].sort((a, b) => a - b);
  const specs = wanted.map((frame) => specAtFrame(film, frame));
  const { dir, projectDir, stitched } = await prepare(
    project,
    services,
    request.aspect,
    settings,
    specs,
    "frames",
    film,
  );
  const frames = await services.engine.renderFrames(projectDir, {
    outDir: join(dir, "frames"),
    startSec: 0,
    endSec: stitched.totalFrames / settings.fps,
    fps: settings.fps,
    onProgress: services.onProgress,
  });
  const files = new Map<number, string>();
  wanted.forEach((frame, i) => {
    files.set(
      frame,
      join(
        frames.dir,
        `frame_${String(frames.firstIndex + (stitched.starts[i] ?? 0)).padStart(6, "0")}.png`,
      ),
    );
  });
  if (request.clamp) {
    for (const frame of request.frames) {
      const made = files.get(Math.max(0, Math.min(frame, last)));
      if (made !== undefined) files.set(frame, made);
    }
  }
  return {
    files,
    size: { width: film.canvas.width, height: film.canvas.height },
    fps: settings.fps,
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

export interface AuditRequest {
  aspect: Aspect;
  mode?: RenderMode | undefined;
}

/**
 * Runs the whole film in a real browser and asks it for layout overflow, runtime errors and text
 * contrast at the moments that matter: each scene once settled and the middle of each transition.
 */
/**
 * A caption cue that has not started yet waits below its mask, out of sight, but the browser audit
 * still measures its words and reports them outside the platform safe zone. A caption word is only
 * a finding while its own cue is on screen.
 */
export function dropWaitingCaptionWords<T extends AuditReport>(report: T, film: CompiledFilm): T {
  const cues = film.captionCues ?? [];
  if (cues.length === 0) return report;
  const waiting = (f: AuditFinding): boolean => {
    if (f.code !== "outside_safe_zone" || f.timeSec === undefined) return false;
    const word = /<span> "([^"]+)"/.exec(f.message)?.[1];
    if (word === undefined) return false;
    const has = (c: (typeof cues)[number]) => c.lines.flat().some((w) => w.text === word);
    if (!cues.some(has)) return false;
    const t = f.timeSec;
    return !cues.some((c) => has(c) && c.start - 0.1 <= t && t <= c.end);
  };
  const errors = report.errors.filter((f) => !waiting(f));
  const warnings = report.warnings.filter((f) => !waiting(f));
  return { ...report, errors, warnings, ok: errors.length === 0 };
}

/**
 * A word that waits below or above its line's mask, or has already left through it, is still
 * measured by the browser audit and can land outside the safe zone. It is a finding only while its
 * layer is fully in: at that moment the word is really on screen. This reads the layers' own
 * entrance and exit times, so it also covers words of layers that arrive later in the scene.
 */
export function dropHiddenWords<T extends AuditReport>(report: T, film: CompiledFilm): T {
  const motion = buildMotion(film);
  const norm = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const hidden = (f: AuditFinding): boolean => {
    if (f.code !== "outside_safe_zone" || f.timeSec === undefined) return false;
    const word = /<span> "([^"]+)"/.exec(f.message)?.[1];
    if (word === undefined) return false;
    const t = f.timeSec;
    const scene = motion.scenes.find((s) => t >= s.start && t < s.end);
    if (!scene) return false;
    const wanted = norm(word);
    const owners = scene.layers.filter((l) =>
      l.text?.value.split(/\s+/).some((w) => norm(w) === wanted),
    );
    if (owners.length === 0) return false;
    // It is hidden when every layer that holds the word is still entering or already leaving.
    return owners.every((l) => {
      const local = t - scene.start;
      const entering = l.animations.some((a) => a.slot === "in" && local < a.finish - 1e-3);
      const leaving = l.animations.some((a) => a.slot === "out" && local > a.at + 1e-3);
      return entering || leaving;
    });
  };
  const errors = report.errors.filter((f) => !hidden(f));
  const warnings = report.warnings.filter((f) => !hidden(f));
  return { ...report, errors, warnings, ok: errors.length === 0 };
}

export async function auditFilm(project: Project, services: Services, request: AuditRequest) {
  const settings = modeSettings(request.mode ?? "master", project.video);
  const film = compileProject(project, request.aspect, settings);
  const specs = planSegments(film).map((segment) => segment.spec);
  const { dir, projectDir } = await prepare(
    project,
    services,
    request.aspect,
    settings,
    specs,
    "audit",
    film,
  );
  try {
    // Scenes at rest. Mid transition frames show two scenes at once, which a layout or contrast
    // audit would only misread. The stitched project plays segments in film order, so film
    // times are its times.
    const times = film.scenes.map((scene) =>
      Number(
        (
          scene.timing.start +
          Math.min(scene.highlights.settled, scene.timing.duration - 1 / film.fps)
        ).toFixed(3),
      ),
    );
    return dropHiddenWords(
      dropWaitingCaptionWords(await services.engine.audit(projectDir, times), film),
      film,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

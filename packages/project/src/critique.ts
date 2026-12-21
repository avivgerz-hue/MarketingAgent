import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMotion,
  type CompiledFilm,
  hasErrors,
  type MotionFilm,
  sfxEvents,
} from "@marketingagent/compiler";
import {
  type AttentionCell,
  type AudioDeep,
  type AudioMetrics,
  attentionPage,
  ChartRenderer,
  countBySeverity,
  decodeGray,
  decodeImage,
  decodeRgbFrames,
  ENERGY_SHAPES,
  type EnergyTarget,
  type EvalMetrics,
  type Finding,
  focalLayer,
  frameAt,
  graphHtml,
  indexOf,
  lintAudio,
  lintAudioDeep,
  lintLogos,
  lintMotion,
  lintStills,
  lintStructure,
  lintTemporal,
  lintTiming,
  maScore,
  measureAudio,
  motionMetrics,
  type PaceStandard,
  type Reading,
  RUBRIC,
  type RubricTemplate,
  readingsOf,
  regionOf,
  round,
  rubricTemplate,
  type StillSample,
  settledWindow,
  shimmerFinding,
  shimmerResidual,
  stillTimes,
  stripPage,
  temporalSeries,
  timelineHtml,
} from "@marketingagent/critique";
import { run } from "@marketingagent/engine";
import { type Diagnostic, loadGenre } from "@marketingagent/scenes";
import type { Aspect } from "@marketingagent/schema";
import { inspectAudio, loudnessPerSecond, measureAudioDeep, mixLevel } from "./audio.js";
import { modeSettings } from "./modes.js";
import { renderFrameFiles, renderSheet } from "./probe.js";
import { type Project, ProjectError } from "./project.js";
import { aspectDir, compileProjectLoose, renderFilm, type Services } from "./render.js";

export interface CritiqueRequest {
  aspect: Aspect;
  /** Only draw the strip, graph and attention tiles of this scene. Measurements cover the whole film. */
  scene?: string | undefined;
  /** Where to write. Default: critique/ in the project (critique/<aspect>/ with several aspects). */
  outDir?: string | undefined;
  /** Skip the render and everything that needs pictures. */
  render?: boolean | undefined;
  /** Platforms for 9:16 safe zone checks. */
  platforms?: string[] | undefined;
  /** The size of the preview render: draft (540p, default) or animatic (270p, much faster). */
  mode?: "draft" | "animatic" | undefined;
  /** Draw the pictures (graphs, strips, attention, timeline, sheet, audio). Default true. Off for evals. */
  images?: boolean | undefined;
}

export interface CritiqueResult {
  version: 1;
  film: string;
  aspect: Aspect;
  pass: boolean;
  summary: { errors: number; warnings: number; info: number };
  findings: Finding[];
  maScore: number;
  /** Masking, hit sync, density and how the music ends, when there is a mix. */
  audioDeep?: AudioDeep | undefined;
  metrics: EvalMetrics & {
    duration: number;
    scenes: number;
    minContrastLayer?: string | undefined;
    audio: AudioMetrics;
    stillSeconds: number;
    peakAttention?: number | undefined;
  };
  images: Record<string, string | Record<string, string>>;
  scenes: { id: string; start: number; end: number; focal: string | null; stripFrames: number[] }[];
  stages: Record<string, "done" | "skipped" | string>;
  /** The score and rubric of the critique this one replaced, so a change can be compared. */
  previous?:
    | { maScore: number; rubricAverage: number | null; scores: RubricTemplate["scores"] }
    | undefined;
  rubric: ReturnType<typeof rubricTemplate> & {
    dimensions: {
      id: string;
      name: string;
      question: string;
      evidence: string[];
      anchors: Record<string, string>;
    }[];
  };
  outDir: string;
  timingsMs: Record<string, number>;
}

const FONT = fileURLToPath(
  new URL("../../../styles/fonts/inter/inter-latin-500-normal.woff2", import.meta.url),
);

// A vertical short may end on a loop that sets up the first frame again, so it is not held to a CTA.
const NEEDS_CTA = new Set(["product-launch", "app-demo"]);

function toFinding(d: Diagnostic, motion: MotionFilm): Finding {
  const scene = motion.scenes.find((s) => s.id === d.scene);
  const message =
    d.scene && !d.message.includes(d.scene) ? `In scene "${d.scene}": ${d.message}` : d.message;
  return {
    rule: d.code,
    source: "compile",
    severity: d.severity,
    scene: d.scene,
    layer: d.layer,
    ...(scene
      ? { frame: Math.round(scene.start * motion.masterFps), timeSec: round(scene.start) }
      : {}),
    message,
    fix: d.fix ?? "See the message.",
  };
}

function energyTargetOf(
  project: Project,
  genre: string | undefined,
  hasMusic: boolean,
): EnergyTarget {
  // The energy curve is the music's. A silent film has no target to follow.
  if (!hasMusic) return undefined;
  const own = (project.video.audio?.music as { energy?: unknown } | undefined)?.energy;
  if (Array.isArray(own) && own.length > 0) return own as [number, number][];
  if (typeof own === "string" && own in ENERGY_SHAPES) return own;
  if (genre) {
    try {
      const preset = loadGenre(genre).music.energy;
      if (preset in ENERGY_SHAPES) return preset;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function readJson<T>(file: string): T | undefined {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Looks at a film the way a post production house does: measures the motion from the animation
 * plans, renders a draft and measures the pixels, draws the pictures an agent can read (contact
 * sheet, onion skin strips, motion graphs, attention maps, a whole film timeline, the audio), and
 * writes everything to critique.json with a rubric to fill in.
 */
export async function critiqueFilm(
  project: Project,
  services: Services,
  request: CritiqueRequest,
): Promise<CritiqueResult> {
  const started = Date.now();
  const timings: Record<string, number> = {};
  const stages: CritiqueResult["stages"] = {};
  const lap = (name: string, since: number) => {
    timings[name] = Date.now() - since;
  };
  const runner = services.runner ?? run;
  const { aspect } = request;
  const out = resolve(request.outDir ?? join(project.paths.root, "critique"));
  await mkdir(out, { recursive: true });
  const workDir = join(project.paths.work, `critique-${aspectDir(aspect)}`);
  await rm(workDir, { recursive: true, force: true });
  await mkdir(workDir, { recursive: true });

  // 1. compile, whatever its problems, and read the motion without rendering
  let t0 = Date.now();
  // Draft size, the film's own frame rate: pictures are cheap, but every rule about frames and
  // beats must answer the way the master would.
  const previewMode = request.mode ?? "draft";
  const draftSettings = modeSettings(previewMode, project.video);
  const settings = { ...draftSettings, fps: project.video.meta.fps };
  const platforms =
    request.platforms ??
    (aspect === "9:16" && project.video.meta.genre === "vertical-short"
      ? ["tiktok", "reels", "shorts"]
      : []);
  const film: CompiledFilm = compileProjectLoose(project, aspect, settings, false, platforms);
  const root = project.paths.root;
  const grid = readJson<{ sections?: { label: string; start: number; end: number }[] }>(
    join(root, "audio", "music.grid.json"),
  );
  const motion = buildMotion(film, {
    sections: (grid?.sections ?? []).map((s) => ({ name: s.label, start: s.start, end: s.end })),
  });
  await writeFile(join(out, "motion.json"), `${JSON.stringify(motion, null, 1)}\n`);
  lap("motion", t0);

  const genreId = project.video.meta.genre;
  let pace: PaceStandard | undefined;
  let hookOptional = false;
  let minSceneSeconds: number | undefined;
  if (genreId) {
    const playbook = loadGenre(genreId);
    pace = {
      cutsOnBeat: playbook.pacing.cutsOnBeat,
      deadAirSeconds: playbook.pacing.deadAirSeconds,
      wordsPerSecond: playbook.pacing.wordsPerSecond,
      hookWindowSeconds: playbook.hookWindowSeconds,
      freshSeconds: playbook.pacing.freshSeconds,
    };
    hookOptional = genreId === "logo-sting";
    minSceneSeconds = Math.min(...playbook.beats.map((b) => b.seconds[0]));
  }
  const hasMusic =
    existsSync(join(root, "audio", "music.grid.json")) ||
    motion.markers.beats.length > 1 ||
    project.video.audio?.music !== undefined;
  const energyTarget = energyTargetOf(project, genreId, hasMusic);

  // 2. lint what can be read from the plans
  const findings: Finding[] = [
    ...film.diagnostics.map((d) => toFinding(d, motion)),
    ...lintMotion(motion, { pace, energyTarget, hasMusic }),
    ...lintStructure(film, motion, {
      feedHook: genreId === "vertical-short" || genreId === "product-launch",
      hookWindowSeconds: pace?.hookWindowSeconds,
      needsCta: genreId ? NEEDS_CTA.has(genreId) : undefined,
      hookOptional,
      minSceneSeconds,
    }),
    ...lintLogos(motion),
  ];
  const readings: Reading[] = readingsOf(motion);

  // 3. the sound
  t0 = Date.now();
  let audio: AudioMetrics = { present: false, targetLufs: -14, silentGaps: [] };
  let deep: AudioDeep | undefined;
  let loudness: number[] = [];
  try {
    audio = await measureAudio(root, { words: project.video.markers?.words, runner });
    findings.push(
      ...lintAudio(audio, {
        duration: motion.duration,
        fps: motion.masterFps,
        speechStart: project.video.markers?.words?.[0]?.start,
      }),
    );
    if (audio.present) {
      loudness = await loudnessPerSecond(join(root, "audio", "mix.wav"), services).catch(() => []);
      deep = await measureAudioDeep(project, services, motion.duration).catch(() => undefined);
      if (deep)
        findings.push(
          ...lintAudioDeep(deep, audio, { duration: motion.duration, fps: motion.masterFps }),
        );
    }
    stages.audio = audio.present ? "done" : "skipped (no audio/mix.wav)";
  } catch (error) {
    stages.audio = `failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  lap("audio", t0);

  // 3b. the genre's timing rules, on the finished mix
  if (genreId) {
    const timing = loadGenre(genreId).timing;
    if (timing) {
      const mixFile = join(root, "audio", "mix.wav");
      const level = await mixLevel(mixFile, services).catch(() => undefined);
      const planFile = join(root, "audio", "sfx.plan.json");
      const stung = existsSync(planFile)
        ? new Set(
            (
              JSON.parse(await readFile(planFile, "utf8")) as { placed?: { ref: string }[] }
            ).placed?.map((p) => p.ref) ?? [],
          )
        : undefined;
      const wordsFile = join(root, "audio", "voice.words.json");
      const lines = existsSync(wordsFile)
        ? (
            JSON.parse(await readFile(wordsFile, "utf8")) as {
              lines?: { id: string; start: number; end: number }[];
            }
          ).lines
        : undefined;
      findings.push(
        ...lintTiming({
          timing,
          fps: motion.masterFps,
          duration: motion.duration,
          hits: project.video.markers?.hits ?? {},
          words: project.video.markers?.words ?? [],
          lines,
          cuts: motion.scenes
            .slice(1)
            .filter((s, i) => s.start >= (motion.scenes[i]?.end ?? 0) - 1e-3)
            .map((s) => ({ time: s.start, to: s.id })),
          stung,
          level,
        }),
      );
    }
  }

  const mm = motionMetrics(motion, energyTarget, pace, readings);
  const wanted = (id: string) => request.scene === undefined || request.scene === id;
  if (request.scene && !motion.scenes.some((s) => s.id === request.scene)) {
    throw new ProjectError(
      "usage",
      `There is no scene "${request.scene}". Scenes: ${motion.scenes.map((s) => s.id).join(", ")}.`,
    );
  }
  const images: CritiqueResult["images"] = {};
  const stripFramesOf = new Map<string, number[]>();
  let minContrast: number | null = null;
  let minContrastLayer: string | undefined;
  let peakAttention: number | undefined;

  const draw = request.images !== false;
  const charts = new ChartRenderer(join(workDir, "charts"), FONT);
  try {
    // 4. graphs need no render
    t0 = Date.now();
    const graphs: Record<string, string> = {};
    for (const scene of motion.scenes.filter((s) => draw && wanted(s.id))) {
      const g = graphHtml(motion, scene);
      const file = join(out, "graphs", `${scene.id}.png`);
      await charts.shoot(`graph-${scene.id}`, g.html, { width: g.width, height: g.height }, file);
      graphs[scene.id] = relative(out, file);
    }
    if (draw) {
      images.graphs = graphs;
      stages.graphs = "done";
    }
    lap("graphs", t0);

    // 5. pixels
    const renderOk = request.render !== false && !hasErrors(film.diagnostics);
    let videoFile: string | undefined;
    let renderedFrames = Number.POSITIVE_INFINITY;
    if (renderOk) {
      t0 = Date.now();
      try {
        const rendered = await renderFilm(project, services, {
          aspect,
          mode: previewMode,
          audio: audio.present,
          finish: false,
          overlay: false,
        });
        videoFile = rendered.output;
        renderedFrames = rendered.totalFrames;
        lap("render", t0);
        timings.renderSecPerFilmSec = round(
          rendered.timings.renderMs / 1000 / Math.max(1, motion.duration),
        );
        stages.render = "done";
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        stages.render = `failed: ${message}`;
        findings.push({
          rule: "render-failed",
          source: "pixel",
          severity: "error",
          message: `The draft render failed: ${message.split("\n")[0]}`,
          fix: "Run `render --draft` to see the full message, fix it, then critique again.",
        });
      }
    } else {
      stages.render =
        request.render === false ? "skipped (--no-render)" : "skipped (the film has errors)";
    }

    if (videoFile) {
      const fps = draftSettings.fps;
      // the film is planned at its own frame rate and drawn at the mode's, so the last frame is the smaller of the two
      const maxFrame = Math.min(Math.floor(motion.duration * fps) - 1, renderedFrames - 1);
      // 5a. over time
      t0 = Date.now();
      const gray = await decodeGray(videoFile, {
        width: 240,
        workDir: join(workDir, "gray"),
        runner,
      });
      const series = temporalSeries(gray, fps);
      findings.push(...lintTemporal(series, { motion, deadAirSeconds: pace?.deadAirSeconds ?? 3 }));
      lap("temporal", t0);

      // 5b. attention maps
      t0 = Date.now();
      const cells: AttentionCell[] = [];
      const gw = gray.width;
      const gh = gray.height;
      const heatRaw: {
        scene: (typeof motion.scenes)[number];
        second: number;
        heat: Float32Array;
        mid: number;
      }[] = [];
      for (const scene of motion.scenes.filter((s) => draw && wanted(s.id))) {
        for (let sec = 0; sec < Math.ceil(scene.duration); sec += 1) {
          const a = Math.max(1, Math.round((scene.start + sec) * fps));
          const b = Math.min(
            gray.count - 1,
            Math.round((scene.start + Math.min(scene.duration, sec + 1)) * fps) - 1,
          );
          if (b < a) continue;
          const heat = new Float32Array(gw * gh);
          for (let f = a; f <= b; f += 1) {
            const cur = frameAt(gray, f).data;
            const prev = frameAt(gray, f - 1).data;
            for (let i = 0; i < gw * gh; i += 1) {
              heat[i] =
                (heat[i] as number) + Math.abs((cur[i] as number) - (prev[i] as number)) / 255;
            }
          }
          // a small blur so a moving edge becomes a blob the eye would follow
          const blurred = new Float32Array(gw * gh);
          for (let y = 0; y < gh; y += 1) {
            for (let x = 0; x < gw; x += 1) {
              let s = 0;
              let c = 0;
              for (let dy = -3; dy <= 3; dy += 1) {
                for (let dx = -3; dx <= 3; dx += 1) {
                  const yy = y + dy;
                  const xx = x + dx;
                  if (yy < 0 || xx < 0 || yy >= gh || xx >= gw) continue;
                  s += heat[yy * gw + xx] as number;
                  c += 1;
                }
              }
              blurred[y * gw + x] = s / c;
            }
          }
          heatRaw.push({
            scene,
            second: sec,
            heat: blurred,
            mid: Math.min(maxFrame, Math.round((a + b) / 2)),
          });
        }
      }
      const peakAll = Math.max(1e-6, ...heatRaw.map((h) => Math.max(...h.heat)));
      peakAttention = peakAll;
      for (const h of heatRaw) {
        const focal = focalLayer(h.scene);
        const rect = focal
          ? {
              x: focal.ink.x / motion.canvas.width,
              y: focal.ink.y / motion.canvas.height,
              w: focal.ink.w / motion.canvas.width,
              h: focal.ink.h / motion.canvas.height,
              name: focal.id,
            }
          : undefined;
        let inside = 0;
        let total = 0;
        for (let y = 0; y < gh; y += 1) {
          for (let x = 0; x < gw; x += 1) {
            const v = h.heat[y * gw + x] as number;
            total += v;
            if (
              rect &&
              x / gw >= rect.x - 0.06 &&
              x / gw <= rect.x + rect.w + 0.06 &&
              y / gh >= rect.y - 0.08 &&
              y / gh <= rect.y + rect.h + 0.08
            ) {
              inside += v;
            }
          }
        }
        const bytes = new Uint8Array(gw * gh);
        let peak = 0;
        for (let i = 0; i < bytes.length; i += 1) {
          const v = (h.heat[i] as number) / peakAll;
          peak = Math.max(peak, v);
          bytes[i] = Math.round(Math.min(1, v) * 255);
        }
        cells.push({
          scene: h.scene.id,
          label: `${h.scene.id}  ${(h.scene.start + h.second).toFixed(0)} s  (f${Math.round((h.scene.start + h.second) * motion.masterFps)})`,
          base: Buffer.from(frameAt(gray, h.mid).data).toString("base64"),
          heat: Buffer.from(bytes).toString("base64"),
          ...(rect ? { focus: rect } : {}),
          ...(total > 0 && rect ? { focusShare: inside / total } : {}),
          peak,
        });
      }
      if (draw && cells.length > 0) {
        const page = attentionPage(cells, { width: gw, height: gh });
        const file = join(out, "attention.png");
        await charts.shoot("attention", page.body, page.size, file, page.script);
        images.attention = relative(out, file);
        stages.attention = "done";
      }
      lap("attention", t0);

      // 5c. photographs of the settled moments, then their pixels
      t0 = Date.now();
      const samples: { scene: (typeof motion.scenes)[number]; at: number; frame: number }[] = [];
      for (const scene of motion.scenes) {
        for (const at of stillTimes(scene)) {
          const lo = Math.round(scene.start * fps);
          const hi = Math.max(lo, Math.round((scene.start + scene.duration) * fps) - 1);
          const frame = Math.min(
            hi,
            Math.min(maxFrame, Math.max(lo, Math.floor((scene.start + at) * fps + 1e-6))),
          );
          samples.push({ scene, at, frame });
        }
      }
      const stills = await renderFrameFiles(project, services, {
        aspect,
        mode: previewMode,
        frames: samples.map((s) => s.frame),
        clamp: true,
      });
      try {
        const loaded: StillSample[] = [];
        for (const s of samples) {
          const file = stills.files.get(s.frame);
          if (!file) continue;
          loaded.push({
            scene: s.scene,
            at: s.at,
            image: await decodeImage(file, { workDir: join(workDir, "stills"), runner }),
          });
        }
        const grainHides = (film.style.finish.grain ?? 0) >= 0.03;
        const result = lintStills(loaded, { motion, platforms, grainHidesBanding: grainHides });
        findings.push(...result.findings);
        const lowest = [...result.measurements.contrast].sort((a, b) => a.ratio - b.ratio)[0];
        if (lowest) {
          minContrast = lowest.ratio;
          minContrastLayer = `${lowest.scene}/${lowest.layer}`;
        }
      } finally {
        await stills.cleanup();
      }
      lap("stills", t0);

      // 5d. shimmer: follow the ink of each scene's main text across 24 consecutive frames
      t0 = Date.now();
      const windows: {
        scene: (typeof motion.scenes)[number];
        layer: (typeof motion.scenes)[number]["layers"][number];
        at: number;
        first: number;
      }[] = [];
      for (const scene of motion.scenes) {
        const texts = scene.layers
          .filter((l) => l.text && !l.background && !l.fixed)
          .map((l) => ({ l, w: settledWindow(l) }))
          .map(({ l, w }) => {
            // The window ends where the transition out begins: a scene that is leaving is not drifting slowly.
            const leaving = motion.transitions.find((t) => t.from === scene.id);
            const limit = scene.duration - (leaving ? leaving.end - leaving.start : 0) - 0.1;
            return { l, w: [w[0], Math.min(w[1], limit)] as [number, number] };
          })
          // A word that lights up and lifts as the line lands is motion on purpose, not a drift:
          // the measurement starts once it has finished.
          .map(({ l, w }) => {
            const lit = l.animations
              .filter((a) => a.slot === "during" && !a.ambient && a.at < w[0] + 0.5)
              .map((a) => a.finish);
            return { l, w: [Math.max(w[0], ...lit), w[1]] as [number, number] };
          })
          .filter(({ w }) => w[1] - w[0] >= 2.0)
          .sort((a, b) => (b.l.text?.sizePx ?? 0) - (a.l.text?.sizePx ?? 0));
        // The first text whose neighbourhood is quiet for the whole window: nothing else may be
        // moving over it, or the measurement would follow that instead of the letters.
        const pick = texts.find(({ l, w }) => {
          const a = w[0] + 0.2;
          const b = a + 24 / fps;
          return !scene.layers.some(
            (o) =>
              o.id !== l.id &&
              !o.background &&
              o.animations.some(
                (an) =>
                  !an.ambient &&
                  an.starts.some((st) => st < b && st + an.duration > a) &&
                  o.ink.x < l.ink.x + l.ink.w + 20 &&
                  o.ink.x + o.ink.w > l.ink.x - 20 &&
                  o.ink.y < l.ink.y + l.ink.h + 20 &&
                  o.ink.y + o.ink.h > l.ink.y - 20,
              ),
          );
        });
        if (!pick) continue;
        const at = pick.w[0] + 0.2;
        const first = Math.min(maxFrame - 24, Math.round((scene.start + at) * fps));
        if (first >= 0) windows.push({ scene, layer: pick.l, at, first });
      }
      if (windows.length > 0 && gray.width >= 200 && previewMode !== "animatic") {
        const wanted12 = windows.flatMap((w) => Array.from({ length: 24 }, (_, i) => w.first + i));
        const stack = await decodeRgbFrames(videoFile, wanted12, {
          workDir: join(workDir, "shimmer"),
          runner,
        });
        const where = indexOf(wanted12);
        for (const w of windows) {
          const idx = Array.from({ length: 24 }, (_, i) => where.get(w.first + i) as number);
          const region = regionOf(
            w.layer.ink,
            frameAt(stack, 0),
            motion,
            Math.max(8, motion.canvas.width * 0.02),
          );
          const { rms, drift } = shimmerResidual(stack, idx, region);
          const f = shimmerFinding(w.scene, w.layer, w.at, motion, rms, drift, stack.width);
          if (f) findings.push(f);
        }
      }
      lap("shimmer", t0);

      // 5e. onion skin strips
      t0 = Date.now();
      const strips: Record<string, string> = {};
      for (const scene of motion.scenes.filter((s) => draw && wanted(s.id))) {
        const starts = scene.layers
          .filter((l) => !l.background && !l.fixed)
          .flatMap((l) =>
            l.animations
              .filter((a) => !a.ambient)
              .flatMap((a) => [Math.min(...a.starts), Math.max(...a.starts) + a.duration]),
          );
        // Only frames where this scene is alone on screen: a transition shows the neighbour's text too.
        const incoming = motion.transitions.find((t) => t.to === scene.id);
        const outgoing = motion.transitions.find((t) => t.from === scene.id);
        const firstMove = starts.length > 0 ? Math.min(...starts) - 0.05 : 0;
        const lastMove = starts.length > 0 ? Math.max(...starts) + 0.1 : scene.duration;
        let from = Math.max(incoming ? incoming.end - scene.start : 0, firstMove, 0);
        let to = Math.min(
          scene.duration - (outgoing ? outgoing.end - outgoing.start : 0) - 1 / fps,
          lastMove,
        );
        if (to - from < 0.5) {
          from = Math.max(0, firstMove);
          to = Math.min(scene.duration - 1 / fps, lastMove);
        }
        const count = 10;
        const frames = [
          ...new Set(
            Array.from({ length: count }, (_, i) =>
              Math.min(
                maxFrame,
                Math.round((scene.start + from + ((to - from) * i) / (count - 1)) * fps),
              ),
            ),
          ),
        ];
        stripFramesOf.set(
          scene.id,
          frames.map((f) => Math.round((f / fps) * motion.masterFps)),
        );
        const dir = join(workDir, `strip-${scene.id}`);
        await rm(dir, { recursive: true, force: true });
        await mkdir(dir, { recursive: true });
        const select = frames.map((f) => `eq(n\\,${f})`).join("+");
        const result = await runner(
          "ffmpeg",
          [
            "-v",
            "error",
            "-y",
            "-i",
            videoFile,
            "-vf",
            `select='${select}'`,
            "-fps_mode",
            "passthrough",
            join(dir, "f%03d.png"),
          ],
          { timeoutMs: 120_000 },
        );
        if (result.code !== 0) continue;
        const ordered = [...frames].sort((a, b) => a - b);
        const dark = (film.style.mode ?? "dark") === "dark";
        const page = stripPage(
          ordered.map((f, i) => ({
            file: join(dir, `f${String(i + 1).padStart(3, "0")}.png`),
            frame: Math.round((f / fps) * motion.masterFps),
            timeSec: f / fps,
          })),
          { width: film.canvas.width, height: film.canvas.height },
          dark,
          `Scene "${scene.id}" onion skin: ${ordered.length} frames, brighter is later`,
        );
        const file = join(out, "strips", `${scene.id}.png`);
        await charts.shoot(
          `strip-${scene.id}`,
          page.body,
          { width: film.canvas.width, height: page.height },
          file,
          page.script,
        );
        strips[scene.id] = relative(out, file);
      }
      if (draw) {
        images.strips = strips;
        stages.strips = "done";
      }
      lap("strips", t0);

      // 5f. contact sheet
      t0 = Date.now();
      if (draw) {
        try {
          const sheet = await renderSheet(project, services, {
            aspect,
            mode: "draft",
            output: join(out, "sheet.png"),
          });
          images.sheet = relative(out, sheet.output);
          stages.sheet = "done";
        } catch (error) {
          stages.sheet = `failed: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      lap("sheet", t0);
    }

    // 6. the whole film on one page
    t0 = Date.now();
    const fx = (() => {
      try {
        return sfxEvents(film).map((e) => ({ t: e.t, kind: e.kind }));
      } catch {
        return [];
      }
    })();
    if (draw) {
      const tl = timelineHtml({ motion, readings, sfx: fx, energyTarget, loudness, findings });
      const timelineFile = join(out, "timeline.png");
      await charts.shoot("timeline", tl.html, { width: tl.width, height: tl.height }, timelineFile);
      images.timeline = relative(out, timelineFile);
      stages.timeline = "done";
    }
    lap("timeline", t0);
  } finally {
    await charts.close();
  }

  // 7. audio picture
  t0 = Date.now();
  if (audio.present && draw) {
    try {
      const mix = join(root, "audio", "mix.wav");
      await inspectAudio(project, services, mix, join(out, "audio.png"));
      images.audio = "audio.png";
      stages.audioImage = "done";
    } catch (error) {
      stages.audioImage = `skipped: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
    }
  } else {
    stages.audioImage = draw ? "skipped (no audio/mix.wav)" : "skipped (no images)";
  }
  lap("audioImage", t0);

  // 8. every finding says where it is: a time gets its scene and its frame
  for (const f of findings) {
    if (f.timeSec !== undefined && f.scene === undefined) {
      f.scene = motion.scenes.find(
        (s) => f.timeSec !== undefined && f.timeSec >= s.start && f.timeSec < s.end,
      )?.id;
    }
    if (f.scene !== undefined && f.frame === undefined) {
      const at = motion.scenes.find((s) => s.id === f.scene)?.start ?? 0;
      f.frame = Math.round(at * motion.masterFps);
      f.timeSec ??= round(at);
    }
  }

  // 9. numbers and the file
  const ordered = [...findings].sort((a, b) => {
    const rank = { error: 0, warning: 1, info: 2 } as const;
    return rank[a.severity] - rank[b.severity] || (a.timeSec ?? 0) - (b.timeSec ?? 0);
  });
  const counts = countBySeverity(ordered);
  const checkCounts = countBySeverity(ordered.filter((f) => f.source === "compile"));
  const lintCounts = countBySeverity(ordered.filter((f) => f.source !== "compile"));
  const lufsOff =
    audio.integratedLufs !== undefined ? Math.abs(audio.integratedLufs - audio.targetLufs) : null;
  const evalMetrics: EvalMetrics = {
    checkErrors: checkCounts.error,
    checkWarnings: checkCounts.warning,
    lintErrors: lintCounts.error,
    lintWarnings: lintCounts.warning,
    readingMargin: mm.readingMargin === null ? null : round(mm.readingMargin, 3),
    minContrast,
    linearShare: round(mm.linearShare, 3),
    maxSimultaneous: mm.maxSimultaneous,
    peakConcurrent: mm.peakConcurrent,
    concurrentLimit: mm.concurrentLimit,
    stillShare: round(mm.stillSeconds / Math.max(1, motion.duration), 3),
    energyDistance: mm.energyDistance === null ? null : round(mm.energyDistance, 3),
    lufsOff: lufsOff === null ? null : round(lufsOff, 2),
    truePeakDb: audio.truePeakDb ?? null,
    captionDriftMs: audio.captionDriftMs ?? null,
    cutOnBeatMs: audio.cutOnBeatMs ?? (mm.cutOnBeatMs === null ? null : round(mm.cutOnBeatMs, 1)),
    renderSecPerFilmSec: timings.renderSecPerFilmSec ?? null,
  };
  delete timings.renderSecPerFilmSec;
  const score = maScore(evalMetrics);
  const template = rubricTemplate();
  const before = readJson<CritiqueResult>(join(out, "critique.json"));
  const filled = before?.rubric?.scores
    ? Object.values(before.rubric.scores).filter((e) => typeof e.score === "number")
    : [];
  const previous: CritiqueResult["previous"] =
    before && before.maScore !== undefined
      ? {
          maScore: before.maScore,
          rubricAverage:
            filled.length === RUBRIC.length
              ? Math.round(
                  (filled.reduce((a, e) => a + (e.score as number), 0) / filled.length) * 100,
                ) / 100
              : null,
          scores: before.rubric?.scores ?? template.scores,
        }
      : undefined;
  const result: CritiqueResult = {
    version: 1,
    film: project.video.meta.id,
    aspect,
    pass: counts.error === 0,
    summary: { errors: counts.error, warnings: counts.warning, info: counts.info },
    findings: ordered,
    maScore: score.score,
    ...(deep ? { audioDeep: deep } : {}),
    metrics: {
      ...evalMetrics,
      duration: round(motion.duration, 2),
      scenes: motion.scenes.length,
      ...(minContrastLayer ? { minContrastLayer } : {}),
      audio,
      stillSeconds: round(mm.stillSeconds, 2),
      ...(peakAttention !== undefined ? { peakAttention: round(peakAttention, 3) } : {}),
    },
    images,
    scenes: motion.scenes.map((s) => ({
      id: s.id,
      start: round(s.start, 3),
      end: round(s.end, 3),
      focal: focalLayer(s)?.id ?? null,
      stripFrames: stripFramesOf.get(s.id) ?? [],
    })),
    stages,
    ...(previous ? { previous } : {}),
    rubric: {
      ...template,
      dimensions: RUBRIC.map((d) => ({
        id: d.id,
        name: d.name,
        question: d.question,
        evidence: d.evidence,
        anchors: { "4": d.anchors[4], "7": d.anchors[7], "10": d.anchors[10] },
      })),
    },
    outDir: out,
    timingsMs: { ...timings, total: Date.now() - started },
  };
  await writeFile(join(out, "critique.json"), `${JSON.stringify(result, null, 2)}\n`);
  await rm(workDir, { recursive: true, force: true });
  return result;
}

/** Flat list of the image files a vision pass must open, relative to the critique folder. */
export function imagesToOpen(result: Pick<CritiqueResult, "images">): string[] {
  const out: string[] = [];
  for (const value of Object.values(result.images)) {
    if (typeof value === "string") out.push(value);
    else out.push(...Object.values(value));
  }
  return out;
}

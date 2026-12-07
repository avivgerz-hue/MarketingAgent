/**
 * Best of N: several versions of one scene (another template for the same words, another tone, layout
 * or exit), scored by objective measurements and drawn as strips, so the agent chooses with its eyes
 * and the numbers agree or object. The scene is never changed until a variant is applied.
 */

import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMotion } from "@marketingagent/compiler";
import { ChartRenderer, copyOfParams, lintMotion, plain } from "@marketingagent/critique";
import { getTemplate, loadGenre, resolveStyle } from "@marketingagent/scenes";
import type { VideoJson } from "@marketingagent/schema";
import { modeSettings } from "./modes.js";
import { renderFrameFiles } from "./probe.js";
import { type Project, ProjectError } from "./project.js";
import { compileProjectLoose, type Services } from "./render.js";

const FONT = fileURLToPath(
  new URL("../../../styles/fonts/inter/inter-latin-600-normal.woff2", import.meta.url),
);

type Scene = VideoJson["scenes"][number];

export interface VariantSpec {
  id: string;
  label: string;
  /** What differs from the scene as it is. */
  changes: string[];
  scene: Scene;
}

export interface VariantScore {
  id: string;
  score: number;
  checkErrors: number;
  checkWarnings: number;
  motionErrors: number;
  motionWarnings: number;
  firstTextAt: number | null;
  notes: string[];
}

export const VARIANT_SCORE = {
  error: 30,
  warning: 5,
  motionError: 8,
  motionWarning: 3,
  quickHookBonus: 4,
  quickHookSeconds: 0.4,
} as const;

/** The scene's main text, whatever the template calls it. */
function mainText(scene: Scene): string | undefined {
  const copy = copyOfParams(scene.params ?? {});
  return copy.headline[0] ?? copy.support[0];
}

/** The same words in other templates that can carry them. */
const RETEMPLATE: Record<string, (text: string, scene: Scene) => Record<string, unknown>> = {
  "hero-title": (text, scene) => ({
    title: text,
    tone: (scene.params as { tone?: string } | undefined)?.tone ?? "ground",
  }),
  "problem-statement": (text) => ({ statement: text }),
  "statement-reveal": (text) => ({ text, stagger: 0.12 }),
  "scale-punch": (text) => ({
    words: plain(text)
      .split(/\s+/)
      .slice(0, 6)
      .map((w, i, all) => ({
        text: w.replace(/[.,]$/, ""),
        ...(i === all.length - 1 ? { accent: true } : {}),
      })),
  }),
  "kinetic-stack": (text) => ({
    lines: plain(text)
      .split(/(?<=[.!?,])\s+|\s+(?=\S+\s+\S+$)/)
      .slice(0, 4)
      .map((t, i, all) => ({ text: t, ...(i === all.length - 1 ? { accent: true } : {}) })),
  }),
  "hook-card": (text) => ({ pattern: "claim", tag: "Look", hook: text, tone: "accent" }),
};

function valid(template: string, params: unknown): boolean {
  const t = getTemplate(template);
  return t !== undefined && t.params.safeParse(params).success;
}

/** Candidate variants of a scene, in a fixed order a seed can shuffle. */
export function candidateVariants(project: Project, scene: Scene): VariantSpec[] {
  const out: VariantSpec[] = [];
  const add = (label: string, changes: string[], next: Scene) =>
    out.push({ id: "", label, changes, scene: next });
  const pack = resolveStyle(project.video.style.pack, project.video.style.overrides);
  if (scene.template) {
    const params = (scene.params ?? {}) as Record<string, unknown>;
    const text = mainText(scene);
    // other templates for the same words
    if (text) {
      for (const [id, build] of Object.entries(RETEMPLATE)) {
        if (id === scene.template) continue;
        const next = build(text, scene);
        if (valid(id, next)) {
          add(`${id}`, [`template ${scene.template} to ${id}`], {
            ...scene,
            template: id,
            params: next,
          } as Scene);
        }
      }
    }
    // tone and layout of the same template
    for (const tone of ["ground", "ink", "lift", "accent"] as const) {
      if (params.tone === tone || !("tone" in params || scene.template === "hero-title")) continue;
      const next = { ...params, tone };
      if (valid(scene.template, next)) {
        add(`tone ${tone}`, [`tone to ${tone}`], { ...scene, params: next } as Scene);
      }
    }
    for (const variant of ["split", "reverse", "stacked"] as const) {
      if (params.variant === undefined || params.variant === variant) continue;
      const next = { ...params, variant };
      if (valid(scene.template, next)) {
        add(`layout ${variant}`, [`layout to ${variant}`], { ...scene, params: next } as Scene);
      }
    }
  }
  // how the scene leaves: the pack's other transitions
  const current = scene.transitionOut?.type;
  for (const type of pack.motion.transitions.slice(0, 6)) {
    if (type === current || !scene.transitionOut) continue;
    add(`exit ${type}`, [`transition out ${current ?? "auto"} to ${type}`], {
      ...scene,
      transitionOut: { ...scene.transitionOut, type },
    } as Scene);
  }
  return out;
}

/** A small seeded shuffle so `--seed` gives other variants and the same seed gives the same ones. */
function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function makeVariants(
  project: Project,
  sceneId: string,
  n: number,
  seed = 1,
): VariantSpec[] {
  const scene = project.video.scenes.find((s) => s.id === sceneId);
  if (!scene)
    throw new ProjectError(
      "usage",
      `There is no scene "${sceneId}". Scenes: ${project.video.scenes.map((s) => s.id).join(", ")}.`,
    );
  const candidates = candidateVariants(project, scene);
  // keep at most one of each kind first, so four variants are four different ideas
  const kinds = new Map<string, VariantSpec[]>();
  for (const c of shuffled(candidates, seed)) {
    const kind = c.label.split(" ")[0] as string;
    kinds.set(kind, [...(kinds.get(kind) ?? []), c]);
  }
  const picked: VariantSpec[] = [];
  while (picked.length < n - 1 && [...kinds.values()].some((v) => v.length > 0)) {
    for (const list of kinds.values()) {
      const next = list.shift();
      if (next && picked.length < n - 1) picked.push(next);
    }
  }
  const all: VariantSpec[] = [{ id: "", label: "as is", changes: [], scene }, ...picked];
  return all.map((v, i) => ({ ...v, id: `v${i + 1}` }));
}

function withScene(project: Project, scene: Scene): Project {
  return {
    ...project,
    video: {
      ...project.video,
      scenes: project.video.scenes.map((s) => (s.id === scene.id ? scene : s)),
    } as VideoJson,
  };
}

export function scoreVariant(project: Project, spec: VariantSpec): VariantScore {
  const variant = withScene(project, spec.scene);
  const settings = { ...modeSettings("draft", variant.video), fps: variant.video.meta.fps };
  const aspect = variant.video.meta.aspects[0] as VideoJson["meta"]["aspects"][number];
  const notes: string[] = [];
  let checkErrors = 0;
  let checkWarnings = 0;
  let motionErrors = 0;
  let motionWarnings = 0;
  let firstTextAt: number | null = null;
  try {
    const film = compileProjectLoose(variant, aspect, settings, false);
    checkErrors = film.diagnostics.filter((d) => d.severity === "error").length;
    checkWarnings = film.diagnostics.length - checkErrors;
    const motion = buildMotion(film, {});
    const scene = motion.scenes.find((s) => s.id === spec.scene.id);
    const genre = variant.video.meta.genre;
    const pace = genre
      ? (() => {
          const p = loadGenre(genre);
          return {
            cutsOnBeat: p.pacing.cutsOnBeat,
            deadAirSeconds: p.pacing.deadAirSeconds,
            wordsPerSecond: p.pacing.wordsPerSecond,
            hookWindowSeconds: p.hookWindowSeconds,
          };
        })()
      : undefined;
    const findings = lintMotion(motion, { pace, hasMusic: false }).filter(
      (f) => f.scene === spec.scene.id,
    );
    motionErrors = findings.filter((f) => f.severity === "error").length;
    motionWarnings = findings.filter((f) => f.severity === "warning").length;
    for (const f of findings.slice(0, 3)) notes.push(`${f.rule}: ${f.message.slice(0, 90)}`);
    for (const layer of scene?.layers ?? []) {
      if (layer.background || !(layer.component === "title" || layer.component === "text"))
        continue;
      const entrance = layer.animations.find((a) => a.slot === "in");
      const at = scene ? (entrance ? Math.min(...entrance.starts, entrance.at) : 0) : 0;
      if (firstTextAt === null || at < firstTextAt) firstTextAt = at;
    }
  } catch (error) {
    checkErrors = 1;
    notes.push(
      error instanceof Error
        ? (error.message.split("\n")[0] ?? "does not compile")
        : "does not compile",
    );
  }
  const quick =
    firstTextAt !== null && firstTextAt <= VARIANT_SCORE.quickHookSeconds
      ? VARIANT_SCORE.quickHookBonus
      : 0;
  const score = Math.max(
    0,
    Math.min(
      100,
      100 -
        VARIANT_SCORE.error * checkErrors -
        VARIANT_SCORE.warning * checkWarnings -
        VARIANT_SCORE.motionError * motionErrors -
        VARIANT_SCORE.motionWarning * motionWarnings +
        quick,
    ),
  );
  return {
    id: spec.id,
    score,
    checkErrors,
    checkWarnings,
    motionErrors,
    motionWarnings,
    firstTextAt,
    notes,
  };
}

export interface VariantsResult {
  scene: string;
  output: string;
  variants: (VariantSpec & { score: VariantScore; frames: number[] })[];
  best: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Variants of one scene as a strip each (four moments), scored, in one image. */
export async function renderVariants(
  project: Project,
  services: Services,
  options: { scene: string; n: number; seed?: number; out: string; workDir: string },
): Promise<VariantsResult> {
  const specs = makeVariants(project, options.scene, options.n, options.seed ?? 1);
  const scored = specs.map((spec) => ({ spec, score: scoreVariant(project, spec) }));
  const rows: string[] = [];
  const result: VariantsResult["variants"] = [];
  const cleanups: (() => Promise<void>)[] = [];
  try {
    let tileW = 300;
    for (const { spec, score } of scored) {
      const variant = withScene(project, spec.scene);
      // draft settings as they are: frame numbers below are at the draft frame rate
      const settings = modeSettings("draft", variant.video);
      const aspect = variant.video.meta.aspects[0] as VideoJson["meta"]["aspects"][number];
      const film = compileProjectLoose(variant, aspect, settings, false);
      const scene = film.scenes.find((s) => s.id === options.scene);
      if (!scene || score.checkErrors > 0) {
        result.push({ ...spec, score, frames: [] });
        rows.push(
          `<section><aside><b>${spec.id}</b> ${esc(spec.label)}<br><small>does not compile: ${esc(score.notes[0] ?? "")}</small></aside></section>`,
        );
        continue;
      }
      const len = scene.timing.duration;
      const moments = [0.3, 0.9, scene.highlights.settled, len * 0.92].map((t) =>
        Math.min(
          scene.timing.endFrame - 1,
          scene.timing.startFrame + Math.round(Math.min(len - 0.05, t) * film.fps),
        ),
      );
      const frames = await renderFrameFiles(variant, services, {
        aspect,
        mode: "draft",
        frames: moments,
      });
      // every variant renders into the same work folder, so keep this one's frames before the next
      const keep = join(options.workDir, "variant-frames", spec.id);
      await mkdir(keep, { recursive: true });
      const kept = new Map<number, string>();
      for (const [frame, file] of frames.files) {
        const copy = join(keep, `${frame}.png`);
        await copyFile(file, copy);
        kept.set(frame, copy);
      }
      await frames.cleanup();
      cleanups.push(() => rm(keep, { recursive: true, force: true }));
      tileW = aspect === "9:16" ? 150 : 300;
      const tileH = Math.round((tileW * frames.size.height) / frames.size.width);
      const tiles = moments
        .map(
          (f) =>
            `<figure><img src="file://${kept.get(f)}" width="${tileW}" height="${tileH}"><figcaption>${(f / frames.fps - scene.timing.start).toFixed(2)} s</figcaption></figure>`,
        )
        .join("");
      result.push({ ...spec, score, frames: moments });
      rows.push(`<section><aside>
<div class="id">${spec.id}</div><b>${esc(spec.label)}</b>
<div class="score">${score.score.toFixed(0)}</div>
<small>${esc(spec.changes.join("; ") || "the scene as it is")}</small>
<small>first text ${score.firstTextAt === null ? "n/a" : `${score.firstTextAt.toFixed(2)} s`} · ${score.checkWarnings} check, ${score.motionWarnings + score.motionErrors} motion findings</small>
${score.notes
  .slice(0, 2)
  .map((n) => `<small class="note">${esc(n)}</small>`)
  .join("")}
</aside><div class="tiles">${tiles}</div></section>`);
    }
    const body = `<style>
body{padding:20px}h1{font-size:14px;color:#9aa0aa;font-weight:600;margin:0 0 14px;letter-spacing:.04em}
section{display:flex;gap:18px;margin-bottom:14px;padding:12px;background:#14161a;border:1px solid #262a31;border-radius:8px}
aside{width:250px;flex:none;font-size:13px}.id{font-size:26px;font-weight:700;color:#56b4e9}
.score{font-size:30px;font-weight:700;margin:4px 0}small{display:block;color:#9aa0aa;font-size:10.5px;margin-top:3px}.note{color:#e8a838}
.tiles{display:flex;gap:10px}figure{margin:0}img{display:block;border-radius:4px;border:1px solid #2c3037}
figcaption{font-size:10px;color:#6d7480;margin-top:3px}
</style><h1>VARIANTS OF "${esc(options.scene.toUpperCase())}": the score is measured (check, motion lint, hook speed), the choice is yours</h1>${rows.join("")}`;
    const charts = new ChartRenderer(join(options.workDir, "variants-html"), FONT);
    try {
      await charts.shoot(
        "variants",
        body,
        { width: 250 + 4 * (tileW + 12) + 120, height: 400 },
        resolve(options.out),
      );
    } finally {
      await charts.close();
    }
  } finally {
    for (const c of cleanups) await c();
  }
  const best = [...result].sort((a, b) => b.score.score - a.score.score)[0];
  return {
    scene: options.scene,
    output: resolve(options.out),
    variants: result,
    best: best?.id ?? "v1",
  };
}

/** Writes one variant into video.json. */
export async function applyVariant(project: Project, spec: VariantSpec): Promise<void> {
  const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8")) as { scenes: Scene[] };
  const index = raw.scenes.findIndex((s) => s.id === spec.scene.id);
  if (index < 0) throw new ProjectError("usage", `There is no scene "${spec.scene.id}" to change.`);
  const current = raw.scenes[index] as Scene;
  // timing belongs to the film, not to the look: keep it
  const next = { ...spec.scene, start: current.start, duration: current.duration } as Scene;
  if (current.start === undefined) delete (next as { start?: unknown }).start;
  if (current.duration === undefined) delete (next as { duration?: unknown }).duration;
  raw.scenes[index] = next;
  await writeFile(project.paths.videoJson, `${JSON.stringify(raw, null, 2)}\n`);
}

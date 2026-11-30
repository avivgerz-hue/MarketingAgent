/**
 * Storyboards: the real scenes in the real pack, drawn as keyframes with a caption and a time under
 * each, so a person can choose a direction by looking. One concept is one strip of 6 to 9 frames;
 * several concepts are stacked into one board.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ChartRenderer, copyOfParams, plain } from "@marketingagent/critique";
import type { Aspect } from "@marketingagent/schema";
import { type Concept, type ConceptsDoc, conceptToVideo } from "./director.js";
import { modeSettings } from "./modes.js";
import { renderFrameFiles } from "./probe.js";
import { loadProject, ProjectError } from "./project.js";
import { compileProject, type Services } from "./render.js";

const FONT = fileURLToPath(
  new URL("../../../styles/fonts/inter/inter-latin-600-normal.woff2", import.meta.url),
);

export interface StoryboardTile {
  scene: string;
  beat: string;
  atSec: number;
  caption: string;
  file: string;
}

export interface StoryboardResult {
  concept: string;
  tiles: StoryboardTile[];
  seconds: number;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/**
 * Picks the frames: each scene once settled, the hook again while it is still arriving (so the
 * board shows the first 1.5 seconds), and more of a long scene when there are fewer than six.
 */
export function storyboardFrames(
  film: {
    scenes: {
      id: string;
      timing: { startFrame: number; endFrame: number; start: number; duration: number };
      highlights: { settled: number };
    }[];
    fps: number;
  },
  concept: Concept,
): { scene: string; beat: string; frame: number }[] {
  const out: { scene: string; beat: string; frame: number }[] = [];
  film.scenes.forEach((scene, i) => {
    const beat = concept.scenes[i]?.beat ?? scene.id;
    const settled = Math.min(
      scene.timing.endFrame - 1,
      scene.timing.startFrame + Math.max(1, Math.round(scene.highlights.settled * film.fps)),
    );
    if (i === 0) {
      const early = scene.timing.startFrame + Math.max(1, Math.round(0.45 * film.fps));
      if (early < settled - 2) out.push({ scene: scene.id, beat, frame: early });
    }
    out.push({ scene: scene.id, beat, frame: settled });
  });
  if (out.length < 6) {
    const longest = [...film.scenes].sort((a, b) => b.timing.duration - a.timing.duration);
    for (const scene of longest) {
      if (out.length >= 6) break;
      const beat = concept.scenes[film.scenes.indexOf(scene)]?.beat ?? scene.id;
      const frame = scene.timing.startFrame + Math.round(scene.timing.duration * 0.85 * film.fps);
      if (!out.some((o) => o.frame === frame)) out.push({ scene: scene.id, beat, frame });
    }
  }
  const sorted = out.sort((a, b) => a.frame - b.frame);
  // never more than nine: keep the first, the last and the best spread between them
  while (sorted.length > 9) {
    let drop = 1;
    let gap = Number.POSITIVE_INFINITY;
    for (let i = 1; i < sorted.length - 1; i += 1) {
      const g =
        (sorted[i + 1] as { frame: number }).frame - (sorted[i - 1] as { frame: number }).frame;
      if (g < gap) {
        gap = g;
        drop = i;
      }
    }
    sorted.splice(drop, 1);
  }
  return sorted;
}

function captionFor(concept: Concept, scene: string): string {
  const s = concept.scenes.find((x) => x.id === scene);
  if (!s) return "";
  if (s.line.trim()) return plain(s.line);
  const copy = copyOfParams(s.params);
  return plain(copy.headline[0] ?? copy.support[0] ?? "");
}

/** Renders one concept's keyframes to PNG files. */
export async function renderConceptFrames(
  doc: ConceptsDoc,
  concept: Concept,
  services: Services,
  workDir: string,
  aspect: Aspect = "16:9",
): Promise<{
  result: StoryboardResult;
  size: { width: number; height: number };
  cleanup: () => Promise<void>;
}> {
  const dir = join(workDir, concept.id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const video = conceptToVideo(doc, concept, `board-${concept.id}`);
  video.meta.aspects = [aspect];
  await writeFile(join(dir, "video.json"), JSON.stringify(video, null, 2));
  const project = await loadProject(dir);
  const settings = modeSettings("draft", project.video);
  let film: ReturnType<typeof compileProject>;
  try {
    film = compileProject(project, aspect, settings, false);
  } catch (error) {
    throw new ProjectError(
      "compile-failed",
      `Concept "${concept.id}" does not compile: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const picks = storyboardFrames(film, concept);
  const frames = await renderFrameFiles(project, services, {
    aspect,
    mode: "draft",
    frames: picks.map((p) => p.frame),
  });
  const tiles: StoryboardTile[] = picks.map((p) => ({
    scene: p.scene,
    beat: p.beat,
    atSec: p.frame / frames.fps,
    caption: captionFor(concept, p.scene),
    file: frames.files.get(p.frame) as string,
  }));
  return {
    result: { concept: concept.id, tiles, seconds: film.timing.duration },
    size: frames.size,
    cleanup: async () => {
      await frames.cleanup();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function sparkline(points: [number, number][], seconds: number, w: number, h: number): string {
  if (points.length < 2) return "";
  const x = (t: number) => (t / Math.max(1, seconds)) * w;
  const y = (v: number) => h - 3 - v * (h - 6);
  const d = points
    .map(([t, v], i) => `${i === 0 ? "M" : "L"}${x(t).toFixed(1)},${y(v).toFixed(1)}`)
    .join(" ");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#1b1d22" rx="4"/><path d="${d}" fill="none" stroke="#56b4e9" stroke-width="2"/></svg>`;
}

export interface BoardOptions {
  /** Where the board PNG goes. */
  out: string;
  aspect?: Aspect;
  /** Only these concepts (ids). Default: all. */
  only?: string[];
  workDir: string;
}

export interface BoardResult {
  output: string;
  concepts: StoryboardResult[];
  size: { width: number; height: number };
}

/** One image with a row per concept: title, logline, hook, pack, energy and 6 to 9 captioned frames. */
export async function renderBoard(
  doc: ConceptsDoc,
  services: Services,
  options: BoardOptions,
): Promise<BoardResult> {
  const aspect = options.aspect ?? "16:9";
  const chosen = doc.concepts.filter((c) => !options.only || options.only.includes(c.id));
  if (chosen.length === 0) throw new ProjectError("usage", "No concepts to draw.");
  const rows: string[] = [];
  const results: StoryboardResult[] = [];
  const cleanups: (() => Promise<void>)[] = [];
  const letters = "ABCDEFGH";
  const tileW = aspect === "9:16" ? 150 : aspect === "1:1" ? 210 : 290;
  const columns = aspect === "9:16" ? 9 : aspect === "1:1" ? 7 : 5;
  try {
    for (const [i, concept] of chosen.entries()) {
      const { result, size, cleanup } = await renderConceptFrames(
        doc,
        concept,
        services,
        options.workDir,
        aspect,
      );
      cleanups.push(cleanup);
      results.push(result);
      const tileH = Math.round((tileW * size.height) / size.width);
      const tiles = result.tiles
        .map(
          (t) =>
            `<figure><img src="${pathToFileURL(t.file).href}" width="${tileW}" height="${tileH}"><figcaption><b>${esc(t.beat)}</b> <span>${clock(t.atSec)}</span><em>${esc(t.caption.length > 70 ? `${t.caption.slice(0, 68)}...` : t.caption)}</em></figcaption></figure>`,
        )
        .join("");
      rows.push(`<section>
<aside>
<div class="letter">${letters[i] ?? i + 1}</div>
<h2>${esc(concept.title || concept.id)}</h2>
<p class="log">${esc(concept.logline)}</p>
<p class="hook"><small>HOOK, FIRST 1.5 s</small>${esc(concept.hook.text)}</p>
<p class="meta">${esc(concept.pack)} · ${esc(concept.mood)} · ${result.seconds.toFixed(0)} s</p>
<p class="meta">Metaphor: ${esc(concept.metaphor)}</p>
${sparkline(concept.energy, result.seconds, 300, 36)}
<small>energy curve</small>
</aside>
<div class="tiles" style="grid-template-columns:repeat(${columns},${tileW}px)">${tiles}</div>
</section>`);
    }
    const width = 330 + columns * (tileW + 10) + 60;
    const body = `<style>
body{padding:24px;width:${width - 48}px}
h1{font-size:15px;font-weight:600;color:#9aa0aa;margin:0 0 16px;letter-spacing:.04em}
section{display:flex;gap:24px;margin-bottom:28px;padding:18px;background:#14161a;border-radius:10px;border:1px solid #262a31}
aside{width:300px;flex:none}
.letter{font-size:34px;font-weight:700;color:#56b4e9;line-height:1}
h2{font-size:21px;margin:6px 0 8px}
.log{font-size:13px;line-height:1.4;color:#c9ced6;margin:0 0 10px}
.hook{font-size:17px;font-weight:600;margin:0 0 10px;color:#fff}.hook small{display:block;font-size:9px;color:#e8a838;letter-spacing:.1em;margin-bottom:2px}
.meta{font-size:11px;color:#9aa0aa;margin:2px 0}
aside small{font-size:9px;color:#6d7480}
.tiles{display:grid;gap:12px 10px;align-content:start}
figure{margin:0}img{display:block;border-radius:4px;border:1px solid #2c3037}
figcaption{font-size:10.5px;line-height:1.3;margin-top:4px;color:#c9ced6}
figcaption b{color:#e8a838;text-transform:uppercase;font-size:9.5px;letter-spacing:.06em}
figcaption span{color:#6d7480;margin-left:4px}figcaption em{display:block;font-style:normal;color:#9aa0aa;margin-top:1px}
</style><h1>CONCEPT BOARD · ${esc(doc.analysis.subject.name.toUpperCase())} · ${esc(doc.analysis.genre)} · ${doc.analysis.duration} s</h1>${rows.join("")}`;
    const charts = new ChartRenderer(join(options.workDir, "board-html"), FONT);
    try {
      await charts.shoot("board", body, { width, height: 400 }, resolve(options.out));
    } finally {
      await charts.close();
    }
    return { output: resolve(options.out), concepts: results, size: { width, height: 0 } };
  } finally {
    for (const c of cleanups) await c();
  }
}

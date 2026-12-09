import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "@marketingagent/engine";
import type { Aspect, VideoJson } from "@marketingagent/schema";
import { makeSheet, type Tile } from "../ffmpeg.js";
import { modeSettings } from "../modes.js";
import { renderFrameFiles } from "../probe.js";
import type { Project } from "../project.js";
import { compileProject, type Services } from "../render.js";

export interface DiffSheetRequest {
  from: VideoJson;
  to: VideoJson;
  /** Names for the two sides, for the labels: "v2" and "v3". */
  labels: [string, string];
  aspect?: Aspect;
  output: string;
  /** The most scenes to show. Default 6. */
  maxRows?: number;
  /** Only these scenes (ids), for example the ones that changed. Default: every scene both have. */
  scenes?: string[];
}

export interface DiffSheetResult {
  output: string;
  aspect: Aspect;
  rows: { scene: string; atSec: [number, number] }[];
}

/** Both versions' pictures side by side: one row per scene, the earlier on the left. */
export async function renderDiffSheet(
  project: Project,
  services: Services,
  request: DiffSheetRequest,
): Promise<DiffSheetResult> {
  const aspect = request.aspect ?? request.to.meta.aspects[0] ?? "16:9";
  // each side is compiled in the same shape, even when the edit changed what the film is delivered in
  const asProject = (video: VideoJson): Project => ({
    ...project,
    video: {
      ...video,
      meta: { ...video.meta, aspects: [aspect, ...video.meta.aspects.filter((a) => a !== aspect)] },
    },
  });
  const left = asProject(request.from);
  const right = asProject(request.to);
  const settings = modeSettings("draft", left.video);
  const filmL = compileProject(left, aspect, settings);
  const filmR = compileProject(right, aspect, settings);
  const idsR = new Map(filmR.scenes.map((s) => [s.id, s]));
  const rows = filmL.scenes
    .filter((s) => idsR.has(s.id) && (!request.scenes || request.scenes.includes(s.id)))
    .slice(0, request.maxRows ?? 6)
    .map((l) => {
      const r = idsR.get(l.id) as (typeof filmR.scenes)[number];
      const frame = (scene: typeof l) =>
        Math.min(
          scene.timing.endFrame - 1,
          scene.timing.startFrame + Math.round(scene.highlights.settled * settings.fps),
        );
      return { id: l.id, l: frame(l), r: frame(r) };
    });
  if (rows.length === 0) {
    throw new Error("The two versions have no scene in common to show side by side.");
  }
  // both renders use the same work folder, so the left frames are copied out before the right ones start
  const keep = await mkdtemp(join(tmpdir(), "ma-diff-"));
  const leftFiles: string[] = [];
  const framesL = await renderFrameFiles(left, services, {
    aspect,
    mode: "draft",
    frames: rows.map((r) => r.l),
  });
  try {
    for (const [i, row] of rows.entries()) {
      const copy = join(keep, `left-${i}.png`);
      await copyFile(framesL.files.get(row.l) as string, copy);
      leftFiles.push(copy);
    }
  } finally {
    await framesL.cleanup();
  }
  const framesR = await renderFrameFiles(right, services, {
    aspect,
    mode: "draft",
    frames: rows.map((r) => r.r),
  });
  try {
    const tiles: Tile[] = rows.flatMap((row, i) => [
      { file: leftFiles[i] as string, label: `${request.labels[0]}  ${row.id}` },
      { file: framesR.files.get(row.r) as string, label: `${request.labels[1]}  ${row.id}` },
    ]);
    await mkdir(dirname(request.output), { recursive: true });
    const font = fileURLToPath(
      new URL("../../../../styles/fonts/inter/inter-latin-600-normal.woff2", import.meta.url),
    );
    const width = aspect === "9:16" ? 270 : aspect === "1:1" ? 400 : 560;
    try {
      await makeSheet(tiles, request.output, 2, width, font, services.runner ?? run);
    } catch {
      await makeSheet(
        tiles.map((t) => ({ ...t, label: "" })),
        request.output,
        2,
        width,
        "",
        services.runner ?? run,
      );
    }
  } finally {
    await framesR.cleanup();
    await rm(keep, { recursive: true, force: true });
  }
  return {
    output: request.output,
    aspect,
    rows: rows.map((r) => ({ scene: r.id, atSec: [r.l / settings.fps, r.r / settings.fps] })),
  };
}

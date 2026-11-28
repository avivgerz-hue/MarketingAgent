import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "@marketingagent/engine";
import { loadStylePack, mixStylePacks } from "@marketingagent/scenes";
import type { Aspect, StyleMix } from "@marketingagent/schema";
import { makeGridVideo, makeSheet } from "./ffmpeg.js";
import { modeSettings } from "./modes.js";
import { renderStillAt } from "./probe.js";
import { type Project, ProjectError, withStyle } from "./project.js";
import { aspectDir, compileProject, renderFilm, type Services } from "./render.js";

export interface PreviewStyle {
  /** Shown under the tile. */
  label: string;
  pack: string;
  mix?: StyleMix | undefined;
}

export interface PreviewRequest {
  styles: readonly PreviewStyle[];
  aspect: Aspect;
  /** Show this scene's settled frame. Default: the first scene. */
  scene?: string | undefined;
  /** Or show this moment of the film. Takes priority over `scene`. */
  atSec?: number | undefined;
  /** "master" renders the hero frames with the finishing pass. Default: draft. */
  quality?: "draft" | "master" | undefined;
  output: string;
  /** Also make a grid video of this many seconds from each style, written next to the sheet. */
  motionSec?: number | undefined;
  motionOutput?: string | undefined;
}

export interface PreviewResult {
  sheet: string;
  tiles: { label: string; pack: string; atSec: number; file: string }[];
  motion?: string | undefined;
}

const FONT = (name: string) =>
  fileURLToPath(new URL(`../../../styles/fonts/inter/${name}`, import.meta.url));

/**
 * The same brief in several styles: the hero frame of the project rendered once per style and set
 * side by side with the style's name under each, so a person (or an agent) can choose by looking.
 */
export async function renderPreview(
  project: Project,
  services: Services,
  request: PreviewRequest,
): Promise<PreviewResult> {
  if (request.styles.length === 0) {
    throw new ProjectError("usage", "preview needs at least one style.");
  }
  const runner = services.runner ?? run;
  const work = join(project.paths.work, `preview-${aspectDir(request.aspect)}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const quality = request.quality ?? "draft";
  const mode = quality === "master" ? "master" : "draft";
  const tiles: PreviewResult["tiles"] = [];
  try {
    for (const [i, style] of request.styles.entries()) {
      const styled = withStyle(project, { pack: style.pack, mix: style.mix });
      const settings = modeSettings(mode, styled.video);
      const film = compileProject(styled, request.aspect, settings, mode === "master");
      let atSec = request.atSec;
      if (atSec === undefined) {
        const scene = request.scene
          ? film.scenes.find((s) => s.id === request.scene)
          : film.scenes[0];
        if (!scene) {
          throw new ProjectError(
            "usage",
            `There is no scene "${request.scene}". Scenes: ${film.scenes.map((s) => s.id).join(", ")}.`,
          );
        }
        atSec =
          (scene.timing.startFrame + Math.round(scene.highlights.settled * film.fps)) / film.fps;
      }
      const file = join(work, `tile-${i}.png`);
      const still = await renderStillAt(styled, services, {
        aspect: request.aspect,
        mode,
        atSec,
        output: file,
      });
      tiles.push({ label: style.label, pack: style.pack, atSec: still.atSec, file });
    }

    const columns = tiles.length <= 2 ? tiles.length : tiles.length === 4 ? 2 : 3;
    const tileWidth = request.aspect === "9:16" ? 360 : request.aspect === "1:1" ? 560 : 720;
    await makeSheet(
      tiles.map((t) => ({ file: t.file, label: t.label })),
      resolve(request.output),
      columns,
      tileWidth,
      FONT("inter-latin-600-normal.woff2"),
      runner,
    );

    let motion: string | undefined;
    if (request.motionSec && request.motionSec > 0) {
      const cells = [];
      for (const [i, style] of request.styles.entries()) {
        const styled = withStyle(project, { pack: style.pack, mix: style.mix });
        const clip = join(work, `motion-${i}.mp4`);
        await renderFilm(styled, services, {
          aspect: request.aspect,
          mode: "draft",
          output: clip,
          audio: false,
          finish: false,
        });
        const pack = style.mix ? mixStylePacks(style.pack, style.mix) : loadStylePack(style.pack);
        cells.push({
          file: clip,
          label: style.label,
          labelBackground: pack.colors.ground,
          labelColor: pack.colors.ink,
        });
      }
      const out = resolve(request.motionOutput ?? request.output.replace(/\.png$/, "-motion.mp4"));
      await makeGridVideo(
        cells,
        out,
        {
          columns: cells.length <= 2 ? cells.length : cells.length === 4 ? 2 : 3,
          cellWidth: 640,
          gap: 8,
          labelHeight: 40,
          headerHeight: 0,
          fps: 15,
          durationSec: request.motionSec,
          fontFile: FONT("inter-latin-600-normal.woff2"),
          background: "#101010",
          titleColor: "#ffffff",
        },
        runner,
      );
      motion = out;
    }
    return { sheet: resolve(request.output), tiles, motion };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

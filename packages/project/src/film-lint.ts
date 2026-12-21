import { buildMotion } from "@marketingagent/compiler";
import {
  badBreaks,
  ENERGY_SHAPES,
  type EnergyTarget,
  type Finding,
  lintPacing,
  lintStructure,
  plain,
} from "@marketingagent/critique";
import { loadGenre } from "@marketingagent/scenes";
import type { Aspect } from "@marketingagent/schema";
import { lintFilmCopy } from "./director.js";
import { modeSettings } from "./modes.js";
import type { Project } from "./project.js";
import { compileProjectLoose } from "./render.js";

export interface FilmLintResult {
  aspect: Aspect;
  copy: Finding[];
  pacing: Finding[];
  firstTextAt: number | null;
}

/** The energy the film should follow: its own music curve, else its genre's preset. */
export function pacingTarget(project: Project): EnergyTarget {
  const own = (project.video.audio?.music as { energy?: unknown } | undefined)?.energy;
  if (Array.isArray(own) && own.length > 0) return own as [number, number][];
  if (typeof own === "string" && own in ENERGY_SHAPES) return own;
  const genre = project.video.meta.genre;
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

/**
 * The checks that need the words and the plan but no render: copy craft (filler, passive voice,
 * jargon, a weak hook or call to action, the word budget, bad line breaks as laid out) and pacing
 * (a flat film, or a peak in the wrong place). `loudnessDb` is the mix's short term loudness per
 * second when there is one.
 */
export function lintFilmWords(
  project: Project,
  aspect: Aspect,
  loudnessDb: number[] = [],
): FilmLintResult {
  const settings = { ...modeSettings("draft", project.video), fps: project.video.meta.fps };
  const film = compileProjectLoose(project, aspect, settings, false);
  const motion = buildMotion(film, {});
  const first = motion.scenes[0];
  let firstTextAt: number | null = null;
  if (first) {
    const textLayers = first.layers.filter(
      (l) =>
        !l.background &&
        (((l.component === "title" || l.component === "text") && l.text) ||
          (l.component === "social" && l.readWords > 0)),
    );
    for (const layer of textLayers) {
      // A story layer arrives piece by piece: its words start with its first piece.
      const arrivals = layer.animations.filter((a) =>
        layer.component === "social" ? a.slot !== "out" && a.preset !== "track" : a.slot === "in",
      );
      const at =
        first.start +
        (arrivals.length ? Math.min(...arrivals.flatMap((a) => [...a.starts, a.at])) : 0);
      if (firstTextAt === null || at < firstTextAt) firstTextAt = at;
    }
    // a template's first scene may carry its text in layers the component list names differently
    if (firstTextAt === null) {
      const any = first.layers.filter((l) => !l.background && l.readWords > 0);
      for (const layer of any) {
        const entrance = layer.animations.find((a) => a.slot === "in");
        const at = first.start + (entrance ? Math.min(...entrance.starts, entrance.at) : 0);
        if (firstTextAt === null || at < firstTextAt) firstTextAt = at;
      }
    }
  }
  const copy = lintFilmCopy(project.video, film, firstTextAt ?? undefined);
  // The line breaks the type engine really made, not only the ones written in the text.
  for (const scene of motion.scenes) {
    for (const layer of scene.layers) {
      const lines = layer.text?.lines;
      if (!lines || lines.length < 2 || layer.text?.role === "body" || layer.text?.role === "label")
        continue;
      const problems = badBreaks(lines.map((l) => l.text).join("\n"));
      if (problems.length > 0) {
        copy.push({
          rule: "copy-line-break",
          source: "copy",
          severity: "warning",
          scene: scene.id,
          layer: layer.id,
          timeSec: scene.start,
          message: `"${plain(layer.text?.value ?? "")}" breaks badly as laid out in ${aspect}: ${problems.join("; ")}.`,
          fix: "Break at a phrase, never after a short function word. Reword so the longest line is at most 30 percent longer than the shortest, or set the box narrower so the breaks fall at phrases.",
          details: { lines: lines.map((l) => l.text) },
        });
      }
    }
  }
  const pacing = lintPacing(motion, pacingTarget(project), loudnessDb);
  return { aspect, copy, pacing, firstTextAt };
}

/**
 * Burned in captions land on whatever sits in their band. `check` reports it as an error as soon as
 * captions exist, so it is found before a render, not by `critique` after one.
 */
export function captionCollisions(project: Project, aspect: Aspect) {
  const settings = { ...modeSettings("draft", project.video), fps: project.video.meta.fps };
  const film = compileProjectLoose(project, aspect, settings, false);
  if (!film.captions) return [];
  const motion = buildMotion(film, {});
  return lintStructure(film, motion, {}).filter((f) => f.rule === "caption-collision");
}

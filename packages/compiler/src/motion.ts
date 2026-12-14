import {
  type DescribedTrack,
  describeScene,
  type PlanAnimation,
  staggerDelays,
  type Unit,
  type UnitCounts,
} from "@marketingagent/motion";
import type { ChoreoSummary } from "./choreography.js";
import { finishTime, principlesOf, readyTime } from "./defaults.js";
import type { CompiledFilm, CompiledScene, LayerInfo } from "./types.js";

/**
 * `motion.json`: everything about how a film moves, computed from the compiled plans without
 * rendering. The critique graphs, the motion lint and the energy curve all read it. Times are in
 * seconds; `at` and `finish` are into the scene, `start` and `end` are on the film clock.
 */

export const MOTION_VERSION = 2;

export interface MotionAnimation {
  layer: string;
  slot: "in" | "out" | "during";
  preset: string;
  unit: Unit;
  /** How many pieces it moves. */
  count: number;
  at: number;
  duration: number;
  finish: number;
  ease: string;
  stagger: number;
  direction?: string | undefined;
  /** When each piece starts, scene seconds. */
  starts: number[];
  /** Slow continuous motion that holds the eye without announcing anything (a push in, a drift). */
  ambient: boolean;
  /** The principles this animation carries, so the critic can say what it saw. */
  overshoot?: number | undefined;
  anticipate?: number | undefined;
  arc?: number | undefined;
  squash?: number | undefined;
  drag?: number | undefined;
  /** For animate: which kinetic typography animator. */
  animator?: string | undefined;
  /** When the words can be read, scene seconds (the reading time model of the animator). */
  readyAt?: number | undefined;
  /** The longest straight run of a move, in canvas pixels (slides and tweens). For the arc rule. */
  travel?: number | undefined;
}

export interface MotionLayer extends LayerInfo {
  animations: MotionAnimation[];
}

export interface MotionTrack {
  layer: string;
  unit: string;
  index: number;
  property: string;
  segments: {
    start: number;
    end: number;
    from: number | string;
    to: number | string;
    ease: string;
  }[];
}

export interface MotionScene {
  id: string;
  index: number;
  start: number;
  end: number;
  duration: number;
  hold: boolean;
  layers: MotionLayer[];
  /** Tracks of a few pieces per layer and unit (first, middle, last): enough to draw the curves. */
  tracks: MotionTrack[];
  /** Animations that ask one property to do two things at once. */
  conflicts: { layer: string; message: string }[];
  /** Animations that could not be built. */
  failures: { layer: string; message: string }[];
  camera: {
    start: number;
    end: number;
    ease: string;
    zoom?: number | undefined;
    x?: number | undefined;
    y?: number | undefined;
  }[];
  /** What the choreographer decided: order, rhythm, directions, exits, and why. */
  choreography?: ChoreoSummary | undefined;
  /** Where the camera starts, when the scene says (shares of the canvas and a zoom). */
  cameraStart?:
    | { x?: number | undefined; y?: number | undefined; zoom?: number | undefined }
    | undefined;
}

export interface MotionTransition {
  from: string;
  to: string;
  type: string;
  start: number;
  end: number;
}

export interface MotionFilm {
  version: typeof MOTION_VERSION;
  film: string;
  aspect: string;
  /** The frame rate this was computed at (15 for a draft). */
  fps: number;
  /** The film's own frame rate: rules about frames use this one, so a draft gives the same answers. */
  masterFps: number;
  duration: number;
  /** The moments the picture changes: a hard cut is a scene start, a transition counts at its middle. */
  cuts: { scene: string; time: number; kind: "cut" | "transition"; type?: string | undefined }[];
  canvas: { width: number; height: number; unit: number };
  pack: string;
  genre?: string | undefined;
  /** The pack's motion vector and what it means in numbers, so every rule reads one source. */
  personality?:
    | {
        vector: Record<string, number>;
        principles: ReturnType<typeof principlesOf>;
      }
    | undefined;
  scenes: MotionScene[];
  transitions: MotionTransition[];
  markers: {
    beats: number[];
    sections: { start: number; end: number; name: string }[];
    words: { text: string; start: number; end: number }[];
    hits: Record<string, number>;
  };
  /** Caption cue start and end times, so reading and attention checks can tell captions from scenes. */
  captions: { start: number; end: number }[];
  maxConcurrent: number;
}

/** Presets that hold the eye with slow continuous movement and say nothing new. */
const AMBIENT_PRESETS: ReadonlySet<string> = new Set(["drift", "push-in", "idle"]);

const unitCount = (layer: LayerInfo, unit: Unit): number =>
  unit === "block" ? 1 : (layer.counts[unit] ?? 1);

/** How far a slide or tween carries a piece in a straight line, in canvas pixels. */
function travelOf(anim: PlanAnimation, size: { width: number; height: number }): number {
  if (anim.preset === "slide") {
    const horizontal = anim.direction === "left" || anim.direction === "right";
    return (anim.distance ?? 0.12) * (horizontal ? size.width : size.height);
  }
  if (anim.preset === "tween" && anim.to) {
    return Math.hypot((anim.to.x ?? 0) * size.width, (anim.to.y ?? 0) * size.height);
  }
  return 0;
}

function summarize(
  layer: LayerInfo,
  slot: MotionAnimation["slot"],
  anim: PlanAnimation,
  size: { width: number; height: number },
): MotionAnimation {
  const count = unitCount(layer, anim.unit);
  const only = anim.only ? anim.only.filter((i) => i < count).length : count;
  const delays =
    anim.preset === "highlight" && anim.times
      ? anim.times.map((t) => t - anim.at)
      : staggerDelays(
          only,
          anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
        );
  const starts = delays.map((d) => Number((anim.at + d).toFixed(4)));
  return {
    layer: layer.id,
    slot,
    preset: anim.preset,
    unit: anim.unit,
    count: only,
    at: anim.at,
    duration: anim.duration,
    finish: Number(finishTime(anim, only).toFixed(4)),
    ease: anim.ease,
    stagger: anim.stagger ?? 0,
    direction: anim.direction,
    starts,
    ...(anim.overshoot ? { overshoot: anim.overshoot } : {}),
    ...(anim.anticipate ? { anticipate: anim.anticipate } : {}),
    ...(anim.arc ? { arc: anim.arc } : {}),
    ...(anim.squash ? { squash: anim.squash } : {}),
    ...(anim.drag ? { drag: anim.drag } : {}),
    ...(anim.animator ? { animator: anim.animator } : {}),
    ...(anim.animator ? { readyAt: Number(readyTime(anim, only).toFixed(4)) } : {}),
    ...(travelOf(anim, size) > 0 ? { travel: Math.round(travelOf(anim, size)) } : {}),
    // A slow tween in the background (a float, a drift) is secondary motion: it does not announce
    // anything, so it is not counted as something starting or something moving.
    ambient:
      AMBIENT_PRESETS.has(anim.preset) ||
      anim.breath === true ||
      (slot === "during" && anim.preset === "tween" && anim.duration >= 1.5),
  };
}

/** Keeps the first, middle and last piece of each unit group: the curves, not every letter. */
function representative(tracks: DescribedTrack[]): MotionTrack[] {
  const groups = new Map<string, DescribedTrack[]>();
  for (const track of tracks) {
    const key = `${track.layer}|${track.unit}|${track.property}`;
    const list = groups.get(key);
    if (list) list.push(track);
    else groups.set(key, [track]);
  }
  const out: MotionTrack[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.index - b.index);
    const picks = new Set([0, Math.floor((list.length - 1) / 2), list.length - 1]);
    for (const i of picks) {
      const track = list[i];
      if (!track) continue;
      out.push({
        layer: track.layer,
        unit: track.unit,
        index: track.index,
        property: track.property,
        segments: track.segments.map((s) => ({
          ...s,
          start: Number(s.start.toFixed(4)),
          end: Number(s.end.toFixed(4)),
        })),
      });
    }
  }
  return out;
}

function sceneMotion(
  scene: CompiledScene,
  hold: boolean,
  canvas: { width: number; height: number },
): MotionScene {
  const plan = scene.plan({ id: "m", offsetSec: 0, durationSec: scene.timing.duration });
  const counts: UnitCounts = {};
  for (const layer of scene.layers) counts[layer.id] = layer.counts;
  const described = describeScene(plan, counts);
  const layers: MotionLayer[] = scene.layers.map((info) => {
    const planned = plan.layers.find((l) => l.id === info.id);
    const animations: MotionAnimation[] = [];
    if (planned?.in) animations.push(summarize(info, "in", planned.in, canvas));
    if (planned?.out) animations.push(summarize(info, "out", planned.out, canvas));
    for (const a of planned?.during ?? []) animations.push(summarize(info, "during", a, canvas));
    return { ...info, animations };
  });
  return {
    id: scene.id,
    index: scene.index,
    start: scene.timing.start,
    end: scene.timing.end,
    duration: scene.timing.duration,
    hold,
    layers,
    tracks: representative(described.tracks),
    conflicts: described.conflicts,
    failures: described.failures,
    camera: (plan.camera?.moves ?? []).map((m) => ({
      start: m.at,
      end: m.at + m.duration,
      ease: typeof m.ease === "string" ? m.ease : "custom",
      zoom: m.to.zoom,
      x: m.to.x,
      y: m.to.y,
    })),
    ...(plan.camera?.start ? { cameraStart: plan.camera.start } : {}),
    ...(scene.choreography ? { choreography: scene.choreography } : {}),
  };
}

/** Beat times of the film from the marker track: explicit beats, or the tempo grid. */
export function beatGrid(film: CompiledFilm): number[] {
  const markers = film.video.markers;
  const out = new Set<number>((markers?.beats ?? []).map((b) => Number(b.toFixed(4))));
  const tempo = markers?.tempo;
  if (tempo && out.size === 0) {
    const step = 60 / tempo.bpm;
    for (let t = tempo.offset ?? 0; t <= film.timing.duration + 1e-6; t += step) {
      out.add(Number(t.toFixed(4)));
    }
  }
  return [...out].sort((a, b) => a - b);
}

export function buildMotion(
  film: CompiledFilm,
  extras: { sections?: MotionFilm["markers"]["sections"] } = {},
): MotionFilm {
  const holds = new Map(film.video.scenes.map((s) => [s.id, s.hold === true]));
  return {
    version: MOTION_VERSION,
    film: film.video.meta.id,
    aspect: film.aspect,
    fps: film.fps,
    masterFps: film.video.meta.fps,
    duration: film.timing.duration,
    cuts: film.timing.scenes.slice(1).map((scene) => {
      const t = film.timing.transitions.find((x) => x.toId === scene.id);
      return t
        ? {
            scene: scene.id,
            time: t.startFrame / film.fps + t.seconds / 2,
            kind: "transition" as const,
            type: t.type,
          }
        : { scene: scene.id, time: scene.start, kind: "cut" as const };
    }),
    canvas: { width: film.canvas.width, height: film.canvas.height, unit: film.canvas.unit },
    pack: film.style.id,
    genre: film.video.meta.genre,
    personality: { vector: { ...film.style.motion.vector }, principles: principlesOf(film.style) },
    scenes: film.scenes.map((scene) =>
      sceneMotion(scene, holds.get(scene.id) === true, film.canvas),
    ),
    transitions: film.timing.transitions.map((t) => ({
      from: t.fromId,
      to: t.toId,
      type: t.type,
      start: t.startFrame / film.fps,
      end: t.endFrame / film.fps,
    })),
    markers: {
      beats: beatGrid(film),
      sections: extras.sections ?? [],
      words: (film.video.markers?.words ?? []).map((w) => ({
        text: w.text,
        start: w.start,
        end: w.end,
      })),
      hits: film.video.markers?.hits ?? {},
    },
    captions: (film.captionCues ?? []).map((c) => ({ start: c.start, end: c.end })),
    maxConcurrent: film.style.motion.lint.maxConcurrent,
  };
}

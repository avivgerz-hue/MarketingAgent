import type { Scene, VideoJson } from "@marketingagent/schema";
import { clamp, refuse, round } from "./helpers.js";
import type { EditContext } from "./types.js";

export const MIN_SCENE_SECONDS = 1;

export function isVoiced(video: VideoJson): boolean {
  return (video.audio?.voice?.lines.length ?? 0) > 0;
}

/** Whether a scene's length is a plain number of seconds we can change without breaking a reference. */
export function plainTiming(scene: Scene): boolean {
  if (scene.end !== undefined && typeof scene.end !== "number") return false;
  if (scene.start !== undefined && typeof scene.start !== "number") return false;
  return scene.duration === undefined || typeof scene.duration === "number";
}

/**
 * Sets one scene's length to `seconds`, keeping its start. Writes `duration` (or moves a numeric
 * `end`). Returns false when the scene's timing refers to other scenes or words.
 */
export function setSceneSeconds(scene: Scene, seconds: number, startOf: number): boolean {
  if (!plainTiming(scene)) return false;
  const next = round(Math.max(MIN_SCENE_SECONDS, seconds), 2);
  if (typeof scene.end === "number") {
    scene.end = round(startOf + next, 2);
    return true;
  }
  scene.duration = next;
  return true;
}

export interface Retimed {
  changed: string[];
  /** Scenes after a changed one whose fixed start or end times moved with it. */
  moved: string[];
  skipped: string[];
  /** Seconds the film gained (negative: lost) across the changed scenes. */
  delta: number;
}

/** Ids of the scenes after `index` that carry a fixed start or end time, so a length change moves them. */
export function movedAfter(video: VideoJson, index: number): string[] {
  return video.scenes
    .slice(index + 1)
    .filter((s) => typeof s.start === "number" || typeof s.end === "number")
    .map((s) => s.id);
}

/** Moves the fixed start and end times of every scene after `index` by `delta` seconds. */
export function shiftAfter(video: VideoJson, index: number, delta: number): void {
  if (delta === 0) return;
  for (const scene of video.scenes.slice(index + 1)) {
    if (typeof scene.start === "number") scene.start = round(Math.max(0, scene.start + delta), 3);
    if (typeof scene.end === "number") scene.end = round(Math.max(0, scene.end + delta), 3);
  }
}

/**
 * Gives every plain scene a new length from a function of its current one. Fixed start times of
 * the scenes after a changed one move with it, so overlaps (transitions) and order stay as they were.
 */
export function retimeScenes(
  video: VideoJson,
  ctx: EditContext,
  next: (seconds: number, scene: Scene, index: number) => number,
): Retimed {
  const timeline = ctx.timeline(video);
  const out: Retimed = { changed: [], moved: [], skipped: [], delta: 0 };
  let carried = 0;
  video.scenes.forEach((scene, i) => {
    const at = timeline[i];
    if (!at) return;
    // earlier changes already moved this scene's fixed times through shiftAfter
    const wanted = next(at.duration, scene, i);
    if (Math.abs(wanted - at.duration) < 0.005) return;
    const start = at.start + carried;
    if (!setSceneSeconds(scene, wanted, start)) {
      out.skipped.push(scene.id);
      return;
    }
    const change = Math.max(MIN_SCENE_SECONDS, wanted) - at.duration;
    out.moved.push(...movedAfter(video, i));
    shiftAfter(video, i, change);
    carried += change;
    out.changed.push(scene.id);
    out.delta += change;
  });
  out.delta = round(out.delta, 2);
  return out;
}

/** The scene a request points at: a scene id or name, or first, last, intro, outro. */
export function findScene(video: VideoJson, text: string): Scene {
  const lower = text.toLowerCase();
  const slugOf = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const scenes = video.scenes;
  const hit = scenes.find(
    (s) =>
      new RegExp(`(^|[^a-z0-9])${slugOf(s.id).replace(/-/g, "[- ]")}([^a-z0-9]|$)`).test(lower) ||
      (s.name !== undefined && s.name.length > 2 && lower.includes(s.name.toLowerCase())),
  );
  if (hit) return hit;
  if (/\b(first|opening|intro|opener)\b/.test(lower)) return scenes[0] as Scene;
  if (/\b(last|final|ending|outro|end card|closing)\b/.test(lower))
    return scenes[scenes.length - 1] as Scene;
  const ordinal = lower.match(/\b(?:scene|slide)\s+(\d+)\b/);
  if (ordinal) {
    const scene = scenes[Number(ordinal[1]) - 1];
    if (scene) return scene;
  }
  return refuse(
    `No scene in this film matches that. Its scenes are ${scenes.map((s) => s.id).join(", ")}.`,
    "Name the scene by its id, or say first or last.",
  );
}

export function secondsOf(timeline: { duration: number }[]): number {
  return timeline.reduce((a, s) => a + s.duration, 0);
}

export { clamp };

import { hashOf } from "@marketingagent/schema";
import { COMPILER_VERSION } from "./compile.js";
import type { CompiledFilm, CompiledScene } from "./types.js";

/**
 * A film is cut into segments that never overlap in time: the part of each scene that is shown
 * alone (its body), and each transition, where two scenes are on screen together. Every
 * segment renders to its own clip and is cached by a key over everything that affects it.
 */
export type SegmentSpec =
  | { kind: "body"; scene: number; fromFrame: number; frames: number; filmStart: number }
  | { kind: "transition"; index: number; fromFrame: number; frames: number; filmStart: number };

export interface FilmSegment {
  spec: SegmentSpec;
  /** Cache key. Changes when any input that affects these frames changes. */
  key: string;
  /** First frame on the film's timeline. */
  filmStart: number;
  frames: number;
  /** A readable name for logs and events, for example body:hook or transition:hook>proof. */
  label: string;
}

export interface TransitionRef {
  index: number;
  from: CompiledScene;
  to: CompiledScene;
  type: "push" | "wipe" | "cover" | "reveal" | "dissolve";
  direction: "left" | "right" | "up" | "down";
  ease: string;
  /** Frame of the outgoing scene, counted from its own start, where the overlap begins. */
  fromLocalStart: number;
  frames: number;
  filmStart: number;
}

const DEFAULT_DIRECTION = {
  push: "left",
  cover: "left",
  reveal: "left",
  wipe: "right",
  dissolve: "left",
} as const;

export function transitionRefs(film: CompiledFilm): TransitionRef[] {
  return film.timing.transitions.map((t, index) => {
    const from = film.scenes.find((s) => s.id === t.fromId);
    const to = film.scenes.find((s) => s.id === t.toId);
    if (!from || !to || t.type === "cut")
      throw new Error(`Transition ${index} refers to a scene that does not exist.`);
    return {
      index,
      from,
      to,
      type: t.type,
      direction: t.direction ?? DEFAULT_DIRECTION[t.type],
      ease: t.ease ?? film.style.motion.ease.move,
      fromLocalStart: t.startFrame - from.timing.startFrame,
      frames: t.frames,
      filmStart: t.startFrame,
    };
  });
}

const RENDER_KEY_BASE = (film: CompiledFilm) => ({
  v: COMPILER_VERSION,
  fps: film.fps,
  w: film.canvas.width,
  h: film.canvas.height,
});

/** The caption cues that touch a stretch of the film. Only these can change its pixels. */
export function captionsInWindow(film: CompiledFilm, startFrame: number, frames: number) {
  const from = startFrame / film.fps;
  const to = (startFrame + frames) / film.fps;
  return (film.captionCues ?? []).filter((cue) => cue.end > from - 0.1 && cue.start < to + 0.1);
}

function captionHash(film: CompiledFilm, startFrame: number, frames: number): string | null {
  if (!film.captions) return null;
  const cues = captionsInWindow(film, startFrame, frames);
  return cues.length === 0 ? null : hashOf({ overlay: film.captions.hash, cues });
}

export function bodyKey(
  film: CompiledFilm,
  scene: CompiledScene,
  fromFrame: number,
  frames: number,
  filmStart: number,
): string {
  return hashOf({
    ...RENDER_KEY_BASE(film),
    kind: "body",
    scene: scene.hash,
    fromFrame,
    frames,
    captions: captionHash(film, filmStart, frames),
  });
}

export function transitionKey(film: CompiledFilm, ref: TransitionRef): string {
  return hashOf({
    ...RENDER_KEY_BASE(film),
    captions: captionHash(film, ref.filmStart, ref.frames),
    kind: "transition",
    from: ref.from.hash,
    to: ref.to.hash,
    fromLocalStart: ref.fromLocalStart,
    frames: ref.frames,
    type: ref.type,
    direction: ref.direction,
    ease: ref.ease,
  });
}

/** Cuts the film into its segments, in order, covering every frame exactly once. */
export function planSegments(film: CompiledFilm): FilmSegment[] {
  const refs = transitionRefs(film);
  const segments: FilmSegment[] = [];
  film.scenes.forEach((scene, i) => {
    const incoming = refs.find((r) => r.to.index === i)?.frames ?? 0;
    const outgoing = refs.find((r) => r.from.index === i)?.frames ?? 0;
    const frames = scene.timing.frames - incoming - outgoing;
    if (frames < 0) {
      throw new Error(
        `Scene "${scene.id}" is ${scene.timing.frames} frames long but its two transitions take ${incoming + outgoing}. Lengthen the scene or shorten a transition.`,
      );
    }
    if (frames > 0) {
      segments.push({
        spec: {
          kind: "body",
          scene: i,
          fromFrame: incoming,
          frames,
          filmStart: scene.timing.startFrame + incoming,
        },
        key: bodyKey(film, scene, incoming, frames, scene.timing.startFrame + incoming),
        filmStart: scene.timing.startFrame + incoming,
        frames,
        label: `body:${scene.id}`,
      });
    }
    const next = refs.find((r) => r.from.index === i);
    if (next) {
      segments.push({
        spec: {
          kind: "transition",
          index: next.index,
          fromFrame: 0,
          frames: next.frames,
          filmStart: next.filmStart,
        },
        key: transitionKey(film, next),
        filmStart: next.filmStart,
        frames: next.frames,
        label: `transition:${next.from.id}>${next.to.id}`,
      });
    }
  });

  let cursor = 0;
  for (const segment of segments) {
    if (segment.filmStart !== cursor) {
      throw new Error(
        `The film has a gap or an overlap at frame ${cursor} (before ${segment.label}).`,
      );
    }
    cursor += segment.frames;
  }
  if (cursor !== film.timing.totalFrames) {
    throw new Error(
      `The segments cover ${cursor} frames but the film has ${film.timing.totalFrames}.`,
    );
  }
  return segments;
}

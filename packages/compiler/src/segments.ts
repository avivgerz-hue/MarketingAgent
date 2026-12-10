import type { TransitionKind } from "@marketingagent/motion";
import { hashOf } from "@marketingagent/schema";
import { COMPILER_VERSION } from "./compile.js";
import { DEFAULT_DIRECTION } from "./flow.js";
import type { CompiledFilm, CompiledMagic, CompiledScene } from "./types.js";

/**
 * A film is cut into segments that never overlap in time: the part of each scene that is shown
 * alone (its body), and each transition, where two scenes are on screen together. Every
 * segment renders to its own clip and is cached by a key over everything that affects it.
 */
export type SegmentSpec =
  | {
      kind: "body";
      scene: number;
      fromFrame: number;
      frames: number;
      filmStart: number;
      /** Sub-frames rendered per output frame, 1 when the segment gets no motion blur. */
      subframes?: number | undefined;
      /** How many of those sub-frames are blended into each output frame (the shutter). */
      window?: number | undefined;
    }
  | {
      kind: "transition";
      index: number;
      fromFrame: number;
      frames: number;
      filmStart: number;
      subframes?: number | undefined;
      window?: number | undefined;
    };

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
  type: TransitionKind;
  direction: "left" | "right" | "up" | "down";
  ease: string;
  /** Frame of the outgoing scene, counted from its own start, where the overlap begins. */
  fromLocalStart: number;
  frames: number;
  filmStart: number;
  /** What a motivated transition adds: the carrier layer, a focus, an edge. */
  magic?: CompiledMagic | undefined;
}

export function transitionRefs(film: CompiledFilm): TransitionRef[] {
  return film.timing.transitions.map((t, index) => {
    const from = film.scenes.find((s) => s.id === t.fromId);
    const to = film.scenes.find((s) => s.id === t.toId);
    if (!from || !to || t.type === "cut" || t.type === "auto")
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
      ...(film.magic?.find((m) => m.transition === index)
        ? { magic: film.magic.find((m) => m.transition === index) }
        : {}),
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
/** Whether the film has a progress bar, which rides the overlay scene on every segment. */
export function hasProgressBar(film: CompiledFilm): boolean {
  return Boolean(film.video.progress && film.video.progress.enabled !== false);
}

export function captionsInWindow(film: CompiledFilm, startFrame: number, frames: number) {
  const from = startFrame / film.fps;
  const to = (startFrame + frames) / film.fps;
  return (film.captionCues ?? []).filter((cue) => cue.end > from - 0.1 && cue.start < to + 0.1);
}

function captionHash(film: CompiledFilm, startFrame: number, frames: number): string | null {
  if (!film.captions) return null;
  const cues = captionsInWindow(film, startFrame, frames);
  return cues.length === 0 && !hasProgressBar(film)
    ? null
    : hashOf({ overlay: film.captions.hash, cues });
}

export interface Blur {
  subframes: number;
  window: number;
}

const NO_BLUR: Blur = { subframes: 1, window: 1 };

/**
 * Motion blur by blending sub-frames: the film is rendered at several times its frame rate
 * where something moves, and `window` consecutive sub-frames are averaged into each output
 * frame. The share of the frame interval the window covers is the shutter angle over 360.
 * Bodies use 4 sub-frames and transitions 6, since transitions travel much farther per frame.
 * A window of 1 would be a sharp frame, so it means no blur and no extra cost.
 */
export function blurFor(shutterDeg: number, kind: "body" | "transition"): Blur {
  const subframes = kind === "body" ? 4 : 6;
  const window = Math.min(subframes, Math.max(1, Math.round((subframes * shutterDeg) / 360)));
  return window <= 1 ? NO_BLUR : { subframes, window };
}

/** Transitions whose motion is a real movement across the frame. Fades, masks and cuts need no blur. */
const MOVING_TRANSITIONS: ReadonlySet<string> = new Set([
  "push",
  "cover",
  "reveal",
  "match-cut",
  "zoom-through",
  "whip-pan",
  "flip",
  "shape-morph",
  "magic-move",
  "zoom-into",
  "carry",
]);

export function bodyKey(
  film: CompiledFilm,
  scene: CompiledScene,
  fromFrame: number,
  frames: number,
  filmStart: number,
  blur: Blur = NO_BLUR,
): string {
  return hashOf({
    ...RENDER_KEY_BASE(film),
    kind: "body",
    scene: scene.hash,
    fromFrame,
    frames,
    blur,
    captions: captionHash(film, filmStart, frames),
  });
}

export function transitionKey(
  film: CompiledFilm,
  ref: TransitionRef,
  blur: Blur = NO_BLUR,
): string {
  return hashOf({
    ...RENDER_KEY_BASE(film),
    blur,
    seed: film.video.meta.seed + ref.index,
    captions: captionHash(film, ref.filmStart, ref.frames),
    kind: "transition",
    from: ref.from.hash,
    to: ref.to.hash,
    fromLocalStart: ref.fromLocalStart,
    frames: ref.frames,
    type: ref.type,
    direction: ref.direction,
    ease: ref.ease,
    magic: ref.magic
      ? [ref.magic.scene?.hash, ref.magic.focus, ref.magic.edge, ref.magic.keys]
      : null,
  });
}

/** The parts of a body that move, merged and padded, as [from, to) frame ranges of the scene. */
function movingRanges(
  film: CompiledFilm,
  scene: CompiledScene,
  from: number,
  to: number,
): [number, number][] {
  const pad = 2;
  const ranges = scene.moving
    .map(([a, b]): [number, number] => [
      Math.max(from, Math.floor(a * film.fps) - pad),
      Math.min(to, Math.ceil(b * film.fps) + pad),
    ])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    // Short gaps are blurred too: a tiny sharp piece between two blurred ones is not worth a clip.
    if (last && range[0] - last[1] <= 8) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

export interface PlanOptions {
  /** Master finishing pass: motion blur by sub-frames where the pack's shutter asks for it. */
  finish?: boolean | undefined;
  /** With the finishing pass, still skip motion blur. Sharp frames cost one capture each, blurred ones several. Default true. */
  blur?: boolean | undefined;
}

/** Cuts the film into its segments, in order, covering every frame exactly once. */
export function planSegments(film: CompiledFilm, options: PlanOptions = {}): FilmSegment[] {
  const refs = transitionRefs(film);
  const segments: FilmSegment[] = [];
  const shutter = options.finish && options.blur !== false ? film.style.motion.shutter : 0;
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
      const blur = blurFor(shutter, "body");
      const end = incoming + frames;
      // Where nothing moves the body is rendered once per frame. Where something moves, in sub-frames.
      const pieces: { from: number; to: number; blur: Blur }[] = [];
      if (blur.window <= 1) pieces.push({ from: incoming, to: end, blur: NO_BLUR });
      else {
        let cursor = incoming;
        for (const [a, b] of movingRanges(film, scene, incoming, end)) {
          if (a > cursor) pieces.push({ from: cursor, to: a, blur: NO_BLUR });
          pieces.push({ from: a, to: b, blur });
          cursor = b;
        }
        if (cursor < end) pieces.push({ from: cursor, to: end, blur: NO_BLUR });
        if (pieces.length === 0) pieces.push({ from: incoming, to: end, blur: NO_BLUR });
      }
      for (const piece of pieces) {
        const pieceFrames = piece.to - piece.from;
        const filmStart = scene.timing.startFrame + piece.from;
        segments.push({
          spec: {
            kind: "body",
            scene: i,
            fromFrame: piece.from,
            frames: pieceFrames,
            filmStart,
            ...piece.blur,
          },
          key: bodyKey(film, scene, piece.from, pieceFrames, filmStart, piece.blur),
          filmStart,
          frames: pieceFrames,
          label: pieces.length === 1 ? `body:${scene.id}` : `body:${scene.id}@${piece.from}`,
        });
      }
    }
    const next = refs.find((r) => r.from.index === i);
    if (next) {
      const blur = MOVING_TRANSITIONS.has(next.type) ? blurFor(shutter, "transition") : NO_BLUR;
      segments.push({
        spec: {
          kind: "transition",
          index: next.index,
          fromFrame: 0,
          frames: next.frames,
          filmStart: next.filmStart,
          ...blur,
        },
        key: transitionKey(film, next, blur),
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

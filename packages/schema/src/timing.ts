import type {
  Duration,
  FilmTime,
  LocalTime,
  Markers,
  Scene,
  Transition,
  VideoJson,
} from "./video.js";
import type { Aspect } from "./vocab.js";
import { DEFAULT_TRANSITION_SEC, type TransitionType } from "./vocab.js";

export class TimingError extends Error {
  override name = "TimingError";
  constructor(
    message: string,
    readonly path: (string | number)[],
    readonly fix?: string,
  ) {
    super(message);
  }
}

/** Seconds to the nearest frame index. The epsilon keeps 0.1 s at 30 fps on frame 3. */
export function toFrame(seconds: number, fps: number): number {
  return Math.round(seconds * fps + 1e-9);
}

export function frameToSeconds(frame: number, fps: number): number {
  return frame / fps;
}

// ---- markers ---------------------------------------------------------------------------------

function beatsPerBar(markers: Markers | undefined): number {
  return markers?.tempo?.beatsPerBar ?? 4;
}

export function beatTime(
  markers: Markers | undefined,
  index: number,
  path: (string | number)[],
): number {
  const explicit = markers?.beats?.[index];
  if (explicit !== undefined) return explicit;
  const tempo = markers?.tempo;
  if (tempo) return (tempo.offset ?? 0) + (index * 60) / tempo.bpm;
  throw new TimingError(
    `Beat ${index} does not exist: markers has no beats list covering it and no tempo.`,
    path,
    'Add "markers.tempo" with a bpm, or list the beat times in "markers.beats".',
  );
}

type MarkerRefLike =
  | { word: number; edge?: "start" | "end" | undefined; offset?: number | undefined }
  | { beat: number; offset?: number | undefined }
  | { bar: number; offset?: number | undefined }
  | { hit: string; offset?: number | undefined };

export function resolveMarker(
  ref: MarkerRefLike,
  markers: Markers | undefined,
  path: (string | number)[],
): number {
  const offset = ref.offset ?? 0;
  if ("word" in ref) {
    const word = markers?.words?.[ref.word];
    if (!word) {
      throw new TimingError(
        `Word ${ref.word} does not exist: markers.words has ${markers?.words?.length ?? 0} entries.`,
        path,
        "Add the word timestamps to markers.words, or use seconds.",
      );
    }
    return (ref.edge === "end" ? word.end : word.start) + offset;
  }
  if ("beat" in ref) return beatTime(markers, ref.beat, path) + offset;
  if ("bar" in ref) return beatTime(markers, ref.bar * beatsPerBar(markers), path) + offset;
  const hit = markers?.hits?.[ref.hit];
  if (hit === undefined) {
    const known = Object.keys(markers?.hits ?? {});
    throw new TimingError(
      `Hit "${ref.hit}" does not exist.${known.length ? ` Known hits: ${known.join(", ")}.` : ""}`,
      path,
      'Define it under "markers.hits".',
    );
  }
  return hit + offset;
}

function secondsPerBeat(markers: Markers | undefined, path: (string | number)[]): number {
  if (markers?.tempo) return 60 / markers.tempo.bpm;
  const beats = markers?.beats;
  if (beats && beats.length >= 2)
    return ((beats.at(-1) ?? 0) - (beats[0] ?? 0)) / (beats.length - 1);
  throw new TimingError(
    "A duration in beats or bars needs a tempo.",
    path,
    'Add "markers.tempo" with a bpm.',
  );
}

export function resolveDuration(
  duration: Duration,
  markers: Markers | undefined,
  path: (string | number)[],
): number {
  if (typeof duration === "number") return duration;
  const beat = secondsPerBeat(markers, path);
  if ("beats" in duration) return duration.beats * beat;
  return duration.bars * beatsPerBar(markers) * beat;
}

// ---- scenes ----------------------------------------------------------------------------------

export interface ResolvedScene {
  id: string;
  index: number;
  start: number;
  end: number;
  duration: number;
  startFrame: number;
  endFrame: number;
  frames: number;
}

export interface ResolvedTransition {
  fromId: string;
  toId: string;
  type: TransitionType;
  direction: Transition["direction"];
  ease: Transition["ease"];
  /** The layer key a motivated transition is built around. */
  key?: string | undefined;
  startFrame: number;
  endFrame: number;
  frames: number;
  seconds: number;
}

export interface ResolvedTiming {
  fps: number;
  scenes: ResolvedScene[];
  transitions: ResolvedTransition[];
  totalFrames: number;
  duration: number;
}

export function resolveTiming(video: VideoJson, fps: number): ResolvedTiming {
  const markers = video.markers;
  const resolved: ResolvedScene[] = [];
  const byId = new Map<string, ResolvedScene>();
  const transitions: ResolvedTransition[] = [];

  const filmTime = (time: FilmTime, path: (string | number)[]): number => {
    if (typeof time === "number") return time;
    if ("scene" in time) {
      const other = byId.get(time.scene);
      if (!other) {
        throw new TimingError(
          `Scene "${time.scene}" is not defined before this scene.`,
          path,
          "A scene can only refer to scenes listed above it.",
        );
      }
      return (time.edge === "start" ? other.start : other.end) + (time.offset ?? 0);
    }
    return resolveMarker(time, markers, path);
  };

  video.scenes.forEach((scene: Scene, index) => {
    const base: (string | number)[] = ["scenes", index];
    const previous = resolved[index - 1];
    const previousScene = video.scenes[index - 1];

    // The transition at the boundary with the previous scene. The incoming scene's wins.
    const transition = previous ? (scene.transitionIn ?? previousScene?.transitionOut) : undefined;
    const type: TransitionType = transition?.type ?? "cut";
    const wanted = type === "cut" ? 0 : (transition?.duration ?? DEFAULT_TRANSITION_SEC[type]);

    const startSeconds =
      scene.start !== undefined
        ? filmTime(scene.start, [...base, "start"])
        : previous
          ? previous.end - wanted
          : 0;
    const startFrame = toFrame(startSeconds, fps);

    let endSeconds: number;
    if (scene.end !== undefined) endSeconds = filmTime(scene.end, [...base, "end"]);
    else if (scene.duration !== undefined) {
      endSeconds =
        frameToSeconds(startFrame, fps) +
        resolveDuration(scene.duration, markers, [...base, "duration"]);
    } else {
      // A scene with no length of its own runs until the next scene starts, plus the overlap of
      // the transition between them. That keeps scene starts fixed whatever transition a style
      // pack picks, so the film keeps its length.
      const next = video.scenes[index + 1];
      if (next && typeof next.start === "number") {
        const link = next.transitionIn ?? scene.transitionOut;
        const linkType: TransitionType = link?.type ?? "cut";
        const overlap =
          linkType === "cut" ? 0 : (link?.duration ?? DEFAULT_TRANSITION_SEC[linkType]);
        endSeconds = next.start + overlap;
      } else {
        throw new TimingError(
          `Scene "${scene.id}" has no length.`,
          base,
          'Give it "end" or "duration", or give the next scene a "start".',
        );
      }
    }
    const endFrame = toFrame(endSeconds, fps);
    if (endFrame <= startFrame) {
      throw new TimingError(
        `Scene "${scene.id}" ends at ${frameToSeconds(endFrame, fps)} s, which is not after it starts at ${frameToSeconds(startFrame, fps)} s.`,
        base,
        "Make it at least one frame long.",
      );
    }

    const current: ResolvedScene = {
      id: scene.id,
      index,
      start: frameToSeconds(startFrame, fps),
      end: frameToSeconds(endFrame, fps),
      duration: frameToSeconds(endFrame - startFrame, fps),
      startFrame,
      endFrame,
      frames: endFrame - startFrame,
    };

    if (previous) {
      const overlap = previous.endFrame - startFrame;
      if (type === "cut" || !transition) {
        if (overlap > 0) {
          throw new TimingError(
            `Scene "${scene.id}" starts ${frameToSeconds(overlap, fps).toFixed(2)} s before "${previous.id}" ends, with no transition.`,
            [...base, "start"],
            'Add a "transitionIn" (for example {"type":"push"}) or start it where the previous scene ends.',
          );
        }
        if (overlap < 0) {
          throw new TimingError(
            `There is a ${frameToSeconds(-overlap, fps).toFixed(2)} s gap between "${previous.id}" and "${scene.id}".`,
            [...base, "start"],
            "Scenes must follow each other. Extend the previous scene or start this one where it ends.",
          );
        }
      } else {
        if (overlap < 1) {
          throw new TimingError(
            `The ${type} between "${previous.id}" and "${scene.id}" needs the scenes to overlap, but they do not.`,
            [...base, "start"],
            'Leave "start" out so the overlap is set from the transition duration.',
          );
        }
        if (
          transition.duration !== undefined &&
          Math.abs(overlap - transition.duration * fps) > 1.01
        ) {
          throw new TimingError(
            `The ${type} is ${transition.duration} s long but the scenes overlap by ${frameToSeconds(overlap, fps).toFixed(2)} s.`,
            [...base, "start"],
            'Remove the transition "duration" to use the overlap, or change the scene times to match.',
          );
        }
        if (overlap > previous.frames || overlap > current.frames) {
          throw new TimingError(
            `The ${type} (${frameToSeconds(overlap, fps).toFixed(2)} s) is longer than one of its scenes.`,
            [...base, "start"],
            "Shorten the transition or lengthen the scenes.",
          );
        }
        transitions.push({
          fromId: previous.id,
          toId: scene.id,
          type,
          direction: transition.direction,
          ease: transition.ease,
          ...(transition.key ? { key: transition.key } : {}),
          startFrame,
          endFrame: previous.endFrame,
          frames: overlap,
          seconds: frameToSeconds(overlap, fps),
        });
      }
    }

    resolved.push(current);
    byId.set(scene.id, current);
  });

  const totalFrames = Math.max(...resolved.map((s) => s.endFrame));
  const duration = frameToSeconds(totalFrames, fps);
  if (
    video.meta.duration !== undefined &&
    Math.abs(video.meta.duration - duration) > 1 / fps + 1e-9
  ) {
    throw new TimingError(
      `meta.duration is ${video.meta.duration} s but the scenes end at ${duration.toFixed(3)} s.`,
      ["meta", "duration"],
      "Remove meta.duration to derive it from the scenes, or change a scene length.",
    );
  }
  return { fps, scenes: resolved, transitions, totalFrames, duration };
}

/** A time inside a scene, as seconds after the scene starts. */
export function resolveLocalTime(
  time: LocalTime,
  scene: ResolvedScene,
  markers: Markers | undefined,
  path: (string | number)[],
): number {
  if (typeof time === "number") return time;
  if ("fromEnd" in time) return scene.duration - time.fromEnd + (time.offset ?? 0);
  return resolveMarker(time, markers, path) - scene.start;
}

export type { Aspect };

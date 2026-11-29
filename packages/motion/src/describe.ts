import type { Value } from "./interpolate.js";
import { runScene, type ScenePlan, type Unit } from "./presets.js";

/**
 * Reads a scene's motion without a browser. The scene's plan is run through the real runtime on
 * stand in elements, and the timeline is asked for every track it built. Graphs, motion lint and
 * the overlap check all read this, so there is only one model of what moves, and it is the one the
 * renderer uses.
 */

export interface DescribedSegment {
  start: number;
  end: number;
  from: Value;
  to: Value;
  ease: string;
}

export interface DescribedTrack {
  layer: string;
  /** The kind of piece inside the layer, or "camera" for the scene camera. */
  unit: Unit | "camera";
  /** Which piece: the first word, the third line, and so on. */
  index: number;
  property: string;
  segments: DescribedSegment[];
}

export interface TweenProblem {
  layer: string;
  message: string;
}

export interface SceneDescription {
  tracks: DescribedTrack[];
  /** Layers whose animations ask one property of one element to do two things at once. */
  conflicts: TweenProblem[];
  /** Layers whose animations could not be built (a preset that needs data the plan lacks). */
  failures: TweenProblem[];
}

/** How many pieces of each kind a layer has, so staggers expand to the real number of elements. */
export type UnitCounts = Record<string, Partial<Record<Unit, number>> | undefined>;

interface StandIn {
  readonly tag: { layer: string; unit: Unit | "camera"; index: number };
  style: { setProperty(name: string, value: string): void; getPropertyValue(name: string): string };
  textContent: string;
  getAttribute(name: string): string | null;
  closest(selector: string): null;
  querySelector(selector: string): null;
}

function standIn(layer: string, unit: Unit | "camera", index: number): StandIn {
  return {
    tag: { layer, unit, index },
    style: { setProperty() {}, getPropertyValue: () => "" },
    textContent: "",
    getAttribute: () => null,
    closest: () => null,
    querySelector: () => null,
  };
}

const isStandIn = (target: unknown): target is StandIn =>
  typeof target === "object" && target !== null && "tag" in target;

const NEUTRAL: Record<string, Value> = {
  opacity: 1,
  color: "#000000",
  filter: "blur(0px)",
  clipPath: "inset(0% 0% 0% 0%)",
  fontVariationSettings: "",
};

function readInitial(target: unknown, property: string): Value | undefined {
  const own = (target as Record<string, unknown>)[property];
  if (typeof own === "number") return own;
  return NEUTRAL[property] ?? 0;
}

const CAMERA_KEYS = new Set(["x", "y", "zoom", "rotate", "fx", "fy"]);

type Lookup = Map<string, { layer: string; unit: Unit | "camera"; count: number }>;

export function describeScene(plan: ScenePlan, counts: UnitCounts = {}): SceneDescription {
  const tracks: DescribedTrack[] = [];
  const conflicts: TweenProblem[] = [];
  const failures: TweenProblem[] = [];

  const build = (part: ScenePlan, layerId: string, lookup: Lookup) => {
    const made = new Map<string, StandIn[]>();
    const resolve = (selector: string): unknown[] => {
      const known = lookup.get(selector);
      if (!known) return [];
      let list = made.get(selector);
      if (!list) {
        list = Array.from({ length: Math.max(1, known.count) }, (_, i) =>
          standIn(known.layer, known.unit, i),
        );
        made.set(selector, list);
      }
      return list;
    };
    try {
      const tl = runScene(part, { resolve, readInitial });
      let firstCamera: unknown;
      for (const track of tl.describe()) {
        const target = track.target;
        const segments = track.segments.map((s) => ({ ...s }));
        if (isStandIn(target)) {
          tracks.push({ ...target.tag, property: track.property, segments });
        } else if (
          CAMERA_KEYS.has(track.property) &&
          typeof target === "object" &&
          target !== null &&
          "zoom" in target
        ) {
          // The first camera object is the focus plane. The others are parallax copies of it.
          firstCamera ??= target;
          if (target === firstCamera) {
            tracks.push({
              layer: "camera",
              unit: "camera",
              index: 0,
              property: track.property,
              segments,
            });
          }
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      (/Two tweens animate/.test(message) ? conflicts : failures).push({
        layer: layerId,
        message,
      });
    }
  };

  for (const layer of plan.layers) {
    const lookup: Lookup = new Map();
    lookup.set(layer.selector, { layer: layer.id, unit: "block", count: 1 });
    for (const [unit, selector] of Object.entries(layer.units)) {
      if (!selector) continue;
      lookup.set(selector, {
        layer: layer.id,
        unit: unit as Unit,
        count: counts[layer.id]?.[unit as Unit] ?? 1,
      });
    }
    build({ duration: plan.duration, offset: plan.offset, layers: [layer] }, layer.id, lookup);
  }
  if (plan.camera) {
    const lookup: Lookup = new Map();
    for (const world of [plan.camera.world, ...(plan.camera.layers ?? []).map((l) => l.world)]) {
      lookup.set(world, { layer: "camera", unit: "camera", count: 1 });
    }
    build(
      { duration: plan.duration, offset: plan.offset, layers: [], camera: plan.camera },
      "camera",
      lookup,
    );
  }
  return { tracks, conflicts, failures };
}

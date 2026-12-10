import type { Direction, PlanAnimation, PlanLayer } from "@marketingagent/motion";
import type { GenreId, Layer, Scene, StylePack, VideoJson } from "@marketingagent/schema";
import { finishTime, principlesOf } from "./defaults.js";
import type { TechniqueHint } from "./techniques.js";
import type { LayerInfo } from "./types.js";

/**
 * The choreographer. A scene says what is on screen; this decides in what order, on what beat and
 * from which side it arrives and leaves. It only fills in what the author left out: an entrance
 * with an `at` keeps it, an exit with an `at` keeps it, a `direction` is never overwritten.
 *
 * Rules, all of them visible in `motion.json` so the critic can explain a scene:
 *  - Hierarchy. Display, then headline, subhead, body, label, caption. The focal layer is the hero.
 *  - Order. `hero-first` enters the hero, then its support in reading order. `build-up` enters the
 *    support first and the hero last. The genre and the scene's place in the film choose.
 *  - Rhythm. The gap between entrances comes from the pack's motion vector, then lands on the
 *    first spoken word of the layer's own text, or on the nearest beat.
 *  - Direction. Slides and wipes arrive from the side the layer sits on in the 12 by 12 grid, and
 *    across a cut things keep travelling the way the cut goes.
 *  - Exits. In reverse hierarchy, each at 65 percent of its entrance, ending with the scene.
 */

export type ChoreoOrder = "hero-first" | "build-up";

export interface ChoreoHint {
  /** The R1 techniques for this layer: lead and follow, the emphasis beat. */
  technique?: TechniqueHint | undefined;
  inAt?: number;
  inDirection?: Direction;
  outAt?: number;
  outDuration?: number;
  outDirection?: Direction;
}

export interface ChoreoDecision {
  layer: string;
  role?: string | undefined;
  /** Position in the entrance sequence, 0 first. */
  order: number;
  at: number;
  direction?: Direction | undefined;
  exitAt?: number | undefined;
  exitDuration?: number | undefined;
  /** Why it was placed there, in a sentence a person can check. */
  reason: string;
}

export interface ChoreoSummary {
  order: ChoreoOrder;
  hero?: string | undefined;
  gap: number;
  flowIn?: Direction | undefined;
  flowOut?: Direction | undefined;
  decisions: ChoreoDecision[];
  /** Lead and follow and emphasis beats applied in this scene, by layer. */
  techniques?: Record<string, TechniqueHint> | undefined;
}

export interface ChoreoResult {
  hints: Map<string, ChoreoHint>;
  summary?: ChoreoSummary | undefined;
}

const ROLE_RANK: Record<string, number> = {
  display: 0,
  headline: 1,
  subhead: 2,
  body: 3,
  label: 4,
  caption: 5,
};

/** Genres whose middle scenes build toward an answer instead of opening with it. */
const BUILD_UP_GENRES: ReadonlySet<GenreId> = new Set<GenreId>([
  "explainer",
  "data-story",
  "code-walkthrough",
  "app-demo",
]);

/** Entrances whose direction is a real way of travelling, not a property of a mask. */
const DIRECTIONAL: ReadonlySet<string> = new Set(["slide", "wipe", "reveal", "grow"]);

const EXIT_SHARE = 0.65;
const MIN_STEP = 0.05;

export interface ChoreoInput {
  scene: Scene;
  /** The layers as authored, in order. */
  authored: readonly Layer[];
  infos: readonly LayerInfo[];
  plans: readonly PlanLayer[];
  /** Scene-local seconds. */
  duration: number;
  /** Scene start on the film clock. */
  start: number;
  style: StylePack;
  genre: GenreId | undefined;
  sceneIndex: number;
  sceneCount: number;
  markers: VideoJson["markers"];
  /** Direction content travels across the cut into this scene, and across the cut out of it. */
  flowIn: Direction | undefined;
  flowOut: Direction | undefined;
  /** Length of the transition into this scene and out of it, seconds. */
  transitionIn: number;
  transitionOut: number;
  /** Grid boxes per layer, in 12 by 12 cells (col, span, row, rows), for the anchor rule. */
  boxes: ReadonlyMap<string, { col: number; span: number; row: number; rows: number }>;
  /** Number of units of the layer's entrance, for its finishing time. */
  countOf: (layerId: string, anim: PlanAnimation) => number;
}

const normalize = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The scene-local start of the first spoken word that is also the first word of a layer's text. */
function spokenAt(input: ChoreoInput, text: string | undefined): number | undefined {
  const words = input.markers?.words;
  if (!text || !words || words.length === 0) return undefined;
  const first = normalize(text.split(/\s+/)[0] ?? "");
  if (!first) return undefined;
  const lo = input.start - 0.05;
  const hi = input.start + input.duration;
  const hit = words.find((w) => w.start >= lo && w.start < hi && normalize(w.text) === first);
  return hit ? hit.start - input.start : undefined;
}

function beatTimes(input: ChoreoInput): number[] {
  const markers = input.markers;
  if (!markers) return [];
  if (markers.beats && markers.beats.length > 0) return markers.beats;
  if (!markers.tempo) return [];
  const step = 60 / markers.tempo.bpm;
  const out: number[] = [];
  for (let t = markers.tempo.offset ?? 0; t <= input.start + input.duration + step; t += step) {
    out.push(t);
  }
  return out;
}

/** The side a layer is anchored to on the grid, as the way it should travel when it arrives. */
export function anchorDirection(box: { col: number; span: number; row: number; rows: number }) {
  const u = (box.col - 1 + box.span / 2) / 12;
  const v = (box.row - 1 + box.rows / 2) / 12;
  const du = u - 0.5;
  const dv = v - 0.5;
  if (Math.abs(du) >= Math.abs(dv) && Math.abs(du) > 0.15) {
    return { direction: (du < 0 ? "right" : "left") as Direction, side: du < 0 ? "left" : "right" };
  }
  if (Math.abs(dv) > 0.15) {
    return { direction: (dv < 0 ? "down" : "up") as Direction, side: dv < 0 ? "top" : "bottom" };
  }
  return undefined;
}

const area = (info: LayerInfo) => info.ink.w * info.ink.h;

export function choreograph(input: ChoreoInput): ChoreoResult {
  const none: ChoreoResult = { hints: new Map() };
  const setting = input.scene.choreography;
  if (setting?.order === "off") return none;

  const byId = new Map(input.infos.map((i) => [i.id, i]));
  const planOf = new Map(input.plans.map((p) => [p.id, p]));

  // The layers that are placed: they enter, and the author gave no start time.
  const placed = input.authored.filter((layer) => {
    if (layer.hidden || layer.component === "background") return false;
    return layer.in !== undefined && layer.in.at === undefined && planOf.get(layer.id)?.in;
  });
  const children = new Set(input.authored.filter((l) => l.parent).map((l) => l.id));
  const sequence = placed.filter((l) => !l.parent);
  if (sequence.length === 0 && placed.length === 0) return none;

  const principles = principlesOf(input.style);
  const infoOf = (id: string) => byId.get(id) as LayerInfo;

  // Hero: the author's focal layer, else the biggest layer on screen.
  const candidates = input.infos.filter((i) => !i.background && !i.fixed);
  const hero =
    candidates.find((i) => i.focus) ??
    [...candidates].sort((a, b) => area(b) - area(a))[0] ??
    undefined;

  const order: ChoreoOrder =
    setting?.order === "hero-first" || setting?.order === "build-up"
      ? setting.order
      : input.sceneIndex === 0 || input.sceneIndex === input.sceneCount - 1
        ? "hero-first"
        : input.genre && BUILD_UP_GENRES.has(input.genre)
          ? "build-up"
          : "hero-first";

  const rank = (layer: Layer): number => {
    const info = infoOf(layer.id);
    if (hero && layer.id === hero.id) return -1;
    if (info.role !== undefined && ROLE_RANK[info.role] !== undefined) {
      return ROLE_RANK[info.role] as number;
    }
    // Pictures and diagrams outrank decoration; small shapes and icons support.
    return info.component === "shape" || info.component === "icon" ? 7 : 6;
  };
  const position = (layer: Layer): number => {
    const box = input.boxes.get(layer.id);
    return box ? box.row * 100 + box.col : 0;
  };
  const byHierarchy = [...sequence].sort((a, b) => rank(a) - rank(b) || position(a) - position(b));
  const heroLayer = hero ? byHierarchy.find((l) => l.id === hero.id) : undefined;
  const rest = byHierarchy.filter((l) => l !== heroLayer);
  // Support reads in space: top to bottom, left to right.
  rest.sort((a, b) => position(a) - position(b));
  const ordered =
    order === "build-up"
      ? [...rest, ...(heroLayer ? [heroLayer] : [])]
      : [...(heroLayer ? [heroLayer] : []), ...rest];

  // A little breath after the scene starts, then a gap from the pack's rhythm. The gap shrinks
  // when the sequence would otherwise eat the scene.
  const lead = input.transitionIn > 0 ? Math.min(0.12, input.transitionIn * 0.2) : 0.1;
  let gap = Math.max(0.14, 0.1 + 1.2 * principles.stagger);
  const budget = Math.max(0.3, input.duration * 0.32);
  if (ordered.length > 1 && gap * (ordered.length - 1) > budget) {
    gap = Math.max(0.08, budget / (ordered.length - 1));
  }

  const beats = beatTimes(input);
  const hints = new Map<string, ChoreoHint>();
  const decisions: ChoreoDecision[] = [];
  let previous = lead - gap;
  ordered.forEach((layer, k) => {
    const info = infoOf(layer.id);
    let at = Math.max(lead, previous + gap);
    let reason = `step ${k + 1} of ${ordered.length}, ${gap.toFixed(2)} s after the one before`;
    const spoken = spokenAt(input, info.text?.value);
    if (spoken !== undefined && Math.abs(spoken - 0.06 - at) <= 0.35) {
      at = Math.max(previous + MIN_STEP, spoken - 0.06);
      reason = "lands on its first spoken word";
    } else if (beats.length > 0) {
      const target = at + input.start;
      const nearest = beats.reduce((best, b) =>
        Math.abs(b - target) < Math.abs(best - target) ? b : best,
      );
      if (Math.abs(nearest - target) <= 0.1 && nearest - input.start > previous + MIN_STEP) {
        at = nearest - input.start;
        reason = "lands on the nearest beat";
      }
    }
    at = Math.min(at, Math.max(lead, input.duration * 0.5));
    previous = at;

    const preset = planOf.get(layer.id)?.in?.preset ?? "";
    let direction: Direction | undefined;
    let because = "";
    if (layer.in?.direction === undefined && DIRECTIONAL.has(preset)) {
      const box = input.boxes.get(layer.id);
      const anchor = box ? anchorDirection(box) : undefined;
      if (k === 0 && input.flowIn) {
        direction = input.flowIn;
        because = `keeps travelling ${input.flowIn} across the cut`;
      } else if (anchor) {
        direction = anchor.direction;
        because = `anchored ${anchor.side}, so it arrives moving ${anchor.direction}`;
      }
    }
    hints.set(layer.id, {
      inAt: Number(at.toFixed(3)),
      ...(direction ? { inDirection: direction } : {}),
    });
    decisions.push({
      layer: layer.id,
      role: info.role,
      order: k,
      at: Number(at.toFixed(3)),
      direction,
      reason: [reason, because].filter(Boolean).join("; "),
    });
  });

  // Children follow their parent: overlapping action. Each level lags by the pack's follow lag.
  const depthOf = (layer: Layer): number => {
    let level = 0;
    let cursor: Layer | undefined = layer;
    while (cursor?.parent && level < 6) {
      level += 1;
      cursor = input.authored.find((l) => l.id === cursor?.parent);
    }
    return level;
  };
  for (const layer of placed) {
    if (!layer.parent) continue;
    const parentHint = hints.get(layer.parent);
    const parentAt =
      parentHint?.inAt ??
      planOf.get(layer.parent)?.in?.at ??
      input.authored.find((l) => l.id === layer.parent)?.in?.at;
    const base = typeof parentAt === "number" ? parentAt : lead;
    const at = Number((base + principles.followLag * depthOf(layer)).toFixed(3));
    hints.set(layer.id, { ...(hints.get(layer.id) ?? {}), inAt: at });
    decisions.push({
      layer: layer.id,
      role: infoOf(layer.id).role,
      order: decisions.length,
      at,
      reason: `follows "${layer.parent}" by ${(principles.followLag * depthOf(layer)).toFixed(2)} s (overlapping action)`,
    });
  }
  void children;

  // Exits: reverse hierarchy, each at 65 percent of its entrance, the last one ending with the scene.
  if (setting?.exit !== "off") {
    const leaving = input.authored.filter(
      (l) => !l.hidden && l.out !== undefined && l.out.at === undefined && planOf.get(l.id)?.out,
    );
    if (leaving.length > 0) {
      const sequenceOrder = new Map(decisions.map((d) => [d.layer, d.order]));
      const reverse =
        setting?.exit === "together"
          ? [...leaving]
          : [...leaving].sort(
              (a, b) =>
                (sequenceOrder.get(b.id) ?? -1) - (sequenceOrder.get(a.id) ?? -1) ||
                rank(b) - rank(a),
            );
      const end = input.duration;
      const exitGap = Math.max(0.06, gap * 0.6);
      const durationOf = (layer: Layer): number => {
        const entering = planOf.get(layer.id)?.in;
        const base = entering ? entering.duration : (planOf.get(layer.id)?.out?.duration ?? 0.5);
        return Math.max(0.2, base * EXIT_SHARE);
      };
      let cursor = end;
      const slots: { layer: Layer; at: number; duration: number }[] = [];
      for (const layer of [...reverse].reverse()) {
        const duration = durationOf(layer);
        const staggered = setting?.exit === "together" ? 0 : exitGap;
        const at = cursor - duration;
        slots.unshift({ layer, at, duration });
        cursor = at - staggered;
      }
      for (const slot of slots) {
        const entering = planOf.get(slot.layer.id)?.in;
        const arrives = entering ? finishTime(entering, input.countOf(slot.layer.id, entering)) : 0;
        // An exit may never start before its entrance has finished: keep the default for that layer.
        if (slot.at < arrives + 0.05) continue;
        const prior = hints.get(slot.layer.id) ?? {};
        const outPreset = planOf.get(slot.layer.id)?.out?.preset ?? "";
        const outDirection =
          slot.layer.out?.direction === undefined && DIRECTIONAL.has(outPreset) && input.flowOut
            ? input.flowOut
            : undefined;
        hints.set(slot.layer.id, {
          ...prior,
          outAt: Number(slot.at.toFixed(3)),
          outDuration: Number(slot.duration.toFixed(3)),
          ...(outDirection ? { outDirection } : {}),
        });
        const decision = decisions.find((d) => d.layer === slot.layer.id);
        const note = `leaves ${Math.round(EXIT_SHARE * 100)} percent as long as it arrived, in reverse order`;
        if (decision) {
          decision.exitAt = Number(slot.at.toFixed(3));
          decision.exitDuration = Number(slot.duration.toFixed(3));
          decision.reason += `; ${note}`;
        } else {
          decisions.push({
            layer: slot.layer.id,
            role: infoOf(slot.layer.id).role,
            order: decisions.length,
            at: 0,
            exitAt: Number(slot.at.toFixed(3)),
            exitDuration: Number(slot.duration.toFixed(3)),
            reason: note,
          });
        }
      }
    }
  }

  return {
    hints,
    summary: {
      order,
      hero: heroLayer?.id,
      gap: Number(gap.toFixed(3)),
      flowIn: input.flowIn,
      flowOut: input.flowOut,
      decisions,
    },
  };
}

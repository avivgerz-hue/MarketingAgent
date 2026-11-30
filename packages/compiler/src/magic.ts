import { cameraMapPoint, cameraStateAt, type ScenePlan } from "@marketingagent/motion";
import type { Diagnostic } from "@marketingagent/scenes";
import type {
  Animation,
  Layer,
  ResolvedTransition,
  Scene,
  StylePack,
} from "@marketingagent/schema";
import type { CompiledScene, LayerInfo } from "./types.js";

/**
 * Continuity across cuts. Three transitions are built around an object instead of around a
 * style, and all of them name the object with a layer `key`:
 *
 *  - `magic-move`: a layer with the same key in both scenes is one object. It travels on a layer
 *    of its own above the two scenes, from where it is in the old one to where it is in the new
 *    one, changing size, color and corner radius on the way. Both originals are hidden while it
 *    travels, so there is only ever one of it.
 *  - `zoom-into`: the camera dives into a keyed object of the old scene and the new scene
 *    settles out of the same point.
 *  - `carry`: a keyed shape crosses the frame and the new scene is revealed up to its centre.
 */

export const MOTIVATED_TRANSITIONS = ["magic-move", "zoom-into", "carry"] as const;
export const isMotivated = (type: string): boolean =>
  (MOTIVATED_TRANSITIONS as readonly string[]).includes(type);

export interface MagicPlan {
  /** Index into the film's transitions. */
  transition: number;
  type: (typeof MOTIVATED_TRANSITIONS)[number];
  keys: string[];
  /** The synthetic scene of the travelling object(s), when the transition has one. */
  carrier?: Scene | undefined;
  /** For zoom-into: the point of the frame the camera dives into, in canvas pixels. */
  focus?: { x: number; y: number } | undefined;
  /** For carry: how far along the way the shape's centre is at the start and at the end. */
  edge?: { from: number; to: number } | undefined;
}

export interface MagicResult {
  plans: MagicPlan[];
  /** Per scene id: layers to hide from a time (in the old scene) or until a time (in the new one). */
  hideFrom: Map<string, Map<string, number>>;
  hideUntil: Map<string, Map<string, number>>;
  diagnostics: Diagnostic[];
}

interface Context {
  scenes: readonly Scene[];
  compiled: readonly CompiledScene[];
  transitions: readonly ResolvedTransition[];
  canvas: { width: number; height: number };
  style: StylePack;
  fps: number;
  /** Direction the transition travels, for carry. */
  directionOf: (index: number) => "left" | "right" | "up" | "down";
}

const centre = (r: { x: number; y: number; w: number; h: number }) => ({
  x: r.x + r.w / 2,
  y: r.y + r.h / 2,
});

const keyed = (scene: Scene | undefined, key: string): Layer | undefined =>
  (scene?.layers ?? []).find((l) => l.key === key);

function screenRect(
  info: LayerInfo,
  plan: ScenePlan["camera"],
  at: number,
  canvas: { width: number; height: number },
) {
  if (!plan) return { ...info.ink };
  const state = cameraStateAt(plan, at);
  const a = cameraMapPoint(state, canvas, { x: info.ink.x, y: info.ink.y });
  const b = cameraMapPoint(state, canvas, {
    x: info.ink.x + info.ink.w,
    y: info.ink.y + info.ink.h,
  });
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

export function planMagic(ctx: Context): MagicResult {
  const result: MagicResult = {
    plans: [],
    hideFrom: new Map(),
    hideUntil: new Map(),
    diagnostics: [],
  };
  const sceneIndex = new Map(ctx.scenes.map((s, i) => [s.id, i]));
  const mark = (table: MagicResult["hideFrom"], scene: string, layer: string, time: number) => {
    const inner = table.get(scene) ?? new Map<string, number>();
    inner.set(layer, time);
    table.set(scene, inner);
  };

  // A key may only name one layer per scene.
  for (const scene of ctx.scenes) {
    const seen = new Map<string, string>();
    for (const layer of scene.layers ?? []) {
      if (!layer.key) continue;
      const other = seen.get(layer.key);
      if (other) {
        result.diagnostics.push({
          severity: "error",
          code: "key-duplicate",
          scene: scene.id,
          layer: layer.id,
          message: `"${layer.id}" and "${other}" both have the key "${layer.key}" in scene "${scene.id}".`,
          fix: "Give each layer of a scene its own key.",
        });
      }
      seen.set(layer.key, layer.id);
    }
  }

  ctx.transitions.forEach((t, index) => {
    if (!isMotivated(t.type)) return;
    const type = t.type as MagicPlan["type"];
    const fromIdx = sceneIndex.get(t.fromId);
    const toIdx = sceneIndex.get(t.toId);
    if (fromIdx === undefined || toIdx === undefined) return;
    const from = ctx.scenes[fromIdx] as Scene;
    const to = ctx.scenes[toIdx] as Scene;
    const fromCompiled = ctx.compiled[fromIdx] as CompiledScene;
    const toCompiled = ctx.compiled[toIdx] as CompiledScene;
    const seconds = t.seconds;
    const frame = 1 / ctx.fps;
    // The carrier is at rest on the last frame of the transition, which is one frame before the end,
    // and the new scene's own object takes over exactly there.
    const travel = Math.max(frame * 2, seconds - frame);
    const fail = (
      code: string,
      message: string,
      fix: string,
      severity: "error" | "warning" = "error",
    ) => result.diagnostics.push({ severity, code, scene: t.toId, message, fix });
    const planOf = (c: CompiledScene) =>
      c.plan({ id: "m", offsetSec: 0, durationSec: c.timing.duration }).camera;
    const infoOf = (c: CompiledScene, id: string) => c.layers.find((l) => l.id === id);
    const easeName = t.ease ?? ctx.style.motion.ease.move;

    if (type === "zoom-into") {
      const key = t.key;
      const layer = key ? keyed(from, key) : undefined;
      const info = layer ? infoOf(fromCompiled, layer.id) : undefined;
      if (!key || !layer || !info) {
        fail(
          "zoom-key-missing",
          `The zoom-into transition into "${t.toId}" needs a "key" naming a layer of "${t.fromId}", and no layer has it.`,
          'Give the layer to zoom into a "key" and put the same "key" in the transition.',
        );
        return;
      }
      const state = cameraStateAt(
        planOf(fromCompiled) ?? { size: ctx.canvas, moves: [] },
        fromCompiled.timing.duration - seconds,
      );
      const c = cameraMapPoint(state, ctx.canvas, centre(info.ink));
      result.plans.push({ transition: index, type, keys: [key], focus: c });
      return;
    }

    if (type === "carry") {
      const key = t.key;
      const layer = key ? (keyed(from, key) ?? keyed(to, key)) : undefined;
      const owner = layer && keyed(from, key as string) ? fromCompiled : toCompiled;
      const info = layer ? infoOf(owner, layer.id) : undefined;
      if (!key || !layer || !info || layer.component !== "shape") {
        fail(
          "carry-key-missing",
          `The carry transition into "${t.toId}" needs a "key" naming a shape layer, and none was found.`,
          'Give a shape layer a "key" and put the same "key" in the transition.',
        );
        return;
      }
      const dir = ctx.directionOf(index);
      const horizontal = dir === "left" || dir === "right";
      const span = horizontal ? ctx.canvas.width : ctx.canvas.height;
      const extent = horizontal ? info.ink.w : info.ink.h;
      const sign = dir === "right" || dir === "down" ? 1 : -1;
      // The shape's centre starts half its own length outside the frame and ends half outside the other side.
      const startAlong = sign > 0 ? -extent / 2 : span + extent / 2;
      const endAlong = sign > 0 ? span + extent / 2 : -extent / 2;
      const home = centre(info.ink);
      const at = (along: number) =>
        horizontal ? { cx: along - home.x, cy: 0 } : { cx: 0, cy: along - home.y };
      const morph: Animation = {
        preset: "morph",
        at: 0,
        duration: seconds,
        ease: easeName,
        unit: "block",
        morph: {
          origin: { x: home.x - info.box.x, y: home.y - info.box.y },
          from: { ...at(startAlong), sx: 1, sy: 1 },
          to: { ...at(endAlong), sx: 1, sy: 1 },
        },
      };
      const carrierLayer = {
        ...layer,
        in: undefined,
        out: undefined,
        during: [morph],
        camera: false,
        key: undefined,
      } as Layer;
      result.plans.push({
        transition: index,
        type,
        keys: [key],
        carrier: { id: `magic-${index}`, duration: seconds, layers: [carrierLayer] } as Scene,
        edge: { from: -extent / 2, to: span + extent / 2 },
      });
      // The layer the carrier was copied from steps aside while the copy crosses.
      if (owner === fromCompiled) {
        mark(
          result.hideFrom,
          t.fromId,
          layer.id,
          fromCompiled.timing.duration - seconds - frame / 2,
        );
      } else {
        mark(result.hideUntil, t.toId, layer.id, seconds - frame / 2);
      }
      return;
    }

    // magic-move
    const fromKeys = new Set((from.layers ?? []).flatMap((l) => (l.key ? [l.key] : [])));
    const shared = (to.layers ?? []).flatMap((l) => (l.key && fromKeys.has(l.key) ? [l.key] : []));
    const keys = t.key ? shared.filter((k) => k === t.key) : shared;
    if (keys.length === 0) {
      fail(
        "magic-key-missing",
        `The magic-move into "${t.toId}" has no layer key that "${t.fromId}" and "${t.toId}" share${t.key ? ` ("${t.key}")` : ""}.`,
        'Give the object a "key" in both scenes (the same string), or use another transition.',
        "warning",
      );
      return;
    }
    const layers: Layer[] = [];
    const camFrom = planOf(fromCompiled);
    const camTo = planOf(toCompiled);
    for (const key of keys) {
      const a = keyed(from, key) as Layer;
      const b = keyed(to, key) as Layer;
      const ia = infoOf(fromCompiled, a.id);
      const ib = infoOf(toCompiled, b.id);
      if (!ia || !ib) continue;
      const kindOf = (l: Layer, i: LayerInfo) =>
        l.component === "shape" ? `shape:${l.props.kind}` : i.component;
      if (kindOf(a, ia) !== kindOf(b, ib)) {
        fail(
          "magic-shape-mismatch",
          `The key "${key}" is a ${kindOf(a, ia)} in "${t.fromId}" and a ${kindOf(b, ib)} in "${t.toId}". A magic move only morphs one kind of thing into the same kind.`,
          "Make both layers the same component (and the same shape kind), or give them different keys.",
        );
        continue;
      }
      if (
        (a.component === "text" || a.component === "title") &&
        ia.text?.value !== ib.text?.value
      ) {
        fail(
          "magic-text-differs",
          `The key "${key}" has different words in "${t.fromId}" ("${ia.text?.value}") and "${t.toId}" ("${ib.text?.value}"), so the move would end in a jump.`,
          "Use the same words in both, or change the key.",
          "warning",
        );
      }
      const start = screenRect(ia, camFrom, fromCompiled.timing.duration - seconds, ctx.canvas);
      const end = screenRect(ib, camTo, seconds, ctx.canvas);
      const home = centre(ia.ink);
      const colors = (pa?: string, pb?: string): [string, string] | undefined =>
        pa && pb && pa !== "none" && pb !== "none" ? [pa, pb] : undefined;
      const zoomA = ia.ink.w > 0 ? start.w / ia.ink.w : 1;
      const zoomB = ib.ink.w > 0 ? end.w / ib.ink.w : 1;
      const morph: Animation = {
        preset: "morph",
        at: 0,
        duration: travel,
        ease: easeName,
        unit: "block",
        morph: {
          origin: { x: home.x - ia.box.x, y: home.y - ia.box.y },
          from: {
            cx: centre(start).x - home.x,
            cy: centre(start).y - home.y,
            sx: ia.ink.w > 0 ? start.w / ia.ink.w : 1,
            sy: ia.ink.h > 0 ? start.h / ia.ink.h : 1,
          },
          to: {
            cx: centre(end).x - home.x,
            cy: centre(end).y - home.y,
            sx: ia.ink.w > 0 ? end.w / ia.ink.w : 1,
            sy: ia.ink.h > 0 ? end.h / ia.ink.h : 1,
          },
          ...(a.component === "shape" && colors(ia.paint?.fill, ib.paint?.fill)
            ? { fill: colors(ia.paint?.fill, ib.paint?.fill) as [string, string] }
            : {}),
          ...((a.component === "text" || a.component === "title") &&
          colors(ia.paint?.color, ib.paint?.color)
            ? { color: colors(ia.paint?.color, ib.paint?.color) as [string, string] }
            : {}),
          ...(a.component === "shape" && a.props.kind === "rect"
            ? {
                radius: [(ia.paint?.radius ?? 0) * zoomA, (ib.paint?.radius ?? 0) * zoomB] as [
                  number,
                  number,
                ],
              }
            : {}),
        },
      };
      layers.push({
        ...a,
        in: undefined,
        out: undefined,
        during: [morph],
        camera: false,
        depth: undefined,
        key: undefined,
        focus: undefined,
      } as Layer);
      mark(result.hideFrom, t.fromId, a.id, fromCompiled.timing.duration - seconds - frame / 2);
      mark(result.hideUntil, t.toId, b.id, seconds - frame / 2);
    }
    if (layers.length > 0) {
      result.plans.push({
        transition: index,
        type,
        keys,
        carrier: { id: `magic-${index}`, duration: seconds, layers } as Scene,
      });
    }
  });
  return result;
}

import type {
  MotionAnimation,
  MotionFilm,
  MotionLayer,
  MotionScene,
} from "@marketingagent/compiler";
import { curveDistance, type EnergyTarget, measuredEnergy, smooth, targetCurve } from "./energy.js";
import { type Finding, round } from "./types.js";

/** What a genre playbook says about pace, as far as motion lint is concerned. */
export interface PaceStandard {
  cutsOnBeat: boolean;
  /** Longest stretch where nothing moves and nothing new appears. */
  deadAirSeconds: number;
  wordsPerSecond: number;
  hookWindowSeconds: number;
  /**
   * Longest stretch with nothing new to look at: no new piece, word or cut. Feed genres set it,
   * because a viewer who has seen everything on screen swipes even while it still moves.
   */
  freshSeconds?: number | undefined;
}

export const DEFAULT_PACE: PaceStandard = {
  cutsOnBeat: false,
  deadAirSeconds: 3,
  wordsPerSecond: 2.4,
  hookWindowSeconds: 2.5,
};

export interface MotionLintOptions {
  pace?: PaceStandard | undefined;
  /** The music's energy curve, or the genre's preset name. */
  energyTarget?: EnergyTarget;
  /** Whether the film has music with a beat grid to cut to. */
  hasMusic?: boolean | undefined;
}

/** Tolerances. The numbers are in docs/QUALITY_BAR.md; change them there and here together. */
export const MOTION_LIMITS = {
  simultaneousStarts: 3,
  simultaneousError: 7,
  busyHoldSec: 0.15,
  beatToleranceSec: 0.04,
  beatErrorSec: 0.08,
  energyWarn: 0.58,
  energyError: 0.72,
  heroAreaShare: 0.06,
  /** Two heroes that start within this many seconds of each other are one lump, not a sequence. */
  heroStartWindow: 0.1,
  heroOverlapSec: 0.3,
  staleWords: 14,
  clutterWords: 28,
  /** Layers that are the same kind of thing doing the same move count as one group. */
  groupMin: 3,
} as const;

const SCREEN_MOVES: ReadonlySet<string> = new Set([
  "rise",
  "slide",
  "pop",
  "drop",
  "grow",
  "bump",
  "tween",
  "assemble",
  "punch",
  "turn",
  "blur",
  "reveal",
  "wipe",
]);

const LINEAR_OK: ReadonlySet<string> = new Set([
  "drift",
  "push-in",
  "track",
  "race",
  "type",
  "count",
]);

/** Presets that move many pieces on purpose at once: a chart drawing, a diagram focusing. */
const UNISON_OK: ReadonlySet<string> = new Set([
  "draw",
  "track",
  "race",
  "fade",
  "highlight",
  "type",
  "drift",
  "push-in",
]);

/** Components built of many pieces that are meant to arrive together (a logo forming, a chart drawing). */
const COMPOSITES: ReadonlySet<string> = new Set([
  "logo",
  "chart",
  "diagram",
  "device",
  "demo",
  "code",
  "math",
  "callout",
  "illustration",
  "card",
  "scene3d",
  "character",
  "hand",
  "party",
  "social",
]);

/** Entrances that reveal rather than move: they do not pull the eye like a slide or a pop. */
const QUIET_ENTRANCES: ReadonlySet<string> = new Set([
  "rise",
  "fade",
  "type",
  "wipe",
  "reveal",
  "count",
  "draw",
  "highlight",
]);

const fmt = (t: number) => `${t.toFixed(2)} s`;

interface Ctx {
  m: MotionFilm;
  frame(t: number): number;
}

const scenesOf = (m: MotionFilm) => m.scenes;
const real = (layer: MotionLayer) => !layer.background && !layer.fixed;

/** The element the eye should go to: the author's choice, else the biggest headline, else the biggest layer. */
export function focalLayer(scene: MotionScene): MotionLayer | undefined {
  const layers = scene.layers.filter(real);
  const chosen = layers.find((l) => l.focus);
  if (chosen) return chosen;
  const heads = layers
    .filter((l) => l.text && (l.role === "display" || l.role === "headline"))
    .sort((a, b) => (b.text?.sizePx ?? 0) - (a.text?.sizePx ?? 0));
  if (heads[0]) return heads[0];
  const area = (l: MotionLayer) => l.ink.w * l.ink.h;
  return [...layers].sort((a, b) => area(b) - area(a))[0];
}

// ---- simultaneous-starts -------------------------------------------------------------------

function simultaneousStarts(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of scenesOf(ctx.m)) {
    const byFrame = new Map<number, { layer: string; index: number }[]>();
    for (const layer of scene.layers) {
      if (!real(layer) || COMPOSITES.has(layer.component)) continue;
      for (const anim of layer.animations) {
        if (anim.slot === "out" || anim.ambient || UNISON_OK.has(anim.preset)) continue;
        if (anim.preset === "assemble") continue;
        anim.starts.forEach((start, index) => {
          const frame = ctx.frame(scene.start + start);
          const list = byFrame.get(frame) ?? [];
          list.push({ layer: layer.id, index });
          byFrame.set(frame, list);
        });
      }
    }
    const groups = [...byFrame.entries()]
      .filter(([, list]) => list.length > MOTION_LIMITS.simultaneousStarts)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3);
    for (const [frame, list] of groups) {
      const names = [...new Set(list.map((e) => e.layer))];
      const first = names[0] as string;
      out.push({
        rule: "simultaneous-starts",
        source: "motion",
        severity: list.length >= MOTION_LIMITS.simultaneousError ? "error" : "warning",
        scene: scene.id,
        layer: first,
        frame,
        timeSec: round(frame / ctx.m.masterFps),
        message: `${list.length} elements start moving on frame ${frame} of scene "${scene.id}" with no stagger (${names.slice(0, 5).join(", ")}${names.length > 5 ? ", ..." : ""}). Moving together reads as one lump, not as a sequence.`,
        fix: 'Offset them by 0.04 to 0.08 s each: set "stagger" on the animation, or move each layer\'s "in.at" a little later than the one before.',
        details: { count: list.length, layers: names },
      });
    }
  }
  return out;
}

// ---- linear-easing -------------------------------------------------------------------------

function linearEasing(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of scenesOf(ctx.m)) {
    const linear: { layer: string; anim: MotionAnimation }[] = [];
    for (const layer of scene.layers) {
      if (layer.background) continue;
      for (const anim of layer.animations) {
        if (anim.ease !== "drift" || anim.ambient || LINEAR_OK.has(anim.preset)) continue;
        if (!SCREEN_MOVES.has(anim.preset)) continue;
        linear.push({ layer: layer.id, anim });
      }
    }
    for (const move of scene.camera) {
      const delta = Math.abs((move.zoom ?? 1) - 1);
      const length = move.end - move.start;
      if (move.ease === "drift" && (delta > 0.12 || (length < 2 && delta > 0.04))) {
        out.push({
          rule: "linear-easing",
          source: "motion",
          severity: "warning",
          scene: scene.id,
          layer: "camera",
          frame: ctx.frame(scene.start + move.start),
          message: `The camera move in scene "${scene.id}" (${fmt(move.start)} to ${fmt(move.end)}, zoom to ${move.zoom}) has constant speed. A fast camera move at constant speed looks mechanical.`,
          fix: 'Give the camera move an "ease" of "inOut" or "standard". Keep "drift" for slow pushes of a few percent over a whole scene.',
        });
      }
    }
    for (const { layer, anim } of linear) {
      out.push({
        rule: "linear-easing",
        source: "motion",
        severity: linear.length >= 3 ? "error" : "warning",
        scene: scene.id,
        layer,
        frame: ctx.frame(scene.start + anim.at),
        timeSec: round(scene.start + anim.at),
        message: `"${layer}" in scene "${scene.id}" moves with linear easing (${anim.slot} ${anim.preset}, ${anim.duration.toFixed(2)} s from ${fmt(anim.at)}). Constant speed looks mechanical.`,
        fix: `Remove "ease" to take the pack's own, or use "out" to arrive and "in" to leave (${anim.slot} animation of "${layer}").`,
      });
    }
  }
  return out;
}

// ---- dead-air ------------------------------------------------------------------------------

function mergeIntervals(list: [number, number][]): [number, number][] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function wordsVisibleAt(m: MotionFilm, t: number): number {
  let words = 0;
  for (const scene of m.scenes) {
    if (t < scene.start || t >= scene.end) continue;
    for (const layer of scene.layers) {
      if (layer.from + scene.start <= t && t < layer.to + scene.start) words += layer.readWords;
    }
  }
  return words;
}

export function activityIntervals(m: MotionFilm): [number, number][] {
  const list: [number, number][] = [];
  for (const scene of m.scenes) {
    list.push([scene.start, scene.start + 0.3]);
    for (const layer of scene.layers) {
      if (!real(layer)) continue;
      // A clip is footage that plays by itself the whole time it is on screen.
      if (layer.component === "clip") list.push([scene.start + layer.from, scene.start + layer.to]);
      for (const anim of layer.animations) {
        if (anim.ambient) continue;
        for (const start of anim.starts) {
          list.push([scene.start + start, scene.start + start + Math.max(0.05, anim.duration)]);
        }
      }
    }
  }
  for (const t of m.transitions) list.push([t.start, t.end]);
  // Burned in captions light up word by word: new text keeps arriving, so a captioned film is not still.
  for (const c of m.captions) list.push([c.start, c.end]);
  return mergeIntervals(list);
}

/** Presets that only move or hold what is already there: nothing new comes of them. */
const KEEPS_STILL = new Set(["drift", "push-in", "idle", "breath", "rig", "track", "shader"]);

/** Moments, and stretches, in which the viewer gets something they have not seen yet. */
export function freshIntervals(m: MotionFilm): [number, number][] {
  const list: [number, number][] = [];
  for (const scene of m.scenes) {
    list.push([scene.start, scene.start]);
    for (const layer of scene.layers) {
      if (!real(layer)) continue;
      // Footage, a typed demo and a turning 3D world show new pictures the whole time.
      if (["clip", "demo", "scene3d"].includes(layer.component)) {
        list.push([scene.start + layer.from, scene.start + layer.to]);
      }
      for (const anim of layer.animations) {
        if (anim.ambient || KEEPS_STILL.has(anim.preset)) continue;
        for (const start of anim.starts) list.push([scene.start + start, scene.start + start]);
      }
    }
  }
  for (const t of m.transitions) list.push([t.start, t.end]);
  for (const c of m.captions) list.push([c.start, c.end]);
  return mergeIntervals(list);
}

function nothingNew(ctx: Ctx, pace: PaceStandard): Finding[] {
  const limit = pace.freshSeconds;
  if (limit === undefined) return [];
  const { m } = ctx;
  const holds = m.scenes.filter((s) => s.hold).map((s) => [s.start, s.end] as [number, number]);
  const seen = mergeIntervals([...freshIntervals(m), ...holds]);
  const out: Finding[] = [];
  let cursor = 0;
  // The last stretch is a call to action holding still on purpose: it gets two seconds more.
  const ending: [number, number] = [m.duration, m.duration];
  for (const [a, b] of [...seen, ending]) {
    if (a - cursor > (a >= m.duration ? limit + 2 : limit)) {
      const mid = (a + cursor) / 2;
      const scene = m.scenes.find((s) => mid >= s.start && mid < s.end);
      out.push({
        rule: "nothing-new",
        source: "motion",
        severity: "warning",
        scene: scene?.id,
        frame: ctx.frame(cursor),
        timeSec: round(cursor),
        message: `Nothing new arrives from ${fmt(cursor)} to ${fmt(a)} (${(a - cursor).toFixed(1)} s, scene "${scene?.id}"). A feed viewer swipes after ${limit.toFixed(1)} s.`,
        fix: "Bring in the next piece earlier, cut to another shot, or shorten the scene.",
        details: { from: round(cursor), to: round(a), allowed: limit },
      });
    }
    cursor = Math.max(cursor, b);
  }
  return out;
}

function deadAir(ctx: Ctx, pace: PaceStandard): Finding[] {
  const out: Finding[] = [];
  const { m } = ctx;
  const active = activityIntervals(m);
  // A scene marked as a deliberate hold counts as activity: the author chose the stillness.
  const holds = m.scenes.filter((s) => s.hold).map((s) => [s.start, s.end] as [number, number]);
  const merged = mergeIntervals([...active, ...holds]);
  const gaps: [number, number][] = [];
  let cursor = 0;
  for (const [a, b] of merged) {
    if (a > cursor) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < m.duration) gaps.push([cursor, m.duration]);
  for (const [from, to] of gaps) {
    const isEnd = to >= m.duration - 1e-6;
    const mid = (from + to) / 2;
    const words = wordsVisibleAt(m, mid);
    const reading = words > 0 ? words / pace.wordsPerSecond + 1 : 0;
    const allowed = Math.max(pace.deadAirSeconds, reading) + (isEnd ? 1 : 0);
    const length = to - from;
    if (length <= allowed) continue;
    const scene =
      m.scenes.find((s) => mid >= s.start && mid < s.end) ?? m.scenes[m.scenes.length - 1];
    out.push({
      rule: "dead-air",
      source: "motion",
      severity: length > allowed * 1.5 ? "error" : "warning",
      scene: scene?.id,
      frame: ctx.frame(from),
      timeSec: round(from),
      message: `Nothing moves and nothing new appears from ${fmt(from)} to ${fmt(to)} (${length.toFixed(1)} s, scene "${scene?.id}"). This genre allows ${allowed.toFixed(1)} s${words > 0 ? ` with ${words} words on screen` : ""}.`,
      fix: 'Add a small supporting move or a new element in the stillness, shorten the scene, or mark it as a deliberate beat with "hold": true on the scene.',
      details: { from: round(from), to: round(to), allowed: round(allowed) },
    });
  }
  return out;
}

// ---- too-busy ------------------------------------------------------------------------------

function tooBusy(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const { m } = ctx;
  const step = 1 / m.masterFps;
  for (const scene of scenesOf(ctx.m)) {
    const pieces: { layer: string; group: string; from: number; to: number }[] = [];
    // Layers of one kind doing one move (six tiles popping in) are one thing to the eye: a group.
    const kinds = new Map<string, Set<string>>();
    for (const layer of scene.layers) {
      if (!real(layer)) continue;
      for (const anim of layer.animations) {
        if (anim.ambient || UNISON_OK.has(anim.preset)) continue;
        const key = `${layer.component}|${layer.role ?? ""}|${anim.slot}|${anim.preset}|${Math.round(layer.ink.w / 40)}`;
        const set = kinds.get(key) ?? new Set<string>();
        set.add(layer.id);
        kinds.set(key, set);
      }
    }
    for (const layer of scene.layers) {
      if (!real(layer)) continue;
      for (const anim of layer.animations) {
        if (anim.ambient || UNISON_OK.has(anim.preset)) continue;
        const key = `${layer.component}|${layer.role ?? ""}|${anim.slot}|${anim.preset}|${Math.round(layer.ink.w / 40)}`;
        const grouped = (kinds.get(key)?.size ?? 0) >= MOTION_LIMITS.groupMin;
        // A staggered text unit is one thing moving, so the layer counts once for its whole run.
        const from = Math.min(...anim.starts);
        const to = Math.max(...anim.starts) + anim.duration;
        pieces.push({
          layer: layer.id,
          group: grouped ? key : layer.id,
          from: scene.start + from,
          to: scene.start + to,
        });
      }
    }
    if (new Set(pieces.map((p) => p.group)).size <= m.maxConcurrent) continue;
    let run: { from: number; to: number; peak: number; at: number; layers: string[] } | undefined;
    const runs: NonNullable<typeof run>[] = [];
    for (let t = scene.start; t < scene.end; t += step) {
      const live = pieces.filter((p) => p.from <= t && t < p.to);
      const groups = new Set(live.map((p) => p.group));
      if (groups.size > m.maxConcurrent) {
        if (!run) run = { from: t, to: t, peak: 0, at: t, layers: [] };
        run.to = t + step;
        if (groups.size > run.peak) {
          run.peak = groups.size;
          run.at = t;
          run.layers = [...new Set(live.map((p) => p.layer))];
        }
      } else if (run) {
        runs.push(run);
        run = undefined;
      }
    }
    if (run) runs.push(run);
    for (const r of runs.filter((x) => x.to - x.from >= MOTION_LIMITS.busyHoldSec).slice(0, 2)) {
      out.push({
        rule: "too-busy",
        source: "motion",
        severity: r.peak > m.maxConcurrent + 3 ? "error" : "warning",
        scene: scene.id,
        layer: r.layers[0],
        frame: ctx.frame(r.at),
        timeSec: round(r.at),
        message: `${r.peak} things move at once around ${fmt(r.at)} in scene "${scene.id}" (${r.layers.slice(0, 6).join(", ")}${r.layers.length > 6 ? ", ..." : ""}). The ${m.pack} pack carries ${m.maxConcurrent}.`,
        fix: 'Spread the entrances over time (later "in.at" for some), drop the least important motion, or let some layers simply appear with no animation.',
        details: { peak: r.peak, limit: m.maxConcurrent },
      });
    }
  }
  return out;
}

// ---- missing-exit --------------------------------------------------------------------------

function missingExit(ctx: Ctx, pace: PaceStandard): Finding[] {
  const out: Finding[] = [];
  const lastScene = ctx.m.scenes.length - 1;
  for (const scene of ctx.m.scenes) {
    if (scene.index === lastScene) continue;
    const texts = scene.layers.filter((l) => real(l) && l.readWords > 0);
    for (const incoming of texts) {
      const arrives = incoming.from;
      const stale = texts.filter((old) => {
        if (old === incoming) return false;
        const hasExit = old.animations.some((a) => a.slot === "out");
        const arrived =
          Math.max(0, ...old.animations.filter((a) => a.slot === "in").map((a) => a.finish)) || 0;
        const read = (2 * old.readWords) / Math.max(1, pace.wordsPerSecond * 1.4);
        return (
          !hasExit &&
          old.to >= scene.duration - 1e-3 &&
          arrived + read <= arrives &&
          old.from < arrives
        );
      });
      const visible = stale.reduce((n, l) => n + l.readWords, 0) + incoming.readWords;
      if (stale.length >= 1 && visible > MOTION_LIMITS.staleWords) {
        const old = stale[0] as MotionLayer;
        out.push({
          rule: "missing-exit",
          source: "motion",
          severity: visible > MOTION_LIMITS.clutterWords ? "error" : "warning",
          scene: scene.id,
          layer: old.id,
          frame: ctx.frame(scene.start + arrives),
          timeSec: round(scene.start + arrives),
          message: `"${old.id}" was read long before "${incoming.id}" arrives at ${fmt(scene.start + arrives)} in scene "${scene.id}", but it never leaves, so ${visible} words are on screen at once.`,
          fix: `Give "${old.id}" an "out" animation (a quick rise or fade) that ends before "${incoming.id}" starts.`,
        });
        break;
      }
    }
  }
  return out;
}

// ---- long-straight-move, exit-slower-than-entrance -------------------------------------------

/** A straight move longer than this share of the frame width looks mechanical in a pack that arcs. */
const STRAIGHT_LIMIT = 0.3;

function principlesOfFilm(m: MotionFilm): { arc: number } {
  const arc = (m.personality?.principles as { arc?: number } | undefined)?.arc;
  return { arc: typeof arc === "number" ? arc : 0 };
}

function longStraightMoves(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  const { arc } = principlesOfFilm(ctx.m);
  if (arc < 0.08) return out;
  for (const scene of ctx.m.scenes) {
    for (const layer of scene.layers) {
      for (const anim of layer.animations) {
        if (anim.travel === undefined || anim.arc) continue;
        if (anim.travel <= STRAIGHT_LIMIT * ctx.m.canvas.width) continue;
        out.push({
          rule: "long-straight-move",
          source: "motion",
          severity: "warning",
          scene: scene.id,
          layer: layer.id,
          frame: ctx.frame(scene.start + anim.at),
          timeSec: round(scene.start + anim.at),
          message: `"${layer.id}" in scene "${scene.id}" travels ${Math.round(anim.travel)} px in a straight line (more than ${Math.round(STRAIGHT_LIMIT * 100)} percent of the frame width). The ${ctx.m.pack} pack moves on arcs, so this looks mechanical.`,
          fix: `Add "arc": ${arc.toFixed(2)} to the animation so it swings out and back, or shorten "distance".`,
          details: { travel: anim.travel, arc },
        });
      }
    }
  }
  return out;
}

function exitsSlower(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of ctx.m.scenes) {
    for (const layer of scene.layers) {
      const enter = layer.animations.find((a) => a.slot === "in");
      const leave = layer.animations.find((a) => a.slot === "out");
      if (!enter || !leave || ambientOnly(enter)) continue;
      // A hit that arrives at once (a flash, a cut in) naturally decays over a longer time.
      // A logo outro is the reveal played backwards on purpose, so it takes as long as the reveal did.
      if (layer.component === "logo") continue;
      if (enter.duration < 0.12 || leave.duration <= enter.duration * 1.05) continue;
      out.push({
        rule: "exit-slower-than-entrance",
        source: "motion",
        severity: "warning",
        scene: scene.id,
        layer: layer.id,
        frame: ctx.frame(scene.start + leave.at),
        timeSec: round(scene.start + leave.at),
        message: `"${layer.id}" in scene "${scene.id}" leaves in ${fmt(leave.duration)} but arrived in ${fmt(enter.duration)}. Exits should be quicker than entrances (about 65 percent), or the scene drags as it ends.`,
        fix: `Set the exit's "duration" to about ${fmt(enter.duration * 0.65)}, or leave it out so the choreographer sets it.`,
        details: { enter: enter.duration, leave: leave.duration },
      });
    }
  }
  return out;
}

const ambientOnly = (a: MotionAnimation) => a.ambient;

// ---- overlapping-tweens, animation-failed ---------------------------------------------------

function tweenProblems(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of ctx.m.scenes) {
    for (const c of scene.conflicts) {
      const prop = /animate "([^"]+)"/.exec(c.message)?.[1] ?? "a property";
      const times = [...c.message.matchAll(/(-?\d+(?:\.\d+)?)s to (-?\d+(?:\.\d+)?)s/g)];
      const first = Number(times[0]?.[1] ?? 0);
      const second = times[1] ? `${times[1][1]} s to ${times[1][2]} s` : "";
      out.push({
        rule: "overlapping-tweens",
        source: "motion",
        severity: "error",
        scene: scene.id,
        layer: c.layer,
        frame: ctx.frame(scene.start + first),
        timeSec: round(scene.start + first),
        message: `"${c.layer}" in scene "${scene.id}" has two animations on "${prop}" at the same time (${times[0]?.[1] ?? "?"} s to ${times[0]?.[2] ?? "?"} s and ${second}). The render would fail.`,
        fix: `Start the later animation of "${c.layer}" after the first one finishes (change "at"), or remove one of them.`,
      });
    }
    for (const f of scene.failures) {
      out.push({
        rule: "animation-failed",
        source: "motion",
        severity: "error",
        scene: scene.id,
        layer: f.layer,
        message: `The animation of "${f.layer}" in scene "${scene.id}" cannot be built: ${f.message}`,
        fix: "Fix the animation's settings (preset, unit, to, count) as the message says.",
      });
    }
  }
  return out;
}

// ---- direction-inconsistency ---------------------------------------------------------------

const AXIS: Record<string, "x" | "y"> = { left: "x", right: "x", up: "y", down: "y" };
const OPPOSITE: Record<string, string> = { left: "right", right: "left", up: "down", down: "up" };

function directions(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of ctx.m.scenes) {
    const used = new Map<string, { layer: string; at: number }[]>();
    for (const layer of scene.layers) {
      // Supporting text is an aside: a headline may drop while its subhead and label rise.
      if (
        !real(layer) ||
        (layer.text !== undefined && layer.role !== "display" && layer.role !== "headline")
      ) {
        continue;
      }
      for (const anim of layer.animations) {
        if (anim.slot !== "in" || !anim.direction) continue;
        if (!["slide", "rise", "drop"].includes(anim.preset)) continue;
        const list = used.get(anim.direction) ?? [];
        list.push({ layer: layer.id, at: anim.at });
        used.set(anim.direction, list);
      }
    }
    for (const [dir, list] of used) {
      const opposite = used.get(OPPOSITE[dir] as string);
      if (!opposite || !AXIS[dir] || dir > (OPPOSITE[dir] as string)) continue;
      const a = list[0] as { layer: string; at: number };
      const b = opposite[0] as { layer: string; at: number };
      out.push({
        rule: "direction-inconsistency",
        source: "motion",
        severity: "warning",
        scene: scene.id,
        layer: b.layer,
        frame: ctx.frame(scene.start + Math.min(a.at, b.at)),
        message: `In scene "${scene.id}" "${a.layer}" moves ${dir} while "${b.layer}" moves ${OPPOSITE[dir]}. Entrances in one scene should travel along one direction.`,
        fix: `Give "${b.layer}" the same "direction" as "${a.layer}" (${dir}), or change both to match the layout's reading direction.`,
      });
    }
  }
  return out;
}

// ---- focal-conflict ------------------------------------------------------------------------

function isHero(layer: MotionLayer, canvas: { width: number; height: number }): boolean {
  if (!real(layer)) return false;
  if (layer.focus) return true;
  if (layer.text) {
    const headline = layer.role === "display" || layer.role === "headline";
    return headline && layer.text.sizePx >= 0.06 * Math.min(canvas.width, canvas.height);
  }
  const share = (layer.ink.w * layer.ink.h) / (canvas.width * canvas.height);
  const media = [
    "device",
    "demo",
    "image",
    "clip",
    "chart",
    "diagram",
    "code",
    "logo",
    "math",
  ].includes(layer.component);
  return media && share >= MOTION_LIMITS.heroAreaShare;
}

function focalConflict(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const scene of ctx.m.scenes) {
    const heroes = scene.layers
      .filter((l) => isHero(l, ctx.m.canvas))
      .map((layer) => {
        // A masked rise or a fade is a quiet reveal; a hero move is a slide, a pop, a drop, a punch.
        const entry = layer.animations.find(
          (a) => a.slot === "in" && !a.ambient && !QUIET_ENTRANCES.has(a.preset),
        );
        return entry ? { layer, from: entry.at, to: entry.finish } : undefined;
      })
      .filter((h): h is { layer: MotionLayer; from: number; to: number } => h !== undefined);
    const together: typeof heroes = [];
    for (const a of heroes) {
      for (const b of heroes) {
        if (a === b || a.layer.id > b.layer.id) continue;
        const overlap = Math.min(a.to, b.to) - Math.max(a.from, b.from);
        if (
          Math.abs(a.from - b.from) <= MOTION_LIMITS.heroStartWindow &&
          overlap >= MOTION_LIMITS.heroOverlapSec
        ) {
          if (!together.includes(a)) together.push(a);
          if (!together.includes(b)) together.push(b);
        }
      }
    }
    if (together.length >= 2) {
      const at = Math.min(...together.map((h) => h.from));
      out.push({
        rule: "focal-conflict",
        source: "motion",
        severity: together.length >= 3 ? "error" : "warning",
        scene: scene.id,
        layer: together[0]?.layer.id,
        frame: ctx.frame(scene.start + at),
        timeSec: round(scene.start + at),
        message: `${together.length} hero elements animate together at ${fmt(scene.start + at)} in scene "${scene.id}": ${together.map((h) => h.layer.id).join(", ")}. The eye cannot follow two big moves at once.`,
        fix: 'Let one lead: start the second at least 0.4 s after the first has landed, or make it a small quiet move. Mark the lead with "focus": true. Packs do this for you with lead and follow (`techniques.follow` in motion.json) unless the scene sets "choreography": { "follow": false }.',
        details: { layers: together.map((h) => h.layer.id) },
      });
    }
  }
  return out;
}

// ---- off-beat-cut --------------------------------------------------------------------------

function offBeat(ctx: Ctx, pace: PaceStandard, hasMusic: boolean): Finding[] {
  const out: Finding[] = [];
  const { m } = ctx;
  if (!pace.cutsOnBeat || !hasMusic || m.markers.beats.length < 2) return out;
  for (const cut of m.cuts) {
    const beat = m.markers.beats.reduce((a, b) =>
      Math.abs(b - cut.time) < Math.abs(a - cut.time) ? b : a,
    );
    const delta = Math.abs(beat - cut.time);
    if (delta <= MOTION_LIMITS.beatToleranceSec) continue;
    out.push({
      rule: "off-beat-cut",
      source: "motion",
      severity: delta > MOTION_LIMITS.beatErrorSec ? "error" : "warning",
      scene: cut.scene,
      frame: ctx.frame(cut.time),
      timeSec: round(cut.time),
      message: `The ${cut.kind} into scene "${cut.scene}" lands at ${fmt(cut.time)}, ${Math.round(delta * 1000)} ms from the nearest beat (${fmt(beat)}). This genre cuts on the beat.`,
      fix: `Run \`snap\` to move the cut onto the beat, or change the length of the scene before "${cut.scene}" by ${Math.round((beat - cut.time) * 1000)} ms.`,
      details: { deltaMs: Math.round(delta * 1000), beat },
    });
  }
  return out;
}

// ---- energy-curve-mismatch -----------------------------------------------------------------

export interface EnergyFit {
  bins: number;
  measured: number[];
  target: number[];
  distance: number;
}

export function energyFit(m: MotionFilm, target: EnergyTarget): EnergyFit | undefined {
  const bins = Math.max(4, Math.min(60, Math.round(m.duration)));
  const t = targetCurve(target, m.duration, bins);
  if (t.length === 0) return undefined;
  const measured = measuredEnergy(m, bins);
  return { bins, measured, target: t, distance: curveDistance(measured, t) };
}

function energyMismatch(ctx: Ctx, target: EnergyTarget): Finding[] {
  if (ctx.m.duration < 8) return [];
  const fit = energyFit(ctx.m, target);
  if (!fit) return [];
  if (fit.distance <= MOTION_LIMITS.energyWarn) return [];
  // Name the stretch that is furthest from the target.
  const norm = (v: number[]) => {
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    return v.map((x) => (hi - lo < 1e-9 ? 0.5 : (x - lo) / (hi - lo)));
  };
  const a = norm(smooth(fit.measured, 2));
  const b = norm(fit.target);
  let worst = 0;
  let worstAt = 0;
  a.forEach((x, i) => {
    const d = Math.abs(x - (b[i] as number));
    if (d > worst) {
      worst = d;
      worstAt = i;
    }
  });
  const at = (worstAt + 0.5) * (ctx.m.duration / fit.bins);
  const scene = ctx.m.scenes.find((s) => at >= s.start && at < s.end);
  const more = (a[worstAt] as number) < (b[worstAt] as number);
  return [
    {
      rule: "energy-curve-mismatch",
      source: "motion",
      severity: fit.distance > MOTION_LIMITS.energyError ? "error" : "warning",
      scene: scene?.id,
      frame: ctx.frame(at),
      timeSec: round(at),
      message: `The film's motion energy does not follow its target curve (distance ${fit.distance.toFixed(2)}, limit ${MOTION_LIMITS.energyWarn}). It is furthest off around ${fmt(at)} in scene "${scene?.id}", where the picture is ${more ? "quieter" : "busier"} than the music.`,
      fix: more
        ? "Add motion, a faster cut or a bigger move there, or lower the music's energy at that point."
        : "Slow that stretch down: fewer simultaneous moves, longer holds, or raise the music's energy to match.",
      details: { distance: round(fit.distance) },
    },
  ];
}

// ---- entry point ---------------------------------------------------------------------------

export const MOTION_RULES = [
  "nothing-new",
  "simultaneous-starts",
  "linear-easing",
  "dead-air",
  "too-busy",
  "missing-exit",
  "overlapping-tweens",
  "animation-failed",
  "long-straight-move",
  "exit-slower-than-entrance",
  "direction-inconsistency",
  "focal-conflict",
  "off-beat-cut",
  "energy-curve-mismatch",
] as const;

export function lintMotion(m: MotionFilm, options: MotionLintOptions = {}): Finding[] {
  const pace = options.pace ?? DEFAULT_PACE;
  const ctx: Ctx = { m, frame: (t) => Math.round(t * m.masterFps) };
  return [
    ...tweenProblems(ctx),
    ...longStraightMoves(ctx),
    ...exitsSlower(ctx),
    ...simultaneousStarts(ctx),
    ...linearEasing(ctx),
    ...deadAir(ctx, pace),
    ...nothingNew(ctx, pace),
    ...tooBusy(ctx),
    ...missingExit(ctx, pace),
    ...directions(ctx),
    ...focalConflict(ctx),
    ...offBeat(ctx, pace, options.hasMusic ?? m.markers.beats.length > 1),
    ...energyMismatch(ctx, options.energyTarget),
  ];
}

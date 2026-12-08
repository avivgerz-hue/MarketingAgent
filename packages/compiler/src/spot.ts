import { easeFromName } from "@marketingagent/motion";
import { expandVideo, planForLayer } from "@marketingagent/scenes";
import type { MotionAnimation, MotionFilm, MotionLayer } from "./motion.js";
import type { CompiledFilm } from "./types.js";

/**
 * Something on the timeline a sound designer would put a sound on, with what the designer looks at:
 * how fast and how far it moves, how big it is, where it is on the frame, and exactly when the eye
 * is hit. `t` is that moment on the film clock, and a sound is placed so that its own peak lands
 * there.
 */
export interface SpotEvent {
  /** Film seconds of the visual accent: where the sound's peak must land. */
  t: number;
  kind:
    | "entrance"
    | "exit"
    | "transition"
    | "hit"
    | "counter"
    | "typing"
    | "icon"
    | "click"
    | "toast"
    | "modal"
    | "logo"
    | "swap";
  /** The preset, transition type or hit name. */
  style: string;
  /** The layer's component, for taste (a title matters more than a rule). */
  component: string;
  ref: string;
  /** 0 to 1: how much the film needs this sound. */
  importance: number;
  duration: number;
  /** Peak speed of the move as canvas short sides per second. */
  velocity: number;
  /** How far it travels, as a share of the canvas diagonal. */
  distance: number;
  /** Share of the canvas its ink covers. */
  size: number;
  /** Horizontal place, -1 left to 1 right, and vertical, -1 top to 1 bottom. */
  x: number;
  y: number;
  /** How many pieces move together (letters, words, list rows). */
  pieces: number;
  direction?: string;
  /** For counters and typing: the film time of each step, so every tick lands on a number change. */
  times?: number[];
  /** Scene the event belongs to. */
  scene: string;
}

const COMPONENT_WEIGHT: Record<string, number> = {
  title: 0.78,
  text: 0.52,
  list: 0.55,
  image: 0.62,
  icon: 0.55,
  shape: 0.3,
  device: 0.72,
  chart: 0.68,
  code: 0.45,
  logo: 0.9,
  diagram: 0.55,
  math: 0.5,
  callout: 0.5,
  illustration: 0.55,
  card: 0.6,
};

/** Where in an entrance the eye gets hit: the share of its duration. */
const ACCENT: Record<string, number> = {
  pop: 0.18,
  punch: 0.18,
  bump: 0.15,
  count: 0,
  type: 0,
  draw: 0.1,
  glitch: 0.05,
  highlight: 0.2,
  assemble: 0.5,
  turn: 0.5,
  rise: 0.3,
  slide: 0.3,
  drop: 0.45,
  grow: 0.35,
  reveal: 0.3,
  wipe: 0.35,
  blur: 0.35,
  swap: 0.3,
  axis: 0.3,
  tween: 0.35,
  animate: 0.3,
  morph: 0.4,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function eventFrom(
  motion: MotionFilm,
  sceneStart: number,
  sceneId: string,
  layer: MotionLayer,
  anim: MotionAnimation,
  kind: SpotEvent["kind"],
): SpotEvent {
  const { canvas } = motion;
  const short = Math.min(canvas.width, canvas.height);
  const diag = Math.hypot(canvas.width, canvas.height);
  const first = anim.starts.length > 0 ? Math.min(...anim.starts) : anim.at;
  const accent = ACCENT[anim.preset] ?? 0.3;
  const dur = Math.max(0.05, anim.duration);
  const area = clamp((layer.ink.w * layer.ink.h) / (canvas.width * canvas.height), 0, 1);
  const travel = anim.travel ?? 0;
  const velocity =
    travel > 0 ? (travel / short / dur) * 1.6 : (anim.preset === "pop" ? 0.9 : 0.35) / dur;
  return {
    t: r3(sceneStart + first + accent * dur),
    kind,
    style: anim.preset,
    component: layer.component,
    ref: `${sceneId}/${layer.id}`,
    importance: 0.5,
    duration: r3(dur),
    velocity: r3(velocity),
    distance: r3(clamp(travel / diag, 0, 1)),
    size: r3(area),
    x: r3(clamp(((layer.ink.x + layer.ink.w / 2) / canvas.width) * 2 - 1, -1, 1)),
    y: r3(clamp(((layer.ink.y + layer.ink.h / 2) / canvas.height) * 2 - 1, -1, 1)),
    pieces: Math.max(1, anim.count),
    ...(anim.direction ? { direction: anim.direction } : {}),
    scene: sceneId,
  };
}

/**
 * Every moment of a film that could deserve a sound, read from the motion data (what really moves,
 * when, how fast) and the authored device cursors. `sfx` decides which ones get one.
 */
export function spotEvents(
  film: CompiledFilm,
  motion: MotionFilm,
  readAsset?: (path: string) => Uint8Array,
): SpotEvent[] {
  const events: SpotEvent[] = [];
  const expanded = expandVideo(film.video, readAsset).video;
  for (const scene of motion.scenes) {
    const authored = expanded.scenes.find((s) => s.id === scene.id);
    for (const layer of scene.layers) {
      if (layer.background) continue;
      const weight = COMPONENT_WEIGHT[layer.component] ?? 0.4;
      const sizeBoost = clamp(
        Math.sqrt((layer.ink.w * layer.ink.h) / (motion.canvas.width * motion.canvas.height)),
        0,
        1,
      );
      for (const anim of layer.animations) {
        if (anim.ambient || anim.slot === "during") continue;
        if (anim.slot === "out") {
          const ev = eventFrom(motion, scene.start, scene.id, layer, anim, "exit");
          ev.t = r3(scene.start + Math.min(...anim.starts, anim.at) + 0.25 * anim.duration);
          ev.importance = r3(weight * 0.45);
          events.push(ev);
          continue;
        }
        const importance = clamp(weight * 0.7 + sizeBoost * 0.3, 0.1, 0.95);
        if (anim.preset === "count") {
          const ev = eventFrom(motion, scene.start, scene.id, layer, anim, "counter");
          const ease = easeFromName(anim.ease);
          // a counter ticks once per whole step it takes, up to a dozen, spread over the eased time
          const shown = Number.parseFloat((layer.text?.value ?? "").replace(/[^0-9.]/g, ""));
          const span = Number.isFinite(shown) ? Math.max(1, Math.min(12, Math.round(shown))) : 8;
          const start = scene.start + anim.at;
          const times: number[] = [];
          for (let k = 1; k <= span; k += 1) {
            // when the eased progress first reaches this step
            let lo = 0;
            let hi = 1;
            for (let i = 0; i < 24; i += 1) {
              const mid = (lo + hi) / 2;
              if (ease(mid) < k / span) lo = mid;
              else hi = mid;
            }
            times.push(r3(start + hi * anim.duration));
          }
          ev.t = r3(start + anim.duration);
          ev.times = times;
          ev.importance = 0.62;
          events.push(ev);
          continue;
        }
        const isText = layer.component === "text" || layer.component === "title";
        const text = layer.text?.value ?? "";
        const typing =
          isText &&
          text.length >= 12 &&
          (anim.animator === "typewriter" ||
            (anim.unit === "chars" && anim.stagger > 0 && anim.stagger <= 0.07));
        if (typing) {
          const ev = eventFrom(motion, scene.start, scene.id, layer, anim, "typing");
          ev.times = anim.starts.map((s) => r3(scene.start + s));
          ev.t = ev.times[0] ?? ev.t;
          ev.importance = 0.45;
          events.push(ev);
          continue;
        }
        const kind: SpotEvent["kind"] =
          layer.component === "logo" ? "logo" : layer.component === "icon" ? "icon" : "entrance";
        const ev = eventFrom(motion, scene.start, scene.id, layer, anim, kind);
        ev.importance = r3(importance);
        events.push(ev);
      }
    }
    // a demo scene: its own plan says when every click, key press and screen change lands
    for (const layer of authored?.layers ?? []) {
      if (layer.component !== "demo") continue;
      const placed = scene.layers.find((l) => l.id === layer.id);
      const ink = placed?.ink ?? { x: 0, y: 0, w: motion.canvas.width, h: motion.canvas.height };
      const pan = r3(clamp(((ink.x + ink.w / 2) / motion.canvas.width) * 2 - 1, -1, 1));
      const plan = planForLayer(
        layer.props as Parameters<typeof planForLayer>[0],
        `${scene.id}/${layer.id}`,
        { energy: 0.5, weight: 0.4 },
      );
      const base = (t: number) => scene.start + t;
      const simple = (
        t: number,
        kind: SpotEvent["kind"],
        style: string,
        importance: number,
        extra: Partial<SpotEvent> = {},
      ): SpotEvent => ({
        t: r3(base(t)),
        kind,
        style,
        component: "demo",
        ref: `${scene.id}/${layer.id}:${style}@${t.toFixed(2)}`,
        importance,
        duration: 0.12,
        velocity: 0,
        distance: 0,
        size: 0.03,
        x: pan,
        y: 0,
        pieces: 1,
        scene: scene.id,
        ...extra,
      });
      for (const e of plan.events) {
        if (e.kind === "click") events.push(simple(e.t, "click", "click", 0.7));
        else if (e.kind === "swap" || e.kind === "scroll")
          events.push(
            simple(e.t, "swap", e.kind, e.kind === "swap" ? 0.38 : 0.3, {
              duration: 0.35,
              velocity: 0.5,
              distance: 0.1,
            }),
          );
      }
      // one typing event per field, so the sound is a burst and not a hundred sounds
      plan.typings.forEach((typing, n) => {
        const times = typing.frames.slice(1).map((f) => r3(base(f.t)));
        const first = times[0];
        if (first === undefined) return;
        events.push(
          simple(first - scene.start, "typing", "type", 0.5, {
            ref: `${scene.id}/${layer.id}:type${n}`,
            times,
            duration: r3((times[times.length - 1] ?? first) - first),
            pieces: times.length,
          }),
        );
      });
    }
    // device cursors, toasts and modals come from the authored props, on the scene clock
    for (const layer of authored?.layers ?? []) {
      if (layer.component !== "device") continue;
      const props = layer.props as {
        cursor?: { t: number; x: number; y: number; click?: boolean }[];
        toasts?: { t: number }[];
        modals?: { t: number }[];
      };
      const placed = scene.layers.find((l) => l.id === layer.id);
      const base = (t: number) => scene.start + t;
      const ink = placed?.ink ?? { x: 0, y: 0, w: motion.canvas.width, h: motion.canvas.height };
      const px = (u: number) => clamp(((ink.x + u * ink.w) / motion.canvas.width) * 2 - 1, -1, 1);
      for (const c of props.cursor ?? []) {
        if (!c.click) continue;
        events.push({
          t: r3(base(c.t)),
          kind: "click",
          style: "click",
          component: "device",
          ref: `${scene.id}/${layer.id}:click@${c.t}`,
          importance: 0.62,
          duration: 0.1,
          velocity: 0,
          distance: 0,
          size: 0.02,
          x: r3(px(c.x)),
          y: 0,
          pieces: 1,
          scene: scene.id,
        });
      }
      for (const [list, kind] of [
        [props.toasts, "toast"],
        [props.modals, "modal"],
      ] as const) {
        for (const item of list ?? []) {
          events.push({
            t: r3(base(item.t) + 0.12),
            kind,
            style: kind,
            component: "device",
            ref: `${scene.id}/${layer.id}:${kind}@${item.t}`,
            importance: 0.66,
            duration: 0.4,
            velocity: 0.8,
            distance: 0.15,
            size: 0.04,
            x: r3(px(0.5)),
            y: -0.5,
            pieces: 1,
            scene: scene.id,
          });
        }
      }
    }
  }
  for (const t of film.timing.transitions) {
    const mid = t.startFrame / film.fps + t.seconds / 2;
    events.push({
      t: r3(mid),
      kind: "transition",
      style: t.type,
      component: "transition",
      ref: `${t.fromId}>${t.toId}`,
      importance: 0.8,
      duration: r3(t.seconds),
      velocity: r3(1.4 / Math.max(0.2, t.seconds)),
      distance: 1,
      size: 1,
      x: t.direction === "left" ? 0.5 : t.direction === "right" ? -0.5 : 0,
      y: 0,
      pieces: 1,
      ...(t.direction ? { direction: t.direction } : {}),
      scene: t.toId,
    });
  }
  for (const [name, at] of Object.entries(film.video.markers?.hits ?? {})) {
    events.push({
      t: r3(at),
      kind: name === "logo" ? "logo" : "hit",
      style: name,
      component: "hit",
      ref: `hit:${name}`,
      importance: 1,
      duration: 0.5,
      velocity: 1,
      distance: 0,
      size: 0.6,
      x: 0,
      y: 0,
      pieces: 1,
      scene: motion.scenes.find((s) => at >= s.start && at < s.end)?.id ?? "",
    });
  }
  return events.sort((a, b) => a.t - b.t);
}

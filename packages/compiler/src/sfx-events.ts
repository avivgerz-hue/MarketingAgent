import type { PlanAnimation } from "@marketingagent/motion";
import type { CompiledFilm } from "./types.js";

/** Something on the timeline that might deserve a sound. `sfx` decides which ones get one. */
export interface SfxEvent {
  /** Seconds on the film clock. */
  t: number;
  kind: "entrance" | "exit" | "transition" | "hit" | "counter" | "typing" | "icon";
  style?: string;
  name?: string;
  /** 0 to 1: how much the film needs this sound. */
  importance: number;
  duration?: number;
  direction?: string;
  steps?: number;
  /** Where it came from, for the report: scene/layer or the marker name. */
  ref: string;
}

const IMPORTANCE: Record<string, number> = {
  title: 0.7,
  text: 0.5,
  list: 0.5,
  image: 0.6,
  icon: 0.55,
  shape: 0.3,
  device: 0.6,
  chart: 0.6,
  code: 0.4,
  logo: 0.85,
  diagram: 0.5,
  math: 0.5,
};

/**
 * The moments a sound designer would look at: things arriving and leaving, scene transitions,
 * counters ticking up, text being typed, and named hit points. Read from the compiled plans, so
 * they are the animations that really play, at the times they really play.
 */
export function sfxEvents(film: CompiledFilm): SfxEvent[] {
  const events: SfxEvent[] = [];
  film.scenes.forEach((scene, si) => {
    const source = film.video.scenes[si];
    const plan = scene.plan({ id: "x", offsetSec: 0, durationSec: scene.timing.duration });
    for (const layer of plan.layers) {
      const authored = (source?.layers ?? []).find((l) => l.id === layer.id);
      const component = authored?.component ?? "text";
      if (component === "background") continue;
      const base = IMPORTANCE[component] ?? 0.4;
      const ref = `${scene.id}/${layer.id}`;
      const entrance = layer.in;
      if (entrance) {
        const t = scene.timing.start + entrance.at;
        events.push(...fromEntrance(entrance, component, base, t, ref, authored));
      }
      if (layer.out) {
        events.push({
          t: scene.timing.start + layer.out.at,
          kind: "exit",
          style: layer.out.preset,
          importance: base * 0.5,
          ref,
          ...(layer.out.direction ? { direction: layer.out.direction } : {}),
        });
      }
    }
  });
  for (const t of film.timing.transitions) {
    events.push({
      t: t.startFrame / film.fps,
      kind: "transition",
      style: t.type,
      importance: 0.8,
      duration: t.seconds,
      ...(t.direction ? { direction: t.direction } : {}),
      ref: `${t.fromId}>${t.toId}`,
    });
  }
  for (const [name, at] of Object.entries(film.video.markers?.hits ?? {})) {
    events.push({ t: at, kind: "hit", name, importance: 1, ref: `hit:${name}` });
  }
  return events.sort((a, b) => a.t - b.t);
}

function fromEntrance(
  anim: PlanAnimation,
  component: string,
  base: number,
  t: number,
  ref: string,
  authored: { props?: unknown } | undefined,
): SfxEvent[] {
  if (anim.preset === "count") {
    // a counter ticks once per step it really takes, so 0 to 3 is three ticks and 0 to 1 is one
    const span = Math.abs((anim.count?.to ?? 10) - (anim.count?.from ?? 0));
    return [
      {
        t,
        kind: "counter",
        importance: 0.6,
        duration: anim.duration,
        steps: Math.max(1, Math.min(12, Math.round(span))),
        ref,
      },
    ];
  }
  const text = (authored?.props as { text?: string } | undefined)?.text;
  if (
    (component === "text" || component === "title") &&
    anim.unit === "chars" &&
    (anim.stagger ?? 0) > 0 &&
    (anim.stagger ?? 0) <= 0.07 &&
    text &&
    text.length >= 12
  ) {
    return [
      {
        t,
        kind: "typing",
        importance: 0.5,
        duration: Math.min(3, text.length * (anim.stagger ?? 0.05)),
        ref,
      },
    ];
  }
  return [
    {
      t,
      kind: component === "icon" ? "icon" : "entrance",
      style: anim.preset,
      importance: base,
      ref,
      ...(anim.direction ? { direction: anim.direction } : {}),
    },
  ];
}

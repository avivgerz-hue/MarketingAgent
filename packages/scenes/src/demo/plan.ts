import { createRandom, type Random } from "@marketingagent/motion";

/**
 * The demo planner. It turns what happened in a real product (steps with targets, typed text and
 * scrolls, from `capture` or from hand written hotspots) into everything a viewer sees: a cursor on
 * natural curved paths with Fitts's law timing and a slight seeded overshoot, click pulses, typing
 * with a human rhythm, smooth scrolls, a spring smoothed auto zoom camera, and callouts.
 *
 * It is a pure function of its input and a seed: the same steps give the same plan. All positions
 * are shares (0 to 1) of the screen. Times are seconds from the start of the scene.
 */

export interface ShareRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DemoAction =
  | "click"
  | "tap"
  | "hover"
  | "type"
  | "select"
  | "press"
  | "scroll"
  | "wait"
  | "look";

export interface DemoScreen {
  id: string;
  src: string;
  /** A whole page as one image, for smooth scrolling. `height` is in screen heights. */
  page?: { src: string; height: number } | undefined;
}

export interface DemoTypingFrame {
  chars: number;
  src: string;
  /** Caret x as a share of the screen width, or null for none. */
  caretX: number | null;
}

export interface DemoStepInput {
  action: DemoAction;
  /** The screen shown before the action (id from `screens`). Default: the previous step's `next`. */
  screen?: string | undefined;
  /** The screen that replaces it once the action lands. */
  next?: string | undefined;
  target?: ShareRect | undefined;
  label?: string | undefined;
  callout?: "box" | "underline" | "spotlight" | "pointer" | undefined;
  zoom?: number | "none" | undefined;
  /** Seconds the result stays on screen before the next action. Never below the reading time. */
  hold?: number | undefined;
  text?: string | undefined;
  key?: string | undefined;
  typing?: { rect: ShareRect; frames: DemoTypingFrame[] } | undefined;
  /** For scroll: from and to, in screen heights from the top of the page. */
  scroll?: { from: number; to: number } | undefined;
  /** CSS pixels of the text in the target, to judge how readable typing is. */
  fontPx?: number | undefined;
  /** The panel the target sits in. The camera frames it with the target. */
  context?: ShareRect | undefined;
}

export type DemoPace = "calm" | "normal" | "brisk";

export interface DemoInput {
  screens: DemoScreen[];
  steps: DemoStepInput[];
  /** The size the app was captured at, in CSS pixels. Distances for Fitts's law come from it. */
  viewport: { width: number; height: number };
  seed: number;
  pace?: DemoPace | undefined;
  /** The pack's largest zoom. */
  maxZoom: number;
  /** A finger instead of a pointer. */
  touch?: boolean | undefined;
  /** Seconds of the plain first screen before anything moves. */
  intro?: number | undefined;
  /** Seconds of rest after the last action. */
  outro?: number | undefined;
  /** How wide the screen is in the finished film, in pixels at 1080p scale, to judge readability. */
  screenPx?: number | undefined;
}

export interface CursorSample {
  t: number;
  x: number;
  y: number;
  /** 1 at rest, below 1 while pressed. */
  scale: number;
  opacity: number;
}

export interface CameraSample {
  t: number;
  /** The view's centre, as shares of the screen. */
  cx: number;
  cy: number;
  z: number;
}

export interface PlanSwap {
  t: number;
  screen: string;
  /** A scroll replay: the page image slides from `from` to `to` (screen heights) between t0 and t1. */
  scroll?: { src: string; height: number; from: number; to: number; t0: number; t1: number };
}

export interface PlanTyping {
  /** The field is shown (empty, focused) from here. */
  t0: number;
  /** Everything on this overlay is gone from here (the real screen has the text). */
  t1: number;
  rect: ShareRect;
  frames: { t: number; src: string; caretX: number | null }[];
  /** The last character lands. */
  tLast: number;
}

export interface PlanCallout {
  t: number;
  hold: number;
  rect: ShareRect;
  label?: string | undefined;
  kind: "box" | "underline" | "spotlight" | "pointer";
  step: number;
}

export type PlanEventKind =
  | "click"
  | "hover"
  | "type-start"
  | "key"
  | "type-end"
  | "scroll"
  | "swap"
  | "callout"
  | "zoom-in"
  | "zoom-out";

export interface PlanEvent {
  t: number;
  kind: PlanEventKind;
  step: number;
}

export interface PlanStepInfo {
  index: number;
  action: DemoAction;
  /** The cursor starts moving. */
  start: number;
  /** The action lands (click, first character, scroll start). */
  act: number;
  /** The next step may begin. */
  end: number;
  /** Seconds the result stays on screen after it lands. */
  visible: number;
  /** Seconds a viewer needs to read the label and see the result. */
  need: number;
  zoom: number;
}

export interface PlanIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  fix?: string;
}

export interface DemoPlan {
  duration: number;
  swaps: PlanSwap[];
  cursor: CursorSample[];
  clicks: { t: number; x: number; y: number }[];
  camera: CameraSample[];
  typings: PlanTyping[];
  callouts: PlanCallout[];
  events: PlanEvent[];
  steps: PlanStepInfo[];
  issues: PlanIssue[];
  /** The limits the plan was made and judged by. */
  limits: DemoLimits;
}

export interface DemoLimits {
  maxZoom: number;
  /** Shortest time a zoom move may take, seconds. */
  minZoomMove: number;
  /** Shortest time a zoomed in view may stay, seconds. */
  minZoomHold: number;
  /** Fastest the cursor may travel, shares of the screen width per second. */
  maxCursorSpeed: number;
  /** Smallest typed text, pixels at the film's resolution. */
  minTextPx: number;
}

export const DEMO_DEFAULTS = {
  minZoomMove: 0.6,
  minZoomHold: 0.6,
  maxCursorSpeed: 7,
  minTextPx: 15,
  introSec: 0.8,
  outroSec: 1.0,
  fps: 60,
  /** Natural frequency of each of the two camera springs (radians per second). */
  cameraOmega: 8,
} as const;

/** A pack's largest zoom: lively packs may go closer, heavy ones stay wider. */
export function packMaxZoom(vector: { energy: number; weight: number }, explicit?: number): number {
  if (explicit !== undefined) return explicit;
  const z = 1.7 + 0.9 * vector.energy - 0.3 * vector.weight;
  return Math.round(Math.min(2.6, Math.max(1.7, z)) * 100) / 100;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Fitts's law: seconds to hit a target of width `w` at distance `d` (pixels), for a mouse. */
export function fittsTime(d: number, w: number): number {
  const width = Math.max(8, w);
  return clamp(0.14 + 0.16 * Math.log2(d / width + 1), 0.32, 1.35);
}

/** A hand's velocity profile: quick away from rest, a long soft arrival. */
export function pointerEase(u: number): number {
  const v = clamp(u, 0, 1);
  const inOut = v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2;
  const out = 1 - (1 - v) ** 3;
  return 0.45 * inOut + 0.55 * out;
}

const smootherstep = (u: number) => {
  const v = clamp(u, 0, 1);
  return v * v * v * (v * (v * 6 - 15) + 10);
};

/** Words in a label. */
const words = (text?: string) => (text ? text.trim().split(/\s+/).filter(Boolean).length : 0);

/** Seconds a viewer needs to read a callout label and take in the result. */
export function readingTime(label?: string): number {
  const n = words(label);
  return n === 0 ? 0.9 : Math.max(0.95, 0.4 + 0.3 * n);
}

/** Normal-ish random number (Box Muller) from a seeded uniform generator. */
function gauss(rng: Random): number {
  const u = Math.max(1e-9, rng.next());
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Character times for typed text: a base speed with log normal wobble, a slightly longer beat
 * after a space and a pause after punctuation, a few quick runs, and a cap on the total.
 * Returns the time of each character, from 0.
 */
export function typingRhythm(text: string, rng: Random, pf = 1, maxTotal = 3.6): number[] {
  const chars = [...text];
  const base = 0.074 * pf;
  const times: number[] = [];
  let t = 0;
  let run = 0;
  for (const [i, c] of chars.entries()) {
    let gap = base * Math.exp(0.32 * gauss(rng));
    if (i === 0) gap = 0;
    if (run > 0) {
      gap *= 0.7;
      run -= 1;
    } else if (rng.next() < 0.1) run = rng.int(3, 6);
    if (chars[i - 1] === " ") gap += 0.035;
    if (chars[i - 1] === "," || chars[i - 1] === ";") gap += 0.14;
    if (chars[i - 1] === "." || chars[i - 1] === "!" || chars[i - 1] === "?") gap += 0.2;
    if (rng.next() < 0.035) gap += 0.16;
    t += Math.max(0.028, gap);
    times.push(t);
    void c;
  }
  const total = times[times.length - 1] ?? 0;
  if (total > maxTotal) {
    const k = maxTotal / total;
    return times.map((x) => x * k);
  }
  return times;
}

interface Window {
  from: number;
  to: number;
  /** The camera view centre and zoom this step wants. */
  cx: number;
  cy: number;
  z: number;
}

/** The two stage critically damped follower: smooth start, smooth stop, no overshoot. */
function simulateCamera(
  target: (t: number) => { cx: number; cy: number; z: number },
  duration: number,
  omega: number,
  fps: number,
): CameraSample[] {
  const dt = 1 / fps;
  const first = target(0);
  // state: [value, velocity] for each of cx, cy, ln z; two stages each.
  const mk = (v: number) => ({ a: v, av: 0, b: v, bv: 0 });
  const s = { cx: mk(first.cx), cy: mk(first.cy), z: mk(Math.log(first.z)) };
  const step = (st: ReturnType<typeof mk>, goal: number) => {
    // Stage one chases the goal; stage two chases stage one.
    st.av += (-2 * omega * st.av - omega * omega * (st.a - goal)) * dt;
    st.a += st.av * dt;
    st.bv += (-2 * omega * st.bv - omega * omega * (st.b - st.a)) * dt;
    st.b += st.bv * dt;
  };
  const out: CameraSample[] = [];
  const n = Math.ceil(duration * fps);
  for (let i = 0; i <= n; i += 1) {
    const t = i * dt;
    const g = target(t);
    step(s.cx, g.cx);
    step(s.cy, g.cy);
    step(s.z, Math.log(g.z));
    const z = Math.exp(s.z.b);
    const half = 0.5 / z;
    out.push({
      t: r3(t),
      cx: r4(clamp(s.cx.b, half, 1 - half)),
      cy: r4(clamp(s.cy.b, half, 1 - half)),
      z: r4(z),
    });
  }
  return out;
}

/** Drops samples that sit on the straight line between their neighbours. */
function decimate<T extends { t: number }>(
  samples: T[],
  value: (s: T) => number[],
  eps: number,
): T[] {
  if (samples.length <= 2) return samples;
  const out: T[] = [samples[0] as T];
  let anchor = 0;
  for (let i = 1; i < samples.length - 1; i += 1) {
    const a = samples[anchor] as T;
    const b = samples[i + 1] as T;
    const c = samples[i] as T;
    const span = b.t - a.t || 1;
    const u = (c.t - a.t) / span;
    const va = value(a);
    const vb = value(b);
    const vc = value(c);
    let worst = 0;
    for (let k = 0; k < va.length; k += 1)
      worst = Math.max(
        worst,
        Math.abs(
          (vc[k] as number) - ((va[k] as number) + ((vb[k] as number) - (va[k] as number)) * u),
        ),
      );
    if (worst > eps) {
      out.push(c);
      anchor = i;
    }
  }
  out.push(samples[samples.length - 1] as T);
  return out;
}

export function planDemo(input: DemoInput): DemoPlan {
  const rng = createRandom(input.seed);
  const pace = input.pace ?? "normal";
  const pf = pace === "calm" ? 1.25 : pace === "brisk" ? 0.82 : 1;
  const vw = input.viewport.width;
  const vh = input.viewport.height;
  const aspect = vh / vw; // screen height as a share of its width
  const touch = input.touch === true;
  const limits: DemoLimits = {
    maxZoom: input.maxZoom,
    minZoomMove: DEMO_DEFAULTS.minZoomMove,
    minZoomHold: DEMO_DEFAULTS.minZoomHold,
    maxCursorSpeed: DEMO_DEFAULTS.maxCursorSpeed,
    minTextPx: DEMO_DEFAULTS.minTextPx,
  };
  const issues: PlanIssue[] = [];
  const fps = DEMO_DEFAULTS.fps;
  const screens = new Map(input.screens.map((s) => [s.id, s]));
  const first = input.steps[0];
  const swaps: PlanSwap[] = [];
  const cursorRaw: CursorSample[] = [];
  const clicks: DemoPlan["clicks"] = [];
  const typings: PlanTyping[] = [];
  const callouts: PlanCallout[] = [];
  const events: PlanEvent[] = [];
  const infos: PlanStepInfo[] = [];
  const windows: Window[] = [];

  let current = first?.screen ?? input.screens[0]?.id ?? "";
  swaps.push({ t: 0, screen: current });
  let t = input.intro ?? DEMO_DEFAULTS.introSec;
  let cur = { x: 0.84, y: 0.88 };
  let cursorOn = false;

  const sample = (time: number, x: number, y: number, scale = 1, opacity = 1) => {
    cursorRaw.push({ t: r3(time), x: r4(x), y: r4(y), scale, opacity });
  };
  const hold = (time: number, x = cur.x, y = cur.y, scale = 1, opacity = 1) =>
    sample(time, x, y, scale, opacity);

  /** The cursor rests until `time`, then (if hidden) fades in over `fade` seconds ahead of it. */
  const reveal = (time: number) => {
    if (cursorOn) return;
    sample(0, cur.x, cur.y, 1, 0);
    sample(Math.max(0, time - 0.34), cur.x, cur.y, 1, 0);
    sample(time - 0.12, cur.x, cur.y, 1, 1);
    cursorOn = true;
  };

  /**
   * Moves the cursor to `to` starting at `t0` along a curve with Fitts's law timing and a seeded
   * overshoot on long moves. Returns the time it arrives (settled).
   */
  const move = (to: { x: number; y: number }, width: number, t0: number): number => {
    const dx = (to.x - cur.x) * vw;
    const dy = (to.y - cur.y) * vh;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) {
      hold(t0);
      return t0;
    }
    hold(t0);
    const total = fittsTime(dist, width) * pf;
    const over = dist > 320 && rng.next() < 0.6;
    const main = over ? total * 0.86 : total;
    const ux = dx / dist;
    const uy = dy / dist;
    // The aim point: past the target on a long move, then a short correction back.
    const overshoot = over ? dist * rng.range(0.025, 0.05) : 0;
    const aim = { x: to.x + (ux * overshoot) / vw, y: to.y + (uy * overshoot) / vh };
    const bend = (rng.next() < 0.5 ? -1 : 1) * rng.range(0.05, 0.13);
    const px = -uy;
    const py = ux;
    const p0 = { x: cur.x, y: cur.y };
    const p3 = aim;
    const d1 = rng.range(0.28, 0.4);
    const d2 = rng.range(0.25, 0.38);
    const p1 = {
      x: p0.x + (ux * dist * d1 + px * dist * bend) / vw,
      y: p0.y + (uy * dist * d1 + py * dist * bend) / vh,
    };
    const p2 = {
      x: p3.x - (ux * dist * d2 - px * dist * bend * 0.4) / vw,
      y: p3.y - (uy * dist * d2 - py * dist * bend * 0.4) / vh,
    };
    const n = Math.max(3, Math.ceil(main * fps));
    for (let k = 1; k <= n; k += 1) {
      const u = pointerEase(k / n);
      const a = (1 - u) ** 3;
      const b = 3 * (1 - u) ** 2 * u;
      const c = 3 * (1 - u) * u * u;
      const d = u ** 3;
      sample(
        t0 + (main * k) / n,
        a * p0.x + b * p1.x + c * p2.x + d * p3.x,
        a * p0.y + b * p1.y + c * p2.y + d * p3.y,
      );
    }
    let end = t0 + main;
    if (over) {
      const fix = total * 0.14 + 0.06;
      const m = Math.max(3, Math.ceil(fix * fps));
      for (let k = 1; k <= m; k += 1) {
        const u = smootherstep(k / m);
        sample(end + (fix * k) / m, aim.x + (to.x - aim.x) * u, aim.y + (to.y - aim.y) * u);
      }
      end += fix;
    }
    cur = { x: to.x, y: to.y };
    return end;
  };

  const press = (time: number) => {
    sample(time, cur.x, cur.y, 1);
    sample(time + 0.045, cur.x, cur.y, touch ? 0.9 : 0.8);
    sample(time + 0.15, cur.x, cur.y, touch ? 0.9 : 0.8);
    sample(time + 0.26, cur.x, cur.y, 1);
    clicks.push({ t: r3(time), x: r4(cur.x), y: r4(cur.y) });
  };

  const swapTo = (time: number, id: string | undefined, step: number) => {
    if (!id || id === current || !screens.has(id)) return;
    swaps.push({ t: r3(time), screen: id });
    events.push({ t: r3(time), kind: "swap", step });
    current = id;
  };

  const aimPoint = (rect: ShareRect, left = false): { x: number; y: number } => {
    // Not dead centre: a person lands somewhere inside the target.
    const jx = rng.range(-0.16, 0.16) * rect.w;
    const jy = rng.range(-0.14, 0.14) * rect.h;
    return {
      x: clamp(rect.x + rect.w * (left ? 0.3 : 0.5) + jx, 0.01, 0.99),
      y: clamp(rect.y + rect.h / 2 + jy, 0.01, 0.99),
    };
  };

  input.steps.forEach((step, i) => {
    const info: PlanStepInfo = {
      index: i,
      action: step.action,
      start: t,
      act: t,
      end: t,
      visible: 0,
      need: step.label ? readingTime(step.label) : 0.5,
      zoom: 1,
    };
    if (step.screen && step.screen !== current) swapTo(t, step.screen, i);
    const target = step.target;
    const needsTarget = ["click", "tap", "hover", "type", "select"].includes(step.action);
    let landed = t;
    let labelled = false;

    if (needsTarget && target) {
      reveal(t + 0.01);
      const width = Math.min(target.w * vw, target.h * vh);
      const point = aimPoint(target, step.action === "type");
      const arrive = move(point, width, t);
      // With a label, it appears as the pointer arrives and the click waits until it has been
      // read, then the label leaves just after the click.
      const clickLike = ["click", "tap", "select"].includes(step.action);
      const labelFirst = Boolean(step.label) && clickLike;
      const labelAt = Math.max(t + 0.2, arrive - 0.3);
      const act = labelFirst
        ? Math.max(arrive + 0.35, labelAt + info.need - 0.35)
        : arrive + rng.range(0.1, 0.18) * pf;
      if (labelFirst) {
        callouts.push({
          t: r3(labelAt),
          hold: r3(Math.max(info.need - 0.3, act + 0.35 - labelAt - 0.3, step.hold ?? 0)),
          rect: target,
          label: step.label,
          kind: step.callout ?? "box",
          step: i,
        });
        events.push({ t: r3(labelAt), kind: "callout", step: i });
        labelled = true;
      }
      hold(act);
      info.act = act;
      landed = act;
      if (step.action === "hover") {
        events.push({ t: r3(act), kind: "hover", step: i });
        swapTo(act + 0.06, step.next, i);
      } else if (step.action === "click" || step.action === "tap") {
        press(act);
        events.push({ t: r3(act), kind: "click", step: i });
        swapTo(act + 0.07, step.next, i);
        landed = act + 0.07;
      } else if (step.action === "select") {
        press(act);
        events.push({ t: r3(act), kind: "click", step: i });
        swapTo(act + 0.34, step.next, i);
        landed = act + 0.34;
      } else if (step.action === "type") {
        press(act);
        events.push({ t: r3(act), kind: "click", step: i });
        const text = step.text ?? "";
        const typing = step.typing;
        const t0 = act + 0.06;
        const startTyping = act + 0.38 * pf;
        if (typing && typing.frames.length > 0) {
          const times = typingRhythm(text, rng, pf);
          const chars = [...text].length;
          const frames = typing.frames.map((f) => {
            const index = clamp(f.chars, 0, chars) - 1;
            return {
              t: r3(f.chars === 0 ? t0 : startTyping + (times[index] ?? 0)),
              src: f.src,
              caretX: f.caretX,
            };
          });
          const tLast = startTyping + (times[times.length - 1] ?? 0);
          const swapAt = tLast + 0.14;
          typings.push({
            t0: r3(t0),
            t1: r3(swapAt + 0.22),
            rect: typing.rect,
            frames,
            tLast: r3(tLast),
          });
          events.push({ t: r3(startTyping), kind: "type-start", step: i });
          events.push({ t: r3(tLast), kind: "type-end", step: i });
          swapTo(swapAt, step.next, i);
          landed = swapAt;
        } else {
          swapTo(act + 0.3, step.next, i);
          landed = act + 0.3;
        }
      }
    } else if (step.action === "press") {
      const act = t + 0.3;
      info.act = act;
      events.push({ t: r3(act), kind: "key", step: i });
      swapTo(act + 0.05, step.next, i);
      landed = act + 0.05;
    } else if (step.action === "scroll") {
      const sc = step.scroll;
      const screen = screens.get(step.screen ?? current);
      const next = step.next ? screens.get(step.next) : undefined;
      const act = t + 0.25;
      info.act = act;
      events.push({ t: r3(act), kind: "scroll", step: i });
      const page = screen?.page ?? next?.page;
      if (sc && page) {
        const dist = Math.abs(sc.to - sc.from);
        const dur = clamp(0.75 + 0.7 * dist, 0.8, 1.9) * pf;
        swaps.push({
          t: r3(act - 0.001),
          screen: current,
          scroll: {
            src: page.src,
            height: page.height,
            from: sc.from,
            to: sc.to,
            t0: r3(act),
            t1: r3(act + dur),
          },
        });
        landed = act + dur;
        if (step.next && screens.has(step.next)) {
          swaps.push({ t: r3(landed + 0.02), screen: step.next });
          current = step.next;
        }
      } else {
        // No whole page captured: a quick dissolve to the scrolled screen.
        swapTo(act + 0.2, step.next, i);
        landed = act + 0.3;
      }
    } else {
      info.act = t + 0.2;
      landed = t + 0.2;
      swapTo(landed, step.next, i);
    }

    // A callout on the target when the step has a label.
    if (step.label && target && !labelled) {
      const at = landed + 0.1;
      const need = info.need;
      callouts.push({
        t: r3(at),
        hold: r3(Math.max(need, step.hold ?? 0)),
        rect: target,
        label: step.label,
        kind: step.callout ?? "box",
        step: i,
      });
      events.push({ t: r3(at), kind: "callout", step: i });
    }

    // How long the result stays before the next thing happens.
    const base = step.action === "hover" ? 0.9 : 0.55;
    const visible = Math.max(info.need, step.hold ?? 0, base);
    if (step.hold !== undefined && step.label && step.hold + 1e-6 < info.need) {
      issues.push({
        severity: "warning",
        code: "demo-action-too-brief",
        message: `Step ${i + 1} asks to hold ${step.hold} s but its label "${step.label}" needs ${info.need.toFixed(2)} s to read. It was held for ${info.need.toFixed(2)} s.`,
        fix: "Raise `hold`, or shorten the label.",
      });
    }
    info.visible = r3(visible);
    info.end = r3(landed + visible);
    t = info.end + 0.1 * pf;

    // The camera: where this step wants to look.
    const zoomWanted = step.zoom;
    let z = 1;
    let cx = 0.5;
    let cy = 0.5;
    if (target && zoomWanted !== "none" && step.action !== "scroll") {
      const fitTarget =
        typeof zoomWanted === "number"
          ? zoomWanted
          : 0.38 / Math.max(target.w, target.h * aspect * 0.8);
      const ctxRect = typeof zoomWanted === "number" ? undefined : step.context;
      // The view that holds the target and the panel it lives in, when that is a close enough view.
      let frame: ShareRect = target;
      if (ctxRect) {
        const x0 = Math.min(ctxRect.x, target.x);
        const y0 = Math.min(ctxRect.y, target.y);
        const x1 = Math.max(ctxRect.x + ctxRect.w, target.x + target.w);
        const y1 = Math.max(ctxRect.y + ctxRect.h, target.y + target.h);
        frame = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      }
      const fitFrame = ctxRect ? Math.min(1 / (frame.w * 1.12), 1 / (frame.h * 1.12)) : fitTarget;
      z = clamp(
        ctxRect ? Math.min(fitFrame, fitTarget * 1.5) : fitTarget,
        1,
        input.maxZoom * (typeof zoomWanted === "number" ? 99 : 0.82),
      );
      // Typed text must be readable: raise the zoom for it if the pack allows.
      if (step.action === "type" && step.fontPx && input.screenPx) {
        const needZoom = limits.minTextPx / ((step.fontPx * input.screenPx) / vw);
        z = Math.max(z, needZoom);
      }
      if (z > input.maxZoom) {
        if (typeof zoomWanted === "number" && zoomWanted > input.maxZoom + 0.001) {
          issues.push({
            severity: "warning",
            code: "demo-zoom-too-deep",
            message: `Step ${i + 1} asks for a ${zoomWanted}x zoom, past this pack's ${input.maxZoom}x limit. It was held at ${input.maxZoom}x.`,
            fix: "Remove `zoom` on the step or pick a pack that allows closer views.",
          });
        }
        z = input.maxZoom;
      }
      if (z < 1.18) z = 1;
      // The view is centred on the frame, then nudged so the target stays well inside it.
      cx = frame.x + frame.w / 2;
      cy = frame.y + frame.h / 2;
      if (step.action === "type" && target.w > 0.5 / z && !ctxRect) cx = target.x + 0.5 / z - 0.04;
      const tcx = target.x + target.w / 2;
      const tcy = target.y + target.h / 2;
      const reach = 0.32 / z;
      cx = clamp(cx, tcx - reach, tcx + reach);
      cy = clamp(cy, tcy - reach, tcy + reach);
    }
    info.zoom = r3(z);
    const changes = Boolean(step.next) && ["click", "tap", "select"].includes(step.action);
    windows.push({
      from: Math.max(0, info.start - 0.12),
      to: changes ? Math.min(info.end, info.act + 0.6) : info.end,
      cx,
      cy,
      z,
    });
    infos.push(info);
  });

  // The end: the cursor leaves, the film rests.
  const tail = t - 0.1 * pf;
  const outro = input.outro ?? DEMO_DEFAULTS.outroSec;
  const duration = r3(tail + outro);
  if (cursorOn) {
    hold(Math.min(duration, tail + 0.5));
    sample(Math.min(duration, tail + 0.9), cur.x, cur.y, 1, 0);
    sample(duration, cur.x, cur.y, 1, 0);
  }

  // The camera target over time: stay on a step's view until the next begins, unless the gap is long.
  const target = (time: number) => {
    let w: Window | undefined;
    for (const win of windows) if (win.from <= time) w = win;
    if (!w) return { cx: 0.5, cy: 0.5, z: 1 };
    const next = windows[windows.indexOf(w) + 1];
    const gap = next ? next.from - w.to : Number.POSITIVE_INFINITY;
    if (time > w.to && (gap > 0.7 || !next)) return { cx: 0.5, cy: 0.5, z: 1 };
    return { cx: w.cx, cy: w.cy, z: w.z };
  };
  const cameraDense = simulateCamera(target, duration, DEMO_DEFAULTS.cameraOmega, fps);
  const camera = decimate(cameraDense, (s) => [s.cx, s.cy, s.z], 0.0006);
  const cursor = decimate(
    cursorRaw.sort((a, b) => a.t - b.t),
    (s) => [s.x, s.y, s.scale, s.opacity],
    0.0004,
  );

  // Zoom events from the camera path, for sound and for the lint.
  const zoomed = cameraDense.map((s) => s.z > 1.12);
  for (let k = 1; k < cameraDense.length; k += 1) {
    const s = cameraDense[k] as CameraSample;
    if (zoomed[k] && !zoomed[k - 1])
      events.push({ t: s.t, kind: "zoom-in", step: nearestStep(infos, s.t) });
    if (!zoomed[k] && zoomed[k - 1])
      events.push({ t: s.t, kind: "zoom-out", step: nearestStep(infos, s.t) });
  }
  events.sort((a, b) => a.t - b.t);

  const plan: DemoPlan = {
    duration,
    swaps: swaps.sort((a, b) => a.t - b.t),
    cursor,
    clicks,
    camera,
    typings,
    callouts,
    events,
    steps: infos,
    issues,
    limits,
  };
  const textPx = new Map<number, number>();
  input.steps.forEach((s, i) => {
    if (s.action === "type" && s.fontPx && input.screenPx) {
      const z = infos[i]?.zoom ?? 1;
      textPx.set(i, (s.fontPx * input.screenPx * z) / vw);
    }
  });
  plan.issues.push(...lintDemoPlan(plan, { densecamera: cameraDense, textPx }));
  return plan;
}

function nearestStep(infos: PlanStepInfo[], t: number): number {
  let best = 0;
  for (const s of infos) if (s.start - 0.3 <= t) best = s.index;
  return best;
}

/**
 * The demo rules, as checks on a finished plan: the cursor never teleports, zoom stays within the
 * pack's limit, a zoom move takes at least 0.6 s and a zoomed view stays at least 0.6 s, every
 * action stays visible for its reading time, and typed text is readable at the zoom it is shown at.
 */
export function lintDemoPlan(
  plan: DemoPlan,
  extra: { densecamera?: CameraSample[]; textPx?: Map<number, number> } = {},
): PlanIssue[] {
  const out: PlanIssue[] = [];
  const { limits } = plan;

  // 1. The cursor never teleports: between samples it moves at a human speed, and a gap in the
  // samples never hides a jump.
  const visible = plan.cursor.filter((c) => c.opacity > 0.05);
  for (let k = 1; k < visible.length; k += 1) {
    const a = visible[k - 1] as CursorSample;
    const b = visible[k] as CursorSample;
    const dt = Math.max(1e-6, b.t - a.t);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const speed = dist / dt;
    const jump = dt > 0.2 && dist > 0.03;
    if (speed > limits.maxCursorSpeed || jump) {
      out.push({
        severity: "error",
        code: "demo-cursor-teleport",
        message: `The cursor jumps ${Math.round(dist * 100)} percent of the screen in ${Math.round(dt * 1000)} ms at ${a.t.toFixed(2)} s.`,
        fix: "Give the move more time: remove the step's `hold` override or lower `pace`.",
      });
      break;
    }
  }

  // 2. Zoom never exceeds the pack's maximum.
  const maxZ = Math.max(1, ...plan.camera.map((c) => c.z));
  if (maxZ > limits.maxZoom + 0.01) {
    out.push({
      severity: "error",
      code: "demo-zoom-too-deep",
      message: `The camera reaches ${maxZ.toFixed(2)}x, past this pack's limit of ${limits.maxZoom}x.`,
      fix: "Lower `maxZoom` or remove the step `zoom` that asks for it.",
    });
  }

  // 3. Every zoom in takes at least minZoomMove and then stays at least minZoomHold.
  const dense = extra.densecamera ?? plan.camera;
  let k = 0;
  while (k < dense.length - 1) {
    const s = dense[k] as CameraSample;
    const next = dense[k + 1] as CameraSample;
    if (next.z > s.z + 0.0004) {
      // A zoom in: from its start to where it settles within 3 percent of its end.
      let end = k + 1;
      while (
        end < dense.length - 1 &&
        (dense[end + 1] as CameraSample).z > (dense[end] as CameraSample).z + 0.0004
      )
        end += 1;
      const top = (dense[end] as CameraSample).z;
      const bottom = s.z;
      if (top - bottom > 0.2) {
        let settled = end;
        for (let m = k; m <= end; m += 1) {
          if ((dense[m] as CameraSample).z >= bottom + (top - bottom) * 0.97) {
            settled = m;
            break;
          }
        }
        const moveSec = (dense[settled] as CameraSample).t - s.t;
        if (moveSec < limits.minZoomMove - 1e-6) {
          out.push({
            severity: "warning",
            code: "demo-zoom-too-quick",
            message: `A zoom in at ${s.t.toFixed(2)} s takes ${moveSec.toFixed(2)} s; it should take at least ${limits.minZoomMove} s.`,
          });
        }
        // How long it stays near the top.
        let stay = end;
        while (stay < dense.length - 1 && (dense[stay + 1] as CameraSample).z >= top * 0.94)
          stay += 1;
        const holdSec = (dense[stay] as CameraSample).t - (dense[settled] as CameraSample).t;
        const atEnd = (dense[stay] as CameraSample).t >= plan.duration - 0.05;
        if (holdSec < limits.minZoomHold && !atEnd) {
          out.push({
            severity: "warning",
            code: "demo-zoom-hold-short",
            message: `The view zoomed in at ${s.t.toFixed(2)} s stays only ${holdSec.toFixed(2)} s; it should stay at least ${limits.minZoomHold} s.`,
            fix: "Give the step a longer `hold`, or merge it with its neighbour.",
          });
        }
      }
      k = end + 1;
    } else k += 1;
  }

  // 4. Every action stays visible for its reading time.
  for (const s of plan.steps) {
    if (s.visible + 1e-6 < s.need) {
      out.push({
        severity: "warning",
        code: "demo-action-too-brief",
        message: `Step ${s.index + 1} (${s.action}) is visible for ${s.visible.toFixed(2)} s; its label needs ${s.need.toFixed(2)} s.`,
        fix: "Raise the step's `hold` or shorten the label.",
      });
    }
  }

  // 5. Typed text is readable at the zoom it is shown at.
  for (const [index, px] of extra.textPx ?? []) {
    if (px < limits.minTextPx - 0.01) {
      out.push({
        severity: "warning",
        code: "demo-text-small",
        message: `Typed text in step ${index + 1} is about ${px.toFixed(0)} px tall in the film; ${limits.minTextPx} px is the least that reads.`,
        fix: "Use a larger frame (full bleed or a bigger device), or capture the app at a smaller viewport.",
      });
    }
  }
  return out;
}

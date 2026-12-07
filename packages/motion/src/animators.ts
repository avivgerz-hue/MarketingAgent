import { parseColor } from "./color.js";
import { eases, resolveEase } from "./easing.js";
import type { PlanAnimation, PlanLayer, Unit } from "./presets.js";
import { addArc } from "./principles.js";
import { createRandom, type Random } from "./random.js";
import { staggerDelays } from "./stagger.js";
import type { Timeline } from "./timeline.js";

/**
 * The kinetic typography library. An animator is a small, named, seeded piece of motion for text
 * that works on characters, words or lines. Every one is a pure function of time, has defaults
 * that come from the style pack (duration, stagger, spring), and describes itself so the critic
 * and `marketingagent animators list` can explain it without playing it.
 *
 * An animator either maps to a base preset (`alias`, resolved by the compiler, so masks and units
 * are built the usual way) or runs here with `run`.
 */

export interface AnimatorMeta {
  id: string;
  label: string;
  description: string;
  /** What it moves when `unit` is not given. */
  unit: Extract<Unit, "chars" | "words" | "lines" | "block">;
  /** Which slots it can play in. */
  slots: ("in" | "out" | "during")[];
  /** Share of the pack's base duration it takes by default. */
  durationShare: number;
  /** Which of the pack's staggers it uses: chars, words or lines. 0 for a single move. */
  stagger: "chars" | "words" | "lines" | "none";
  /** Multiplier on the pack's stagger for this animator (a typewriter wants slow keystrokes). */
  staggerScale?: number | undefined;
  /** The pack ease it uses: enter, a spring, or drift for constant speed. */
  ease: "enter" | "spring" | "drift" | "move";
  /** The share of the run after which the words can be read (the reading time model). */
  readyShare: number;
  /** 0 calm, 1 loud: how much attention it demands. */
  energy: number;
  /** Whether it draws on the seed (the same seed gives the same glyphs, order and flicker). */
  seeded: boolean;
  /** The CSS properties it moves, for motion graphs and lint. */
  properties: string[];
  /** The base preset it is built on, resolved at compile time. */
  alias?: string | undefined;
  /** Default settings an alias passes on. */
  defaults?: Partial<PlanAnimation> | undefined;
  /** Needs the text split into characters. */
  needsChars?: boolean | undefined;
}

export interface AnimatorContext {
  tl: Timeline;
  layer: PlanLayer;
  anim: PlanAnimation;
  targets: unknown[];
  entering: boolean;
  slot: "in" | "out" | "during";
  /** Absolute start of each target, seconds. */
  starts: number[];
  rand: Random;
  /** The accent or highlight color, as hex or rgb. */
  color: string;
  /** Sizes of the layer, for moves given as shares. */
  size: { width: number; height: number };
}

type Runner = (ctx: AnimatorContext) => void;

interface Styled {
  style: { setProperty(n: string, v: string): void; getPropertyValue(n: string): string };
  textContent?: string | null;
}

const asStyled = (target: unknown) => target as Styled;

/** A color as an rgb triple, for building translucent variants. */
function rgb(color: string): [number, number, number] {
  const parsed = parseColor(color);
  return parsed
    ? [Math.round(parsed.r), Math.round(parsed.g), Math.round(parsed.b)]
    : [255, 204, 0];
}
const rgba = (color: string, alpha: number) => {
  const [r, g, b] = rgb(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+=<>/";

function glyphFor(rand: Random, original: string): string {
  if (!/[A-Za-z0-9]/.test(original)) return original;
  const pool = /[a-z]/.test(original) ? GLYPHS.toLowerCase() : GLYPHS;
  return pool[Math.floor(rand.next() * pool.length)] ?? original;
}

/** Plays hidden to shown (or the reverse) on the targets with the animation's own timing. */
function play(
  ctx: AnimatorContext,
  hidden: Record<string, number | string>,
  shown: Record<string, number | string>,
  options: { ease?: string; duration?: number } = {},
): void {
  const { tl, targets, anim, entering } = ctx;
  const opts = {
    at: anim.at,
    duration: options.duration ?? anim.duration,
    ease: options.ease
      ? resolveEase(options.ease as keyof typeof eases)
      : resolveEase(anim.ease as keyof typeof eases),
    stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
  } as const;
  tl.fromTo(targets, entering ? hidden : shown, entering ? shown : hidden, opts);
}

/** An opacity ramp that finishes before the move does, so a piece never looks half there. */
function fade(ctx: AnimatorContext, share = 0.5): void {
  const { tl, targets, anim, entering } = ctx;
  const duration = anim.duration * share;
  tl.fromTo(
    targets,
    { opacity: entering ? 0 : 1 },
    { opacity: entering ? 1 : 0 },
    {
      at: entering ? anim.at : anim.at + anim.duration - duration,
      duration,
      ease: eases.out,
      stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
    },
  );
}

const leftOf = (target: unknown): number => {
  const raw = asStyled(target).style.getPropertyValue("left");
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
};

/** The text a piece shows, remembered once when the page is built. */
const originals = new WeakMap<object, string>();
function textOf(target: unknown): string {
  const el = target as { textContent?: string | null };
  let value = originals.get(target as object);
  if (value === undefined) {
    value = el.textContent ?? "";
    originals.set(target as object, value);
  }
  return value;
}

/** A share of progress of a window, clamped. */
const within = (time: number, start: number, duration: number) =>
  Math.min(1, Math.max(0, (time - start) / duration));

function sweepBackground(ctx: AnimatorContext, size: string, position: string, alpha = 1): void {
  const { tl, targets, anim, entering } = ctx;
  const paint = alpha === 1 ? ctx.color : rgba(ctx.color, alpha);
  tl.set(
    targets,
    {
      backgroundImage: `linear-gradient(${paint}, ${paint})`,
      backgroundRepeat: "no-repeat",
      backgroundPosition: position,
      backgroundSize: size,
    },
    0,
  );
  tl.fromTo(
    targets,
    { "--hs": entering ? 0 : 1 },
    { "--hs": entering ? 1 : 0 },
    {
      at: anim.at,
      duration: anim.duration,
      ease: resolveEase(anim.ease as keyof typeof eases),
      stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
    },
  );
}

const RUNNERS: Record<string, Runner> = {
  cascade: (c) => {
    play(c, { yPercent: 70, rotate: 4 }, { yPercent: 0, rotate: 0 });
    fade(c, 0.55);
  },

  typewriter: (c) => {
    // Every character appears at once, one after the other, with a caret that rides the last one.
    const { tl, targets, starts, entering } = c;
    targets.forEach((target, i) => {
      tl.fromTo(
        [target],
        { opacity: entering ? 0 : 1 },
        { opacity: entering ? 1 : 0 },
        { at: starts[i] as number, duration: 0.001 },
      );
    });
    const end = (starts[starts.length - 1] ?? c.anim.at) + 0.9;
    tl.addApplier((time) => {
      let last = -1;
      for (let i = 0; i < starts.length; i += 1) if ((starts[i] as number) <= time) last = i;
      const typing = last >= 0 && last < starts.length - 1;
      const blink = Math.floor((time - (starts[0] ?? 0)) * 2.4) % 2 === 0;
      const show = time < end && (typing || blink);
      targets.forEach((target, i) => {
        asStyled(target).style.setProperty(
          "box-shadow",
          show && i === last ? `0.06em 0 0 0 ${c.color}` : "none",
        );
      });
    });
  },

  scramble: (c) => {
    // Seeded glyph noise on every character until its own moment, then the real letter. The noise
    // changes every 45 ms, and the same time always gives the same glyph.
    const { tl, targets, starts, anim, entering } = c;
    const real = targets.map(textOf);
    tl.addApplier((time) => {
      targets.forEach((target, i) => {
        const u = within(time, starts[i] as number, anim.duration);
        const el = target as Styled;
        const original = real[i] ?? "";
        const before = u <= 0;
        const after = u >= 1;
        const hidden = entering ? before : after;
        el.style.setProperty("opacity", hidden ? "0" : "1");
        if ((entering && after) || (!entering && before)) {
          el.textContent = original;
        } else {
          const tick = Math.floor(time / 0.045);
          el.textContent = glyphFor(
            createRandom(`${anim.seed ?? 0}:scramble:${i}:${tick}`),
            original,
          );
        }
      });
    });
  },

  "split-flap": (c) => {
    // Each character flips through a few seeded glyphs, like an airport board, and lands on its own.
    const { tl, targets, starts, anim } = c;
    const real = targets.map(textOf);
    const flips = 3;
    tl.addApplier((time) => {
      targets.forEach((target, i) => {
        const u = within(time, starts[i] as number, anim.duration);
        const el = target as Styled;
        if (u <= 0) {
          el.style.setProperty("opacity", c.entering ? "0" : "1");
          el.style.setProperty("transform", "none");
          return;
        }
        if (u >= 1) {
          el.style.setProperty("opacity", c.entering ? "1" : "0");
          el.style.setProperty("transform", "none");
          el.textContent = real[i] ?? "";
          return;
        }
        const phase = u * flips;
        const k = Math.floor(phase);
        const frac = phase - k;
        const angle = frac < 0.5 ? -90 * frac * 2 : 90 * (1 - (frac - 0.5) * 2);
        const r = createRandom(`${anim.seed ?? 0}:flap:${i}:${k}`);
        el.textContent =
          k >= flips - 1 && frac > 0.5 ? (real[i] ?? "") : glyphFor(r, real[i] ?? "");
        el.style.setProperty("opacity", "1");
        el.style.setProperty("transform", `perspective(900px) rotateX(${angle.toFixed(2)}deg)`);
      });
    });
  },

  "tracking-expand": (c) => {
    // Letters start packed toward the middle of the line and open up to their places.
    const { targets } = c;
    const lefts = targets.map(leftOf);
    const mid = lefts.reduce((s, v) => s + v, 0) / (lefts.length || 1);
    const { tl, anim, entering } = c;
    const opts = {
      at: anim.at,
      duration: anim.duration,
      ease: resolveEase(anim.ease as keyof typeof eases),
    } as const;
    targets.forEach((target, i) => {
      const packed = (mid - (lefts[i] ?? 0)) * 0.7;
      tl.fromTo([target], { x: entering ? packed : 0 }, { x: entering ? 0 : packed }, opts);
    });
    fade({ ...c, anim: { ...anim, stagger: 0 } }, 0.6);
  },

  "tracking-contract": (c) => {
    // The opposite: wide and soft, drawing in to the words.
    const { targets, tl, anim, entering } = c;
    const lefts = targets.map(leftOf);
    const mid = lefts.reduce((s, v) => s + v, 0) / (lefts.length || 1);
    const opts = {
      at: anim.at,
      duration: anim.duration,
      ease: resolveEase(anim.ease as keyof typeof eases),
    } as const;
    targets.forEach((target, i) => {
      const wide = ((lefts[i] ?? 0) - mid) * 0.9;
      tl.fromTo([target], { x: entering ? wide : 0 }, { x: entering ? 0 : wide }, opts);
    });
    tl.fromTo(
      targets,
      { filter: `blur(${entering ? 10 : 0}px)` },
      { filter: `blur(${entering ? 0 : 10}px)` },
      { ...opts, duration: anim.duration * 0.8 },
    );
    fade({ ...c, anim: { ...anim, stagger: 0 } }, 0.5);
  },

  "baseline-wave": (c) => {
    // A travelling sine on the baseline, fading in and out so it never snaps.
    const { tl, targets, anim } = c;
    const amplitude = anim.amplitude ?? c.size.height * 0.08;
    const to = anim.at + anim.duration;
    targets.forEach((target, i) => {
      tl.addEffect([target], (time) => {
        if (time <= anim.at || time >= to) return undefined;
        const ramp = Math.min(1, (time - anim.at) / 0.35, (to - time) / 0.35);
        const y = Math.sin((time - anim.at) * 5.2 - i * 0.55) * amplitude * Math.max(0, ramp);
        return { pre: `translateY(${y.toFixed(3)}px)` };
      });
    });
  },

  "highlight-sweep": (c) => sweepBackground(c, "calc(var(--hs, 0) * 100%) 82%", "0 60%", 0.55),
  "underline-draw": (c) => sweepBackground(c, "calc(var(--hs, 0) * 100%) 0.07em", "0 94%"),
  "strike-through": (c) => sweepBackground(c, "calc(var(--hs, 0) * 100%) 0.06em", "0 56%"),

  "outline-to-fill": (c) => {
    const { tl, targets, anim, entering } = c;
    const opts = {
      at: anim.at,
      duration: anim.duration,
      ease: resolveEase(anim.ease as keyof typeof eases),
      stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
    } as const;
    targets.forEach((target) => {
      const base = String(tl.initialOf(target, "color") ?? "#000000");
      const parsed = parseColor(base);
      const [r, g, b] = parsed
        ? [Math.round(parsed.r), Math.round(parsed.g), Math.round(parsed.b)]
        : [0, 0, 0];
      tl.set([target], { WebkitTextStrokeColor: `rgb(${r}, ${g}, ${b})` }, 0);
      tl.fromTo(
        [target],
        {
          color: `rgba(${r}, ${g}, ${b}, ${entering ? 0 : 1})`,
          WebkitTextStrokeWidth: entering ? "0.035em" : "0em",
        },
        {
          color: `rgba(${r}, ${g}, ${b}, ${entering ? 1 : 0})`,
          WebkitTextStrokeWidth: entering ? "0em" : "0.035em",
        },
        opts,
      );
    });
  },

  "stacked-repeat": (c) => {
    // Echoes of the text fan out behind it and fold back into it.
    const { tl, targets, anim, entering } = c;
    const echo = (k: number, spread: number) =>
      `${(spread * k * 0.06).toFixed(3)}em ${(spread * k * 0.06).toFixed(3)}em 0 ${rgba(c.color, Number((0.6 / k).toFixed(3)))}`;
    const shadow = (spread: number) => [1, 2, 3].map((k) => echo(k, spread)).join(", ");
    tl.fromTo(
      targets,
      { textShadow: shadow(entering ? 1 : 0) },
      { textShadow: shadow(entering ? 0 : 1) },
      {
        at: anim.at,
        duration: anim.duration,
        ease: resolveEase(anim.ease as keyof typeof eases),
        stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
      },
    );
    fade(c, 0.4);
  },

  "letter-drop": (c) => {
    play(c, { yPercent: -260, rotate: -8 }, { yPercent: 0, rotate: 0 });
    fade(c, 0.3);
  },
  "pop-in": (c) => play(c, { scale: 0 }, { scale: 1 }),
  "flip-in": (c) => {
    play(c, { rotateX: -88 }, { rotateX: 0 });
    fade(c, 0.5);
  },
  "spin-in": (c) => {
    play(c, { rotate: -200, scale: 0.2 }, { rotate: 0, scale: 1 });
    fade(c, 0.4);
  },
  "zoom-settle": (c) => {
    play(c, { scale: 1.9 }, { scale: 1 });
    c.tl.fromTo(
      c.targets,
      { filter: `blur(${c.entering ? 14 : 0}px)` },
      { filter: `blur(${c.entering ? 0 : 14}px)` },
      {
        at: c.anim.at,
        duration: c.anim.duration * 0.8,
        ease: eases.out,
        stagger: c.anim.stagger
          ? { each: c.anim.stagger, from: c.anim.from ?? "start" }
          : undefined,
      },
    );
    fade(c, 0.5);
  },
  "fade-up": (c) => {
    play(c, { yPercent: 45 }, { yPercent: 0 });
    fade(c, 0.7);
  },
  "slide-in": (c) => {
    const dir = c.anim.direction ?? "left";
    const sign = dir === "left" || dir === "up" ? 1 : -1;
    const horizontal = dir === "left" || dir === "right";
    const distance = (c.anim.distance ?? 0.08) * (horizontal ? c.size.width : c.size.height);
    play(c, { [horizontal ? "x" : "y"]: sign * distance }, { [horizontal ? "x" : "y"]: 0 });
    fade(c, 0.5);
  },
  elastic: (c) => {
    c.tl.set(c.targets, { transformOrigin: "50% 100%" }, 0);
    play(c, { scaleY: 0, scaleX: 1.35 }, { scaleY: 1, scaleX: 1 });
    fade(c, 0.2);
  },

  wobble: (c) => {
    const { tl, targets, anim } = c;
    const to = anim.at + anim.duration;
    const degrees = Math.min(12, anim.amplitude ?? 6);
    targets.forEach((target, i) => {
      tl.addEffect([target], (time) => {
        if (time <= anim.at || time >= to) return undefined;
        const ramp = Math.min(1, (time - anim.at) / 0.3, (to - time) / 0.3);
        const angle = Math.sin((time - anim.at) * 7 + i * 1.3) * degrees * Math.max(0, ramp);
        return { post: `rotate(${angle.toFixed(3)}deg)` };
      });
    });
  },

  jitter: (c) => {
    // A digital shake that holds each position for a few frames, seeded per piece.
    const { tl, targets, anim } = c;
    const to = anim.at + anim.duration;
    const amplitude = anim.amplitude ?? c.size.height * 0.02;
    targets.forEach((target, i) => {
      tl.addEffect([target], (time) => {
        if (time <= anim.at || time >= to) return undefined;
        const tick = Math.floor((time - anim.at) * 14);
        const r = createRandom(`${anim.seed ?? 0}:jitter:${i}:${tick}`);
        const ramp = Math.min(1, (to - time) / 0.3);
        return {
          pre: `translate(${(r.range(-1, 1) * amplitude * ramp).toFixed(2)}px, ${(r.range(-1, 1) * amplitude * ramp).toFixed(2)}px)`,
        };
      });
    });
  },

  "rgb-split": (c) => {
    const { tl, targets, anim, entering } = c;
    const split = (k: number) =>
      `${(-0.07 * k).toFixed(3)}em 0 0 rgba(255, 30, 90, ${(0.85 * k).toFixed(3)}), ${(0.07 * k).toFixed(3)}em 0 0 rgba(0, 220, 255, ${(0.85 * k).toFixed(3)})`;
    tl.fromTo(
      targets,
      { textShadow: split(entering ? 1 : 0) },
      { textShadow: split(entering ? 0 : 1) },
      {
        at: anim.at,
        duration: anim.duration,
        ease: resolveEase(anim.ease as keyof typeof eases),
        stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
      },
    );
    fade(c, 0.35);
  },

  "neon-flicker": (c) => {
    // A seeded stutter of on and off, then steady light.
    const { tl, targets, anim, entering } = c;
    targets.forEach((target, i) => {
      const r = createRandom(`${anim.seed ?? 0}:neon:${i}`);
      const steps = 7;
      for (let k = 0; k < steps; k += 1) {
        const at = (c.starts[i] as number) + (k / steps) * anim.duration;
        const last = k === steps - 1;
        const lit = last ? entering : r.next() > 0.45;
        tl.set([target], { opacity: lit ? 1 : 0.08 }, at);
      }
    });
  },

  shimmer: (c) => {
    // One pass of light travelling along the text.
    const { tl, targets, anim } = c;
    const up = anim.duration * 0.4;
    tl.fromTo(
      targets,
      { filter: "brightness(1)" },
      { filter: "brightness(1.9)" },
      {
        at: anim.at,
        duration: up,
        ease: eases.out,
        stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
      },
    );
    tl.fromTo(
      targets,
      { filter: "brightness(1.9)" },
      { filter: "brightness(1)" },
      {
        at: anim.at + up,
        duration: anim.duration - up,
        ease: eases.out,
        stagger: anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
      },
    );
  },

  "color-wave": (c) => {
    // A wave of the highlight color through the letters, and back to the text color.
    const { tl, targets, anim } = c;
    const up = anim.duration * 0.45;
    const delays = staggerDelays(
      targets.length,
      anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
    );
    targets.forEach((target, i) => {
      const base = String(tl.initialOf(target, "color") ?? "#000000");
      const at = anim.at + (delays[i] ?? 0);
      tl.fromTo(
        [target],
        { color: base },
        { color: c.color },
        { at, duration: up, ease: eases.out },
      );
      tl.fromTo(
        [target],
        { color: c.color },
        { color: base },
        { at: at + up, duration: anim.duration - up, ease: eases.out },
      );
    });
  },

  curtain: (c) => {
    play(c, { clipPath: "inset(0% 50% 0% 50%)" }, { clipPath: "inset(-20% -5% -40% -5%)" });
  },
  "rotate-3d": (c) => {
    c.tl.set(c.targets, { transformOrigin: "50% 0%" }, 0);
    play(c, { rotateX: -90 }, { rotateX: 0 });
    fade(c, 0.5);
  },
  unfold: (c) => {
    c.tl.set(c.targets, { transformOrigin: "50% 0%" }, 0);
    play(c, { scaleY: 0 }, { scaleY: 1 });
    fade(c, 0.3);
  },
  "word-drop": (c) => {
    play(c, { yPercent: -180 }, { yPercent: 0 });
    fade(c, 0.3);
  },
  "skew-slide": (c) => {
    const dir = c.anim.direction ?? "left";
    const sign = dir === "left" ? 1 : -1;
    play(c, { x: sign * c.size.width * 0.08, skewX: -sign * 22 }, { x: 0, skewX: 0 });
    fade(c, 0.5);
  },
  "gravity-fall": (c) => {
    const { tl, targets, anim, entering } = c;
    const fall = c.size.height * 0.7;
    targets.forEach((target, i) => {
      const r = createRandom(`${anim.seed ?? 0}:fall:${i}`);
      const spin = r.range(-40, 40);
      const hidden = { y: fall, rotate: spin, opacity: 0 };
      const shown = { y: 0, rotate: 0, opacity: 1 };
      tl.fromTo([target], entering ? hidden : shown, entering ? shown : hidden, {
        at: c.starts[i] as number,
        duration: anim.duration * r.range(0.8, 1),
        ease: entering ? eases.out : eases.in,
      });
    });
  },
  "dissolve-out": (c) => randomOrder(c),
  "random-fade": (c) => randomOrder(c),
  "wave-reveal": (c) => {
    play(c, { yPercent: 100 }, { yPercent: 0 });
    fade(c, 0.5);
  },

  "ripple-scale": (c) => {
    // A swell that travels through the pieces and comes back to size.
    const { tl, targets, anim } = c;
    const up = anim.duration * 0.4;
    const peak = anim.scale ?? 1.35;
    const stagger = anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined;
    tl.fromTo(
      targets,
      { scale: 1 },
      { scale: peak },
      { at: anim.at, duration: up, ease: eases.out, stagger },
    );
    tl.fromTo(
      targets,
      { scale: peak },
      { scale: 1 },
      { at: anim.at + up, duration: anim.duration - up, ease: eases.out, stagger },
    );
  },

  "orbit-in": (c) => {
    // Each piece swings in on a curve instead of a straight line.
    const { targets, size, starts, anim } = c;
    const from = { x: -size.width * 0.06, y: size.height * 0.1 };
    play(c, { ...from, rotate: -60, scale: 0.4 }, { x: 0, y: 0, rotate: 0, scale: 1 });
    fade(c, 0.45);
    addArc(c.tl, targets, {
      starts,
      duration: anim.duration,
      peak: { x: size.width * 0.03, y: -size.height * 0.05 },
    });
  },
};

function randomOrder(c: AnimatorContext): void {
  // Pieces arrive (or leave) in a seeded, shuffled order instead of left to right.
  const { tl, targets, anim, entering } = c;
  const order = c.rand.shuffle(targets.map((_, i) => i));
  const span = (anim.stagger ?? 0) * Math.max(0, targets.length - 1);
  order.forEach((index, rank) => {
    const at = anim.at + (targets.length > 1 ? (rank / (targets.length - 1)) * span : 0);
    tl.fromTo(
      [targets[index]],
      { opacity: entering ? 0 : 1, filter: `blur(${entering ? 8 : 0}px)` },
      { opacity: entering ? 1 : 0, filter: `blur(${entering ? 0 : 8}px)` },
      { at, duration: anim.duration, ease: eases.out },
    );
  });
}

const IN_OUT: AnimatorMeta["slots"] = ["in", "out"];
const m = (
  meta: Omit<AnimatorMeta, "slots"> & { slots?: AnimatorMeta["slots"] },
): AnimatorMeta => ({
  slots: IN_OUT,
  ...meta,
});

/** Every animator, with what it is, what it moves and how long it takes to read. */
export const TEXT_ANIMATORS: Record<string, AnimatorMeta> = Object.fromEntries(
  [
    m({
      id: "cascade",
      staggerScale: 1.5,
      label: "Cascade",
      description: "Characters rise and straighten one after another.",
      unit: "chars",
      durationShare: 0.8,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.75,
      energy: 0.5,
      seeded: false,
      properties: ["yPercent", "rotate", "opacity"],
      needsChars: true,
    }),
    m({
      id: "typewriter",
      staggerScale: 3.2,
      label: "Typewriter with caret",
      description:
        "Characters appear at once, one after the other, with a blinking caret on the last.",
      unit: "chars",
      durationShare: 0.5,
      stagger: "chars",
      ease: "drift",
      readyShare: 0.55,
      energy: 0.35,
      seeded: false,
      properties: ["opacity", "box-shadow"],
      needsChars: true,
    }),
    m({
      id: "scramble",
      staggerScale: 1.6,
      label: "Scramble",
      description: "Seeded glyph noise on every character until it resolves into the real letter.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "drift",
      readyShare: 1,
      energy: 0.7,
      seeded: true,
      properties: ["textContent"],
      needsChars: true,
    }),
    m({
      id: "split-flap",
      staggerScale: 2.2,
      label: "Split flap",
      description:
        "Characters flip through seeded glyphs like an airport board and land one by one.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "drift",
      readyShare: 1,
      energy: 0.75,
      seeded: true,
      properties: ["rotateX", "textContent"],
      needsChars: true,
    }),
    m({
      id: "mask-rise",
      label: "Mask rise",
      description: "Lines or words rise out of an invisible line.",
      unit: "lines",
      durationShare: 1,
      stagger: "lines",
      ease: "enter",
      readyShare: 0.9,
      energy: 0.3,
      seeded: false,
      properties: ["yPercent"],
      alias: "rise",
      defaults: { mask: true },
    }),
    m({
      id: "blur-in",
      label: "Blur in",
      description: "Words resolve out of a soft blur.",
      unit: "words",
      durationShare: 1,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.25,
      seeded: false,
      properties: ["filter", "opacity", "scale"],
      alias: "blur",
    }),
    m({
      id: "tracking-expand",
      label: "Tracking expand",
      description: "Letters start packed toward the middle of the line and open to their places.",
      unit: "chars",
      durationShare: 1.1,
      stagger: "none",
      ease: "enter",
      readyShare: 0.85,
      energy: 0.4,
      seeded: false,
      properties: ["x", "opacity"],
      needsChars: true,
    }),
    m({
      id: "tracking-contract",
      label: "Tracking contract",
      description: "Wide, soft letters draw in to the words.",
      unit: "chars",
      durationShare: 1.1,
      stagger: "none",
      ease: "enter",
      readyShare: 0.85,
      energy: 0.4,
      seeded: false,
      properties: ["x", "filter", "opacity"],
      needsChars: true,
    }),
    m({
      id: "weight-morph",
      label: "Weight morph",
      description: "A variable font swells from thin to heavy in place.",
      unit: "lines",
      durationShare: 1.2,
      stagger: "none",
      ease: "move",
      readyShare: 0.6,
      energy: 0.3,
      seeded: false,
      properties: ["fontVariationSettings"],
      alias: "axis",
      defaults: { axes: { from: '"wght" 160', to: '"wght" 800' } },
      slots: ["in", "during"],
    }),
    m({
      id: "baseline-wave",
      label: "Baseline wave",
      description: "A travelling sine on the baseline that fades in and out.",
      unit: "chars",
      durationShare: 2.4,
      stagger: "none",
      ease: "drift",
      readyShare: 0,
      energy: 0.45,
      seeded: false,
      properties: ["translateY"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "highlight-sweep",
      label: "Highlight sweep",
      description: "A highlighter pen sweeps behind each word.",
      unit: "words",
      durationShare: 0.7,
      stagger: "words",
      ease: "move",
      readyShare: 0,
      energy: 0.35,
      seeded: false,
      properties: ["background-size"],
      slots: ["in", "during"],
    }),
    m({
      id: "underline-draw",
      label: "Underline draw",
      description: "An underline draws under each word, left to right.",
      unit: "words",
      durationShare: 0.6,
      stagger: "words",
      ease: "move",
      readyShare: 0,
      energy: 0.25,
      seeded: false,
      properties: ["background-size"],
      slots: ["in", "during"],
    }),
    m({
      id: "strike-through",
      label: "Strike through",
      description: "A line strikes through each word.",
      unit: "words",
      durationShare: 0.5,
      stagger: "words",
      ease: "move",
      readyShare: 0,
      energy: 0.3,
      seeded: false,
      properties: ["background-size"],
      slots: ["in", "during"],
    }),
    m({
      id: "word-carousel",
      label: "Word carousel",
      description: "A stack of alternatives, each replacing the one before.",
      unit: "block",
      durationShare: 0.8,
      stagger: "none",
      ease: "enter",
      readyShare: 0.9,
      energy: 0.4,
      seeded: false,
      properties: ["yPercent"],
      alias: "swap",
    }),
    m({
      id: "counter-roll",
      label: "Counter roll",
      description: "A number counts up while its line rises through its mask.",
      unit: "lines",
      durationShare: 1.6,
      stagger: "none",
      ease: "enter",
      readyShare: 1,
      energy: 0.5,
      seeded: false,
      properties: ["textContent", "yPercent"],
      alias: "count",
    }),
    m({
      id: "scale-punch",
      label: "Scale punch",
      description: "The stressed word swells and takes the highlight color on its spoken time.",
      unit: "words",
      durationShare: 0.5,
      stagger: "none",
      ease: "spring",
      readyShare: 0,
      energy: 0.8,
      seeded: false,
      properties: ["scale", "color"],
      alias: "highlight",
      defaults: { scale: 1.28 },
      slots: ["during"],
    }),
    m({
      id: "outline-to-fill",
      staggerScale: 1.6,
      label: "Outline to fill",
      description: "Hollow outlined letters fill with color.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.6,
      energy: 0.45,
      seeded: false,
      properties: ["color", "-webkit-text-stroke-width"],
      needsChars: true,
    }),
    m({
      id: "stacked-repeat",
      label: "Stacked repeat",
      description: "Echoes of the text fan out behind it and fold into it.",
      unit: "lines",
      durationShare: 1,
      stagger: "lines",
      ease: "enter",
      readyShare: 0.6,
      energy: 0.65,
      seeded: false,
      properties: ["text-shadow", "opacity"],
    }),
    m({
      id: "letter-drop",
      staggerScale: 1.6,
      label: "Letter drop",
      description: "Characters fall in from above and bounce into place.",
      unit: "chars",
      durationShare: 1,
      stagger: "chars",
      ease: "spring",
      readyShare: 0.8,
      energy: 0.8,
      seeded: false,
      properties: ["yPercent", "rotate", "opacity"],
      needsChars: true,
    }),
    m({
      id: "pop-in",
      staggerScale: 1.4,
      label: "Pop in",
      description: "Characters pop to size with a springy overshoot.",
      unit: "chars",
      durationShare: 0.8,
      stagger: "chars",
      ease: "spring",
      readyShare: 0.7,
      energy: 0.75,
      seeded: false,
      properties: ["scale"],
      needsChars: true,
    }),
    m({
      id: "flip-in",
      staggerScale: 1.4,
      label: "Flip in",
      description: "Characters flip up from edge on.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.75,
      energy: 0.55,
      seeded: false,
      properties: ["rotateX", "opacity"],
      needsChars: true,
    }),
    m({
      id: "spin-in",
      staggerScale: 1.5,
      label: "Spin in",
      description: "Characters spin up from small.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "spring",
      readyShare: 0.8,
      energy: 0.8,
      seeded: false,
      properties: ["rotate", "scale", "opacity"],
      needsChars: true,
    }),
    m({
      id: "zoom-settle",
      label: "Zoom settle",
      description: "Words land from large and soft.",
      unit: "words",
      durationShare: 1,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.6,
      seeded: false,
      properties: ["scale", "filter", "opacity"],
    }),
    m({
      id: "fade-up",
      label: "Fade up",
      description: "Words drift up a little as they fade in, no mask.",
      unit: "words",
      durationShare: 0.9,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.2,
      seeded: false,
      properties: ["yPercent", "opacity"],
    }),
    m({
      id: "slide-in",
      label: "Slide in",
      description: "Words slide in from a side while fading.",
      unit: "words",
      durationShare: 0.9,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.4,
      seeded: false,
      properties: ["x", "opacity"],
    }),
    m({
      id: "elastic",
      staggerScale: 1.5,
      label: "Elastic",
      description: "Characters stretch up from their baseline and settle.",
      unit: "chars",
      durationShare: 1,
      stagger: "chars",
      ease: "spring",
      readyShare: 0.8,
      energy: 0.8,
      seeded: false,
      properties: ["scaleY", "scaleX"],
      needsChars: true,
    }),
    m({
      id: "wobble",
      label: "Wobble",
      description: "Characters rock gently, out of step with each other.",
      unit: "chars",
      durationShare: 2,
      stagger: "none",
      ease: "drift",
      readyShare: 0,
      energy: 0.5,
      seeded: false,
      properties: ["rotate"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "jitter",
      label: "Jitter",
      description: "A seeded digital shake that holds each position for a few frames.",
      unit: "chars",
      durationShare: 1,
      stagger: "none",
      ease: "drift",
      readyShare: 0,
      energy: 0.85,
      seeded: true,
      properties: ["translate"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "rgb-split",
      label: "RGB split",
      description: "Red and cyan ghosts of the text pull together.",
      unit: "words",
      durationShare: 0.8,
      stagger: "words",
      ease: "enter",
      readyShare: 0.7,
      energy: 0.7,
      seeded: false,
      properties: ["text-shadow", "opacity"],
    }),
    m({
      id: "neon-flicker",
      label: "Neon flicker",
      description: "A seeded stutter of on and off, then steady light.",
      unit: "words",
      durationShare: 0.9,
      stagger: "words",
      ease: "drift",
      readyShare: 1,
      energy: 0.7,
      seeded: true,
      properties: ["opacity"],
    }),
    m({
      id: "shimmer",
      staggerScale: 1.2,
      label: "Shimmer",
      description: "One pass of light travelling along the text.",
      unit: "chars",
      durationShare: 1.2,
      stagger: "chars",
      ease: "enter",
      readyShare: 0,
      energy: 0.3,
      seeded: false,
      properties: ["filter"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "color-wave",
      label: "Color wave",
      description: "A wave of the highlight color through the letters.",
      unit: "chars",
      durationShare: 1,
      stagger: "none",
      ease: "enter",
      readyShare: 0,
      energy: 0.4,
      seeded: false,
      properties: ["color"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "curtain",
      label: "Curtain",
      description: "Lines open from the middle outward.",
      unit: "lines",
      durationShare: 0.9,
      stagger: "lines",
      ease: "enter",
      readyShare: 0.9,
      energy: 0.35,
      seeded: false,
      properties: ["clipPath"],
    }),
    m({
      id: "rotate-3d",
      label: "Rotate 3D",
      description: "Lines swing down from edge on, hinged at the top.",
      unit: "lines",
      durationShare: 1,
      stagger: "lines",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.5,
      seeded: false,
      properties: ["rotateX", "opacity"],
    }),
    m({
      id: "unfold",
      label: "Unfold",
      description: "Words unfold downward from their top edge.",
      unit: "words",
      durationShare: 0.8,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.45,
      seeded: false,
      properties: ["scaleY", "opacity"],
    }),
    m({
      id: "word-drop",
      label: "Word drop",
      description: "Whole words fall in from above and settle.",
      unit: "words",
      durationShare: 0.9,
      stagger: "words",
      ease: "spring",
      readyShare: 0.8,
      energy: 0.65,
      seeded: false,
      properties: ["yPercent", "opacity"],
    }),
    m({
      id: "skew-slide",
      label: "Skew slide",
      description: "Words slide in leaning, and straighten as they land.",
      unit: "words",
      durationShare: 0.8,
      stagger: "words",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.6,
      seeded: false,
      properties: ["x", "skewX", "opacity"],
    }),
    m({
      id: "gravity-fall",
      staggerScale: 1.2,
      label: "Gravity fall",
      description: "Characters tumble away (or climb back into place) with seeded spin.",
      unit: "chars",
      durationShare: 1.1,
      stagger: "chars",
      ease: "enter",
      readyShare: 1,
      energy: 0.85,
      seeded: true,
      properties: ["y", "rotate", "opacity"],
      needsChars: true,
    }),
    m({
      id: "dissolve-out",
      staggerScale: 1.3,
      label: "Dissolve",
      description: "Characters fade and blur away in a seeded random order.",
      unit: "chars",
      durationShare: 0.6,
      stagger: "chars",
      ease: "enter",
      readyShare: 1,
      energy: 0.3,
      seeded: true,
      properties: ["opacity", "filter"],
      needsChars: true,
    }),
    m({
      id: "random-fade",
      staggerScale: 1.3,
      label: "Random fade",
      description: "Characters appear in a seeded random order.",
      unit: "chars",
      durationShare: 0.6,
      stagger: "chars",
      ease: "enter",
      readyShare: 1,
      energy: 0.3,
      seeded: true,
      properties: ["opacity", "filter"],
      needsChars: true,
    }),
    m({
      id: "wave-reveal",
      staggerScale: 1.4,
      label: "Wave reveal",
      description: "Characters rise in a wave that spreads from the middle.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.5,
      seeded: false,
      properties: ["yPercent", "opacity"],
      needsChars: true,
      defaults: { from: "center" },
    }),
    m({
      id: "ripple-scale",
      staggerScale: 1.4,
      label: "Ripple scale",
      description: "A swell travels through the characters and comes back to size.",
      unit: "chars",
      durationShare: 0.9,
      stagger: "chars",
      ease: "enter",
      readyShare: 0,
      energy: 0.55,
      seeded: false,
      properties: ["scale"],
      needsChars: true,
      slots: ["during"],
    }),
    m({
      id: "orbit-in",
      staggerScale: 1.4,
      label: "Orbit in",
      description: "Characters swing in on a curve while turning to upright.",
      unit: "chars",
      durationShare: 1.1,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.65,
      seeded: false,
      properties: ["x", "y", "rotate", "scale", "opacity"],
      needsChars: true,
    }),
    m({
      id: "type-on-path",
      label: "Type on a path",
      description:
        "Characters of a text set along a curve (give the layer a path) rise onto it one by one.",
      unit: "chars",
      durationShare: 1,
      stagger: "chars",
      ease: "enter",
      readyShare: 0.8,
      energy: 0.45,
      seeded: false,
      properties: ["yPercent", "rotate", "opacity"],
      needsChars: true,
    }),
  ].map((meta) => [meta.id, meta]),
);

export const TEXT_ANIMATOR_LIST: AnimatorMeta[] = Object.values(TEXT_ANIMATORS);

/** Runs an animator on the targets an animation moves. */
export function runAnimator(
  tl: Timeline,
  layer: PlanLayer,
  anim: PlanAnimation,
  targets: unknown[],
  slot: "in" | "out" | "during",
): void {
  const id = anim.animator ?? "";
  const run = RUNNERS[id === "type-on-path" ? "cascade" : id];
  if (!run) throw new Error(`Unknown animator "${id}". Run \`marketingagent animators list\`.`);
  const entering = slot === "in" || anim.enter === true;
  const delays = staggerDelays(
    targets.length,
    anim.stagger ? { each: anim.stagger, from: anim.from ?? "start" } : undefined,
  );
  run({
    tl,
    layer,
    anim,
    targets,
    entering,
    slot,
    starts: delays.map((d) => anim.at + d),
    rand: createRandom(`${anim.seed ?? 0}:${id}`),
    color: anim.to?.color ?? "#ffcc00",
    size: layer.size,
  });
}

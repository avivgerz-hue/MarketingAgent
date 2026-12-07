import { resolveEase } from "./easing.js";
import type { Direction } from "./presets.js";
import { createRandom } from "./random.js";
import type { Timeline } from "./timeline.js";

/** The transitions that do something. `cut` and `auto` are resolved before they get here. */
export type TransitionKind =
  | "push"
  | "wipe"
  | "cover"
  | "reveal"
  | "dissolve"
  | "match-cut"
  | "mask-wipe"
  | "zoom-through"
  | "shape-morph"
  | "whip-pan"
  | "ink-reveal"
  | "paper-reveal"
  | "light-sweep"
  | "glitch"
  | "iris"
  | "split-open"
  | "luma-dissolve"
  | "blinds"
  | "flip"
  | "dip"
  | "flash"
  | "magic-move"
  | "zoom-into"
  | "carry";

export interface TransitionPlan {
  type: TransitionKind;
  /** The way the content travels. */
  direction: Direction;
  ease: string;
  /** Start in seconds on the page's clock. May be before 0 when only a slice of it is rendered. */
  at: number;
  duration: number;
  /** Selectors of the elements holding the outgoing and the incoming scene. */
  from: string;
  to: string;
  size: { width: number; height: number };
  /** Selector of the overlay element, for the transitions that need one (see transitionOverlay). */
  overlay?: string | undefined;
  /** Seed for the transitions with irregular edges. Same seed, same frames. */
  seed?: number | undefined;
  /** For zoom-into: the point of the frame the camera dives into, in pixels. */
  focus?: { x: number; y: number } | undefined;
  /**
   * For carry: how far along the direction of travel the moving shape's centre is at the start and
   * at the end, in pixels. The incoming scene is revealed up to that centre.
   */
  edge?: { from: number; to: number } | undefined;
}

const SIGN: Record<Direction, 1 | -1> = { left: -1, up: -1, right: 1, down: 1 };
const horizontal = (d: Direction) => d === "left" || d === "right";

const CLIP_HIDDEN: Record<Direction, string> = {
  right: "inset(0% 100% 0% 0%)",
  left: "inset(0% 0% 0% 100%)",
  down: "inset(0% 0% 100% 0%)",
  up: "inset(100% 0% 0% 0%)",
};
const CLIP_FULL = "inset(0% 0% 0% 0%)";

/** CSS gradient angle (deg) that points the way the content travels. */
const ANGLE: Record<Direction, number> = { right: 90, left: 270, down: 180, up: 0 };

/** Transitions that put the outgoing scene on top of the incoming one. */
const OUTGOING_ON_TOP = new Set<TransitionKind>(["reveal"]);

export function incomingOnTop(type: TransitionKind): boolean {
  return !OUTGOING_ON_TOP.has(type);
}

/** Transitions that draw an extra element above both scenes. */
export const OVERLAY_TRANSITIONS: readonly TransitionKind[] = ["light-sweep", "flash"];

/** The markup of a transition's overlay, or an empty string when it has none. */
export function transitionOverlay(type: TransitionKind, id: string): string {
  const base =
    "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;opacity:0;";
  if (type === "light-sweep") {
    return `<div id="${id}" style="${base}mix-blend-mode:screen;background:linear-gradient(105deg, rgba(255,240,205,0) 38%, rgba(255,246,222,0.55) 47%, rgba(255,252,240,0.95) 50%, rgba(255,246,222,0.55) 53%, rgba(255,240,205,0) 62%);width:260%;left:-80%"></div>`;
  }
  if (type === "flash") {
    return `<div id="${id}" style="${base}background:#fffaf0"></div>`;
  }
  return "";
}

/**
 * The luminance matte of a luma dissolve at a progress from 0 to 1, as an SVG data URI. Fractal
 * noise (seeded, so the same film gets the same clouds) is turned grey and thresholded with a soft
 * edge: white where the new scene shows. The matte is small and stretched over the frame, so
 * the clouds are soft and it costs nothing to rasterise every frame.
 */
export function lumaMatte(seed: number, progress: number): string {
  const soft = 0.2;
  // Slides the threshold from below the darkest grey to above the lightest one.
  const level = -soft + (1 + 2 * soft) * Math.min(1, Math.max(0, progress));
  const slope = -(1 / soft);
  const intercept = level / soft + 0.5;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="108" viewBox="0 0 192 108">` +
    `<filter id="m" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="3" seed="${Math.abs(Math.floor(seed)) % 9973}"/>` +
    `<feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 1"/>` +
    `<feComponentTransfer><feFuncR type="linear" slope="${slope.toFixed(3)}" intercept="${intercept.toFixed(4)}"/>` +
    `<feFuncG type="linear" slope="${slope.toFixed(3)}" intercept="${intercept.toFixed(4)}"/>` +
    `<feFuncB type="linear" slope="${slope.toFixed(3)}" intercept="${intercept.toFixed(4)}"/></feComponentTransfer></filter>` +
    `<rect width="192" height="108" filter="url(#m)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Everything that is not visible yet is hidden with a one frame switch, never a fade. */
const SWITCH = 0.001;

/**
 * Choreographs the two scene elements of a transition. Both scenes are live while it runs, so
 * everything stays sharp, and every motion is eased. Each transition is a pure function of
 * time: it only creates tweens, and the timeline evaluates them at any moment.
 */
export function applyTransition(tl: Timeline, plan: TransitionPlan): void {
  const ease = resolveEase(plan.ease as Parameters<typeof resolveEase>[0]);
  const { at, duration, from, to } = plan;
  const opts = { at, duration, ease };
  const dir = plan.direction;
  const horiz = horizontal(dir);
  const axis = horiz ? "x" : "y";
  const span = horiz ? plan.size.width : plan.size.height;
  const travel = SIGN[dir] * span;
  const half = duration / 2;
  const mid = at + half;
  const rand = createRandom(`${plan.seed ?? 0}:${plan.type}:${at.toFixed(3)}`);
  const diag = Math.hypot(plan.size.width, plan.size.height);
  const mask = (value: string) => ({ maskImage: value, WebkitMaskImage: value });
  const maskSize = (value: string) => ({ maskSize: value, WebkitMaskSize: value });

  switch (plan.type) {
    case "magic-move": {
      // The moving object travels on its own layer above both scenes (see the compiler). Under it
      // the old scene gives way to the new one, so nothing else competes with the move.
      tl.fromTo(
        from,
        { opacity: 1 },
        { opacity: 0 },
        { at, duration: duration * 0.7, ease: resolveEase("inOut") },
      );
      tl.fromTo(
        to,
        { opacity: 0 },
        { opacity: 1 },
        { at: at + duration * 0.2, duration: duration * 0.8, ease: resolveEase("out") },
      );
      break;
    }
    case "zoom-into": {
      // Dive into an object: the old scene scales up around it until it fills the frame, and the
      // new scene settles out of the same point.
      const f = plan.focus ?? { x: plan.size.width / 2, y: plan.size.height / 2 };
      tl.set([from, to], { transformOrigin: `${f.x}px ${f.y}px` }, 0);
      tl.fromTo(
        from,
        { scale: 1, opacity: 1 },
        { scale: 3.4, opacity: 0 },
        { at, duration, ease: resolveEase("inExpo") },
      );
      tl.fromTo(
        to,
        { scale: 0.58, opacity: 0 },
        { scale: 1, opacity: 1 },
        { at: at + duration * 0.35, duration: duration * 0.65, ease: resolveEase("out") },
      );
      break;
    }
    case "carry": {
      // A wipe that a moving shape carries: the edge of the new scene is the shape's centre.
      const edge = plan.edge ?? { from: 0, to: span };
      const clip = horiz
        ? SIGN[dir] > 0
          ? "inset(0px calc(100% - var(--e)) 0px 0px)"
          : "inset(0px 0px 0px calc(100% - var(--e)))"
        : SIGN[dir] > 0
          ? "inset(0px 0px calc(100% - var(--e)) 0px)"
          : "inset(calc(100% - var(--e)) 0px 0px 0px)";
      tl.set(to, { clipPath: clip }, 0);
      tl.fromTo(to, { "--e": `${edge.from}px` }, { "--e": `${edge.to}px` }, opts);
      tl.fromTo(from, { scale: 1 }, { scale: 0.97 }, opts);
      break;
    }
    case "push":
      tl.fromTo(from, { [axis]: 0 }, { [axis]: travel }, opts);
      tl.fromTo(to, { [axis]: -travel }, { [axis]: 0 }, opts);
      break;
    case "cover":
      tl.fromTo(to, { [axis]: -travel }, { [axis]: 0 }, opts);
      tl.fromTo(from, { [axis]: 0 }, { [axis]: travel * 0.25 }, opts);
      break;
    case "reveal":
      tl.fromTo(from, { [axis]: 0 }, { [axis]: travel }, opts);
      tl.fromTo(to, { [axis]: -travel * 0.25 }, { [axis]: 0 }, opts);
      break;
    case "wipe":
      tl.fromTo(to, { clipPath: CLIP_HIDDEN[dir] }, { clipPath: CLIP_FULL }, opts);
      break;
    case "dissolve":
      tl.fromTo(to, { opacity: 0, scale: 1.05 }, { opacity: 1, scale: 1 }, opts);
      tl.fromTo(from, { scale: 1 }, { scale: 0.97 }, opts);
      break;

    case "match-cut": {
      // Both scenes keep the same scale at the cut, so the eye reads one object turning into another.
      const peak = 1.14;
      const lead = { at, duration: half, ease: resolveEase("in") };
      const settle = { at: mid, duration: half, ease: resolveEase("out") };
      tl.fromTo(from, { scale: 1 }, { scale: peak }, lead);
      tl.fromTo(to, { opacity: 0 }, { opacity: 1 }, { at: mid, duration: SWITCH });
      tl.fromTo(to, { scale: peak }, { scale: 1 }, settle);
      break;
    }
    case "mask-wipe": {
      // A soft edged wipe along the direction of travel.
      const a = ANGLE[dir];
      tl.set(
        to,
        mask(
          `linear-gradient(${a}deg, #000 0%, #000 var(--a), transparent calc(var(--a) + 22%), transparent 100%)`,
        ),
        0,
      );
      tl.fromTo(to, { "--a": "-22%" }, { "--a": "100%" }, opts);
      tl.fromTo(from, { scale: 1 }, { scale: 0.97 }, opts);
      break;
    }
    case "zoom-through": {
      tl.fromTo(
        from,
        { scale: 1, opacity: 1, filter: "blur(0px)" },
        { scale: 2.6, opacity: 0, filter: "blur(14px)" },
        { at, duration, ease: resolveEase("in") },
      );
      tl.fromTo(
        to,
        { scale: 0.5, opacity: 0, filter: "blur(14px)" },
        { scale: 1, opacity: 1, filter: "blur(0px)" },
        { at: at + duration * 0.25, duration: duration * 0.75, ease: resolveEase("out") },
      );
      break;
    }
    case "shape-morph": {
      // A pill grows out of the middle and morphs into the whole frame.
      const inset = horiz ? "44% 30%" : "30% 44%";
      tl.fromTo(
        to,
        { clipPath: `inset(${inset} ${inset} round 50%)` },
        { clipPath: "inset(0% 0% 0% 0% round 0%)" },
        opts,
      );
      tl.fromTo(from, { scale: 1 }, { scale: 0.94 }, opts);
      break;
    }
    case "whip-pan": {
      // Both scenes streak sideways. The blur peaks at the cut, so the cut is hidden in it.
      const blur = Math.round(plan.size.width * 0.03);
      const stretch = horiz ? "scaleX" : "scaleY";
      const fast = { at, duration, ease: resolveEase("inOutQuart") };
      tl.fromTo(from, { [axis]: 0 }, { [axis]: travel }, fast);
      tl.fromTo(to, { [axis]: -travel }, { [axis]: 0 }, fast);
      tl.fromTo(
        from,
        { filter: "blur(0px)" },
        { filter: `blur(${blur}px)` },
        { at, duration: half, ease: resolveEase("in") },
      );
      tl.fromTo(
        to,
        { filter: `blur(${blur}px)` },
        { filter: "blur(0px)" },
        { at: mid, duration: half, ease: resolveEase("out") },
      );
      tl.fromTo(
        from,
        { [stretch]: 1 },
        { [stretch]: 1.12 },
        { at, duration: half, ease: resolveEase("in") },
      );
      tl.fromTo(
        to,
        { [stretch]: 1.12 },
        { [stretch]: 1 },
        { at: mid, duration: half, ease: resolveEase("out") },
      );
      break;
    }
    case "ink-reveal": {
      // Ink blots bloom from a few points and merge into the next scene.
      const blots = Array.from({ length: 6 }, (_, i) => ({
        x: Math.round(rand.range(12, 88)),
        y: Math.round(rand.range(15, 85)),
        k: rand.range(0.55, 1),
        i,
      }));
      const reach = Math.round(diag * 0.62);
      const layers = blots
        .map(
          (b) =>
            `radial-gradient(circle at ${b.x}% ${b.y}%, #000 calc(var(--r) * ${(b.k * 0.86).toFixed(3)}), transparent calc(var(--r) * ${b.k.toFixed(3)}))`,
        )
        .join(", ");
      tl.set(to, { ...mask(layers), maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" }, 0);
      tl.fromTo(
        to,
        { "--r": "0px" },
        { "--r": `${reach}px` },
        { at, duration, ease: resolveEase("outQuart") },
      );
      break;
    }
    case "paper-reveal": {
      // A torn paper edge sweeps across and the next page is underneath.
      const rows = 18;
      const forward = SIGN[dir] > 0;
      const jitter = Array.from({ length: rows + 1 }, () => (rand.next() - 0.5) * 7);
      const poly = (sweep: number): string => {
        const edge = jitter.map((j, r) => {
          const along = (r / rows) * 100;
          const c = forward ? sweep + j : 100 - (sweep + j);
          return horiz ? [c, along] : [along, c];
        });
        const back = forward ? -30 : 130;
        const corners = horiz
          ? [
              [back, 100],
              [back, 0],
            ]
          : [
              [100, back],
              [0, back],
            ];
        const points = [...edge, ...corners].map(
          (p) => `${(p[0] as number).toFixed(2)}% ${(p[1] as number).toFixed(2)}%`,
        );
        return `polygon(${points.join(", ")})`;
      };
      tl.fromTo(
        to,
        { clipPath: poly(-8) },
        { clipPath: poly(112) },
        { at, duration, ease: resolveEase("inOut") },
      );
      tl.fromTo(from, { filter: "brightness(1)" }, { filter: "brightness(0.82)" }, opts);
      break;
    }
    case "light-sweep": {
      // A band of light crosses the frame. The scene changes while the band is over it.
      const overlay = plan.overlay;
      const cross = at + duration * 0.58;
      if (overlay) {
        const w = plan.size.width;
        tl.fromTo(overlay, { opacity: 0 }, { opacity: 1 }, { at: at - 0.02, duration: SWITCH });
        tl.fromTo(
          overlay,
          { x: -w * 1.45 },
          { x: w * 0.9 },
          { at, duration, ease: resolveEase("inOut") },
        );
        tl.fromTo(overlay, { opacity: 1 }, { opacity: 0 }, { at: at + duration, duration: SWITCH });
      }
      tl.fromTo(to, { opacity: 0 }, { opacity: 1 }, { at: cross, duration: SWITCH });
      tl.fromTo(
        from,
        { filter: "brightness(1)" },
        { filter: "brightness(1.4)" },
        { at, duration: cross - at, ease: resolveEase("in") },
      );
      tl.fromTo(
        to,
        { filter: "brightness(1.4)" },
        { filter: "brightness(1)" },
        { at: cross, duration: at + duration - cross, ease: resolveEase("out") },
      );
      break;
    }
    case "glitch": {
      // Stepped slices of the next scene tear through the old one, then the old one is gone.
      const steps = Math.max(5, Math.round(duration * 18));
      const stepSec = duration / steps;
      for (let i = 0; i < steps; i += 1) {
        const t = at + i * stepSec;
        const share = (i + 1) / steps;
        const band = (): string => {
          if (i === steps - 1) return CLIP_FULL;
          const top = rand.range(0, 80);
          const height = rand.range(6, 18 + share * 60);
          return `inset(${top.toFixed(1)}% 0% ${Math.max(0, 100 - top - height).toFixed(1)}% 0%)`;
        };
        const shake = i === steps - 1 ? 0 : rand.range(-0.05, 0.05) * plan.size.width;
        tl.set(
          to,
          {
            clipPath: band(),
            x: shake,
            filter:
              i === steps - 1
                ? "hue-rotate(0deg)"
                : `hue-rotate(${Math.round(rand.range(-70, 70))}deg)`,
          },
          t,
        );
        tl.set(
          from,
          {
            x: i === steps - 1 ? 0 : -shake * 0.5,
            filter:
              i === steps - 1 ? "saturate(1)" : `saturate(${rand.range(1.4, 2.4).toFixed(2)})`,
          },
          t,
        );
      }
      break;
    }
    case "iris": {
      tl.fromTo(
        to,
        { clipPath: "circle(0% at 50% 50%)" },
        { clipPath: "circle(75% at 50% 50%)" },
        { at, duration, ease: resolveEase("inOut") },
      );
      tl.fromTo(from, { scale: 1 }, { scale: 1.06 }, opts);
      break;
    }
    case "split-open": {
      const closed = horiz ? "inset(0% 50% 0% 50%)" : "inset(50% 0% 50% 0%)";
      tl.fromTo(
        to,
        { clipPath: closed },
        { clipPath: CLIP_FULL },
        { at, duration, ease: resolveEase("outQuart") },
      );
      tl.fromTo(from, { scale: 1 }, { scale: 1.05 }, opts);
      break;
    }
    case "luma-dissolve": {
      // A true luminance matte. A seeded cloud of grey is the matte; the new scene shows wherever
      // the matte is darker than a level that rises with time, so it blooms out of the dark parts
      // first and the last bright specks fill in at the end.
      const els = tl.targets(to) as { style: { setProperty(n: string, v: string): void } }[];
      tl.fromTo(to, { "--luma": 0 }, { "--luma": 1 }, { at, duration, ease: resolveEase("inOut") });
      const seed = plan.seed ?? 0;
      const target = tl.targets(to)[0];
      tl.addApplier((time) => {
        const raw = target ? tl.sample(target, "--luma", time) : undefined;
        const progress = typeof raw === "number" ? raw : time >= at + duration ? 1 : 0;
        for (const el of els) {
          if (progress >= 1) {
            for (const name of ["mask-image", "-webkit-mask-image"])
              el.style.setProperty(name, "none");
            continue;
          }
          const matte = `url("${lumaMatte(seed, progress)}")`;
          el.style.setProperty("mask-image", matte);
          el.style.setProperty("-webkit-mask-image", matte);
          el.style.setProperty("mask-mode", "luminance");
          el.style.setProperty("mask-size", "100% 100%");
          el.style.setProperty("-webkit-mask-size", "100% 100%");
          el.style.setProperty("mask-repeat", "no-repeat");
        }
      });
      tl.fromTo(from, { scale: 1 }, { scale: 0.98 }, opts);
      break;
    }
    case "blinds": {
      const tiles = 10;
      const w = Math.round(plan.size.width / tiles);
      const a = horiz ? "90deg" : "180deg";
      tl.set(
        to,
        {
          ...mask(`linear-gradient(${a}, #000 var(--w), transparent var(--w))`),
          ...maskSize(horiz ? `${w}px 100%` : `100% ${Math.round(plan.size.height / tiles)}px`),
          maskRepeat: "repeat",
          WebkitMaskRepeat: "repeat",
        },
        0,
      );
      tl.fromTo(
        to,
        { "--w": "0%" },
        { "--w": "101%" },
        { at, duration, ease: resolveEase("inOut") },
      );
      break;
    }
    case "flip": {
      const spin = SIGN[dir] * (horiz ? 1 : -1);
      const axisName = horiz ? "rotateY" : "rotateX";
      tl.fromTo(
        from,
        { [axisName]: 0 },
        { [axisName]: -90 * spin },
        { at, duration: half, ease: resolveEase("in") },
      );
      tl.fromTo(to, { opacity: 0 }, { opacity: 1 }, { at: mid, duration: SWITCH });
      tl.fromTo(
        to,
        { [axisName]: 90 * spin },
        { [axisName]: 0 },
        { at: mid, duration: half, ease: resolveEase("out") },
      );
      break;
    }
    case "dip": {
      // Out to the ground color and back in. The stage behind both scenes is that color.
      tl.fromTo(
        from,
        { opacity: 1 },
        { opacity: 0 },
        { at, duration: half, ease: resolveEase("in") },
      );
      tl.fromTo(
        to,
        { opacity: 0 },
        { opacity: 1 },
        { at: mid, duration: half, ease: resolveEase("out") },
      );
      break;
    }
    case "flash": {
      const overlay = plan.overlay;
      if (overlay) {
        tl.fromTo(
          overlay,
          { opacity: 0 },
          { opacity: 1 },
          { at, duration: half * 0.7, ease: resolveEase("out") },
        );
        tl.fromTo(
          overlay,
          { opacity: 1 },
          { opacity: 0 },
          { at: mid, duration: half * 1.3, ease: resolveEase("out") },
        );
      }
      tl.fromTo(to, { opacity: 0 }, { opacity: 1 }, { at: mid - 0.03, duration: SWITCH });
      tl.fromTo(
        to,
        { scale: 1.04 },
        { scale: 1 },
        { at: mid, duration: half, ease: resolveEase("out") },
      );
      break;
    }
  }
}

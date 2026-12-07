/**
 * Easing curves. Each maps progress in [0, 1] to eased progress, ending at exactly 1.
 *
 * UI motion never uses constant velocity: it looks mechanical. The one exception is
 * continuous motion where constant speed is the point (a spinner, drifting background,
 * scrolling credits). Use "drift" for that. The linter rejects the literal "linear".
 */

export type EaseFn = (t: number) => number;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * CSS style cubic-bezier. Solves x(t) = progress with Newton's method, falling back to
 * bisection, so the result is exact and does not depend on frame rate.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFn {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solve = (x: number): number => {
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-7) return t;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 40; i += 1) {
      const value = sampleX(t);
      if (Math.abs(value - x) < 1e-7) return t;
      if (x > value) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };

  return (progress) => {
    const p = clamp01(progress);
    if (p === 0 || p === 1) return p;
    return sampleY(solve(p));
  };
}

/**
 * A damped spring, as a closed form step response, so it can be seeked to any time.
 * bounce 0 is critically damped (no overshoot); 0.5 is a lively settle; 0.8 is very bouncy.
 */
export function spring(bounce = 0.3): EaseFn {
  const zeta = Math.max(0.12, 1 - clamp01(bounce) * 0.88);
  // Natural frequency chosen so the response is within 2% of 1 at progress 1.
  const omega = 4 / Math.min(zeta, 1);
  const step = (t: number): number => {
    if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * t);
    const phase = (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(damped * t);
    return 1 - decay * (Math.cos(damped * t) + phase);
  };
  const residual = 1 - step(1);
  return (progress) => {
    const p = clamp01(progress);
    if (p === 0 || p === 1) return p;
    // Blend out the small remaining error so the curve lands exactly on 1.
    return step(p) + residual * p * p * (3 - 2 * p);
  };
}

export interface PhysicsSpring {
  /** Stiffness k in N/m. Higher is snappier. */
  stiffness: number;
  /** Damping c in N s/m. Lower is bouncier. */
  damping: number;
  /** Mass in kg. */
  mass?: number | undefined;
}

export interface SpringCurve {
  /** Eased progress for normalized time 0 to 1, where 1 is the settle time. */
  ease: EaseFn;
  /** Real seconds until the motion is within 0.1 percent of rest. */
  settleSec: number;
  /** Damping ratio: below 1 it overshoots, 1 is critical, above 1 is sluggish. */
  dampingRatio: number;
  /** Largest value reached, as a multiple of the distance travelled. 1 means no overshoot. */
  peak: number;
}

/**
 * A spring from real physics (stiffness, damping, mass), as a closed form so any time can be
 * sampled directly. The curve is stretched over its settle time, which is returned so the
 * tween can be given that duration.
 */
export function springPhysics({ stiffness, damping, mass = 1 }: PhysicsSpring): SpringCurve {
  if (!(stiffness > 0) || !(damping >= 0) || !(mass > 0)) {
    throw new RangeError("spring needs stiffness > 0, damping >= 0 and mass > 0");
  }
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const step = (t: number): number => {
    if (zeta < 1) {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      return (
        1 -
        Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t))
      );
    }
    if (zeta === 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    const root = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * (zeta - root);
    const r2 = -omega * (zeta + root);
    return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
  };
  // Settle time: envelope below 0.1 percent. Found by stepping, so every regime is covered.
  let settleSec = 0.05;
  const dt = 0.005;
  let lastOutside = 0;
  for (let t = 0; t < 20; t += dt) {
    if (Math.abs(step(t) - 1) > 0.001) lastOutside = t;
  }
  settleSec = Math.max(settleSec, lastOutside + dt);
  let peak = 1;
  for (let t = 0; t <= settleSec; t += dt) peak = Math.max(peak, step(t));
  const residual = 1 - step(settleSec);
  const ease: EaseFn = (progress) => {
    const p = clamp01(progress);
    if (p === 0 || p === 1) return p;
    return step(p * settleSec) + residual * p * p * (3 - 2 * p);
  };
  return { ease, settleSec, dampingRatio: zeta, peak };
}

/**
 * A spring described by what it looks like: how far it overshoots (0.1 is 10 percent past the
 * target) and how long it takes to settle.
 */
export function springByOvershoot(overshoot: number, settleSec = 0.7): SpringCurve {
  const o = Math.min(0.95, Math.max(0, overshoot));
  if (o === 0) {
    const omega = 8 / settleSec;
    return springPhysics({ stiffness: omega * omega, damping: 2 * omega });
  }
  const ln = Math.log(o);
  const zeta = -ln / Math.sqrt(Math.PI * Math.PI + ln * ln);
  // Settle time of an underdamped spring is about 6.9 / (zeta * omega).
  const omega = 6.9 / (zeta * settleSec);
  return springPhysics({ stiffness: omega * omega, damping: 2 * zeta * omega });
}

const outExpo: EaseFn = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const inExpo: EaseFn = (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10));

/** The named easings available to compositions. */
export const eases = {
  /** Constant velocity, for continuous mechanical motion only. */
  drift: (t: number) => clamp01(t),
  /** Stop motion: eight held poses with an ease out between them, like animating on twos. */
  stepped: (t: number) => {
    const poses = 8;
    const k = Math.min(poses - 1, Math.floor(clamp01(t) * poses));
    return 1 - (1 - k / (poses - 1)) ** 3;
  },
  /** Material style standard curve: quick start, soft landing. The default for UI. */
  standard: cubicBezier(0.2, 0, 0, 1),
  /** Enter the frame: fast then settling. */
  out: cubicBezier(0.16, 1, 0.3, 1),
  outSoft: cubicBezier(0.25, 0.8, 0.25, 1),
  outExpo,
  outQuart: (t: number) => 1 - (1 - clamp01(t)) ** 4,
  outCubic: (t: number) => 1 - (1 - clamp01(t)) ** 3,
  /** Leave the frame: slow then accelerating. */
  in: cubicBezier(0.5, 0, 0.75, 0),
  inExpo,
  inOut: cubicBezier(0.65, 0, 0.35, 1),
  inOutQuart: (t: number) => {
    const p = clamp01(t);
    return p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2;
  },
  /** Small overshoot then settle. Use sparingly: one per scene. */
  backOut: cubicBezier(0.34, 1.56, 0.64, 1),
  spring: spring(0.3),
  springSoft: spring(0.12),
  springBouncy: spring(0.6),
} satisfies Record<string, EaseFn>;

export type EaseName = keyof typeof eases;

const easeNames = new WeakMap<object, string>();
for (const [name, fn] of Object.entries(eases)) easeNames.set(fn, name);

/** Remembers the name of an ease made on the fly, so tools that inspect motion can say what it was. */
export function nameEase(fn: EaseFn, name: string): EaseFn {
  easeNames.set(fn, name);
  return fn;
}

export function easeNameOf(fn: EaseFn): string | undefined {
  return easeNames.get(fn);
}

/**
 * Wraps an ease so the element first pulls back against its direction of travel, then goes. The
 * dip is `amount` of the travel (0.2 is a fifth of the way back) and takes the first `lead` share
 * of the time. Still starts at 0 and ends at exactly 1.
 */
export function withAnticipation(ease: EaseFn, amount: number, lead = 0.22, name?: string): EaseFn {
  const a = clamp01(amount);
  const fn: EaseFn = (progress) => {
    const p = clamp01(progress);
    if (p === 0 || p === 1) return p;
    if (p < lead) {
      const u = p / lead;
      return -a * u * u * (3 - 2 * u);
    }
    return -a + (1 + a) * ease((p - lead) / (1 - lead));
  };
  return nameEase(fn, name ?? `anticipate:${a}`);
}

/**
 * The ease a name stands for, including springs made by overshoot ("spring:0.18") and anticipation
 * ("anticipate:0.2:out", an amount and the ease it wraps). Unknown names
 * are constant speed. This is for drawing graphs; the runtime resolves eases itself.
 */
export function easeFromName(name: string): EaseFn {
  const found = (eases as Record<string, EaseFn | undefined>)[name];
  if (found) return found;
  if (name.startsWith("anticipate:")) {
    const [, amount, base] = name.split(":");
    return withAnticipation(easeFromName(base ?? "out"), Number(amount ?? 0.2), 0.22, name);
  }
  const [, amount] = name.split(":");
  if (amount !== undefined && Number.isFinite(Number(amount)))
    return springByOvershoot(Number(amount)).ease;
  return eases.drift;
}

export function resolveEase(ease: EaseName | EaseFn | undefined): EaseFn {
  if (ease === undefined) return eases.standard;
  if (typeof ease === "function") return ease;
  const found = (eases as Record<string, EaseFn | undefined>)[ease];
  if (!found) {
    const names = Object.keys(eases).join(", ");
    throw new Error(`Unknown ease "${String(ease)}". Available: ${names}`);
  }
  return found;
}

import { createRandom } from "./random.js";

/**
 * Celebration particles: confetti that falls and tumbles, balloons that rise and sway, sparkles that
 * twinkle. Every particle is a pure function of time and its own seeded numbers, so a frame is the
 * same whenever and however it is asked for. Positions are shares of the frame (0 to 1).
 */

export const PARTICLE_KINDS = ["confetti", "balloons", "sparkles"] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];

export interface Particle {
  /** Start position and the fall or rise speed, in frames per second. */
  x: number;
  y: number;
  speed: number;
  sway: number;
  swayRate: number;
  phase: number;
  /** Spin in degrees per second, and a size multiplier. */
  spin: number;
  size: number;
  /** Which palette colour, and which shape variant. */
  color: number;
  shape: number;
  /** When it starts, in seconds, so a burst can be spread out. */
  delay: number;
}

export interface ParticleSpec {
  kind: ParticleKind;
  count: number;
  seed: number;
  /** Seconds between the first piece leaving and the last. Default 1.2. */
  burst?: number;
  colors: number;
}

export function makeParticles(spec: ParticleSpec): Particle[] {
  const random = createRandom(spec.seed * 977 + spec.count);
  const out: Particle[] = [];
  for (let i = 0; i < spec.count; i += 1) {
    const base = {
      x: random.range(0.02, 0.98),
      phase: random.range(0, Math.PI * 2),
      color: random.int(0, Math.max(0, spec.colors - 1)),
      shape: random.int(0, 2),
      delay: random.range(0, spec.burst ?? 1.2),
    };
    if (spec.kind === "confetti") {
      out.push({
        ...base,
        y: random.range(-0.15, -0.02),
        speed: random.range(0.2, 0.42),
        sway: random.range(0.01, 0.05),
        swayRate: random.range(1.5, 3.5),
        spin: random.range(-420, 420),
        size: random.range(0.7, 1.3),
      });
    } else if (spec.kind === "balloons") {
      out.push({
        ...base,
        y: random.range(1.05, 1.25),
        speed: random.range(0.12, 0.2),
        sway: random.range(0.012, 0.03),
        swayRate: random.range(0.8, 1.6),
        spin: random.range(-6, 6),
        size: random.range(0.85, 1.25),
      });
    } else {
      out.push({
        ...base,
        y: random.range(0.05, 0.95),
        speed: 0,
        sway: 0,
        swayRate: random.range(1.4, 3.2),
        spin: random.range(-30, 30),
        size: random.range(0.5, 1.2),
      });
    }
  }
  return out;
}

export interface ParticleState {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  opacity: number;
}

/** Where a particle is at a time. Confetti and balloons wrap, so a long scene stays full. */
export function particleAt(kind: ParticleKind, p: Particle, t: number): ParticleState {
  const age = t - p.delay;
  if (age < 0) return { x: p.x, y: p.y, rotation: 0, scale: 0, opacity: 0 };
  if (kind === "sparkles") {
    const twinkle = 0.5 + 0.5 * Math.sin(age * p.swayRate + p.phase);
    const on = twinkle ** 3;
    return {
      x: p.x,
      y: p.y,
      rotation: p.spin * age * 0.2,
      scale: p.size * (0.35 + 0.65 * on),
      opacity: Math.min(1, age * 3) * (0.15 + 0.85 * on),
    };
  }
  const travel = age * p.speed;
  const span = kind === "confetti" ? 1.25 : 1.4;
  const wrapped = travel % span;
  const y = kind === "confetti" ? p.y + wrapped : p.y - wrapped;
  return {
    x: p.x + p.sway * Math.sin(age * p.swayRate + p.phase),
    y,
    rotation: p.spin * age + (kind === "balloons" ? 6 * Math.sin(age * p.swayRate + p.phase) : 0),
    scale: p.size,
    opacity: Math.min(1, age * 4),
  };
}

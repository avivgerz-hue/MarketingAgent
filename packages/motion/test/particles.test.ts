import { describe, expect, it } from "vitest";
import { makeParticles, type PARTICLE_KINDS, particleAt } from "../src/index.js";

const spec = (kind: (typeof PARTICLE_KINDS)[number]) => ({ kind, count: 40, seed: 5, colors: 4 });

describe("particles", () => {
  it("makes the same particles from the same seed, and different ones from another", () => {
    expect(makeParticles(spec("confetti"))).toEqual(makeParticles(spec("confetti")));
    expect(makeParticles({ ...spec("confetti"), seed: 6 })).not.toEqual(
      makeParticles(spec("confetti")),
    );
  });

  it("is a pure function of time", () => {
    const ps = makeParticles(spec("balloons"));
    expect(particleAt("balloons", ps[3]!, 2.37)).toEqual(particleAt("balloons", ps[3]!, 2.37));
  });

  it("makes confetti fall and balloons rise", () => {
    const c = makeParticles(spec("confetti"))[0]!;
    expect(particleAt("confetti", c, c.delay + 1).y).toBeGreaterThan(
      particleAt("confetti", c, c.delay + 0.2).y,
    );
    const b = makeParticles(spec("balloons"))[0]!;
    expect(particleAt("balloons", b, b.delay + 1).y).toBeLessThan(
      particleAt("balloons", b, b.delay + 0.2).y,
    );
  });

  it("keeps a long scene full: positions wrap and stay inside a bounded span", () => {
    const ps = makeParticles(spec("confetti"));
    for (const p of ps) {
      for (const t of [0.5, 5, 20, 60]) {
        const s = particleAt("confetti", p, t);
        expect(s.y).toBeGreaterThan(-0.3);
        expect(s.y).toBeLessThan(1.3);
      }
    }
  });

  it("twinkles sparkles in place", () => {
    const p = makeParticles(spec("sparkles"))[0]!;
    const a = particleAt("sparkles", p, p.delay + 0.3);
    const b = particleAt("sparkles", p, p.delay + 1.1);
    expect(a.x).toBe(b.x);
    expect(a.y).toBe(b.y);
    expect(a.scale === b.scale && a.opacity === b.opacity).toBe(false);
  });

  it("holds each particle back until its delay", () => {
    const p = makeParticles(spec("confetti")).find((q) => q.delay > 0.3)!;
    expect(particleAt("confetti", p, p.delay - 0.1).opacity).toBe(0);
  });
});

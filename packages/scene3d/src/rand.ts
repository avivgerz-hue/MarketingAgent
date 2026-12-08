/** A small seeded generator (mulberry32), so every random choice in a scene is repeatable. */
export function seeded(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth, repeatable noise in -1 to 1 from a seed and a time, made of a few slow sine waves. */
export function wobble(seed: number, channel: number, t: number): number {
  const r = seeded(seed * 7919 + channel * 104729);
  let sum = 0;
  let norm = 0;
  for (let k = 0; k < 4; k += 1) {
    const freq = 0.35 + r() * (1.1 + k * 0.9);
    const phase = r() * Math.PI * 2;
    const amp = 1 / (1 + k * 0.7);
    sum += amp * Math.sin(t * freq * Math.PI * 2 + phase);
    norm += amp;
  }
  return sum / norm;
}

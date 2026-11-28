export interface StaggerOptions {
  /** Seconds between neighbouring units. */
  each: number;
  /** Where the sequence starts: an end, the middle, or a specific unit index. */
  from?: "start" | "end" | "center" | number | undefined;
  /** Shapes the spacing. Eases the unit positions so a cascade can accelerate or settle. */
  ease?: ((t: number) => number) | undefined;
}

export type StaggerSpec = number | StaggerOptions;

/** Delay in seconds for each of `count` units. The first delay is always 0. */
export function staggerDelays(count: number, spec: StaggerSpec | undefined): number[] {
  if (spec === undefined || count <= 1) return new Array<number>(count).fill(0);
  const options: StaggerOptions = typeof spec === "number" ? { each: spec } : spec;
  const from = options.from ?? "start";
  const span = options.each * (count - 1);
  const distance = (index: number): number => {
    if (from === "start") return index;
    if (from === "end") return count - 1 - index;
    if (from === "center") return Math.abs(index - (count - 1) / 2);
    const origin = Math.min(count - 1, Math.max(0, from));
    return Math.abs(index - origin);
  };
  const raw = Array.from({ length: count }, (_, i) => distance(i));
  const max = Math.max(...raw);
  if (max === 0) return raw;
  const ease = options.ease;
  return raw.map((d) => {
    const unit = d / max;
    return (ease ? ease(unit) : unit) * span;
  });
}

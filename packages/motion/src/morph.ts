import { createRandom } from "./random.js";

/**
 * Shape morphing between any two SVG paths, with no dependency. Both paths are flattened, resampled
 * to the same number of points at equal arc length, wound the same way and turned so that the
 * points line up as closely as they can, and then every point moves in a straight line. All of
 * it is a pure function of the two paths and the progress, so every frame is reproducible.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Subpath {
  points: Point[];
  closed: boolean;
}

const COMMAND = /([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi;

/** The numbers each command takes. */
const ARITY: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

const CURVE_STEPS = 24;

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function quadratic(p0: Point, p1: Point, p2: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

/** An elliptical arc as points, from the endpoint parameterisation of the SVG specification. */
function arcPoints(
  from: Point,
  rxIn: number,
  ryIn: number,
  rotation: number,
  large: boolean,
  sweep: boolean,
  to: Point,
): Point[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (from.x === to.x && from.y === to.y)) return [to];
  const phi = (rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator));
  const cx1 = (factor * rx * y1) / ry;
  const cy1 = (-factor * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const length = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const a = Math.acos(Math.max(-1, Math.min(1, dot / length)));
    return ux * vy - uy * vx < 0 ? -a : a;
  };
  const start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let delta = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const steps = Math.max(8, Math.ceil(Math.abs(delta) / (Math.PI / 16)));
  const out: Point[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const a = start + (delta * i) / steps;
    out.push({
      x: cos * rx * Math.cos(a) - sin * ry * Math.sin(a) + cx,
      y: sin * rx * Math.cos(a) + cos * ry * Math.sin(a) + cy,
    });
  }
  return out;
}

/** Flattens SVG path data to polylines, one per subpath. Curves are sampled, arcs converted. */
export function parsePath(d: string): Subpath[] {
  const tokens: (string | number)[] = [];
  for (const match of d.matchAll(COMMAND)) {
    tokens.push(match[1] ?? Number(match[2]));
  }
  const subpaths: Subpath[] = [];
  let current: Subpath | undefined;
  let pen: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let lastControl: Point | undefined;
  let lastQuad: Point | undefined;
  let command = "";
  let i = 0;
  const take = (n: number): number[] => {
    const out: number[] = [];
    for (let k = 0; k < n; k += 1) {
      const value = tokens[i];
      if (typeof value !== "number") throw new Error(`The path "${d.slice(0, 40)}" is malformed.`);
      out.push(value);
      i += 1;
    }
    return out;
  };
  const begin = (p: Point) => {
    current = { points: [p], closed: false };
    subpaths.push(current);
  };
  while (i < tokens.length) {
    const token = tokens[i];
    if (typeof token === "string") {
      command = token;
      i += 1;
    } else if (command === "") {
      throw new Error("A path has to start with a command.");
    } else if (command === "M") command = "L";
    else if (command === "m") command = "l";
    const lower = command.toLowerCase();
    const relative = command === lower;
    const ox = relative ? pen.x : 0;
    const oy = relative ? pen.y : 0;
    if (lower === "z") {
      if (current) {
        current.closed = true;
        pen = { ...start };
      }
      lastControl = undefined;
      lastQuad = undefined;
      if (typeof tokens[i] !== "number") continue;
      // Numbers after z start a new subpath from the same point.
      command = "L";
      continue;
    }
    const args = take(ARITY[lower] ?? 0);
    const a = (n: number) => args[n] as number;
    if (lower === "m") {
      pen = { x: a(0) + ox, y: a(1) + oy };
      start = { ...pen };
      begin(pen);
      lastControl = undefined;
      lastQuad = undefined;
      // Further pairs after a move are lines.
      command = relative ? "l" : "L";
    } else {
      if (!current) begin(pen);
      const into = current as Subpath;
      if (lower === "l") {
        pen = { x: a(0) + ox, y: a(1) + oy };
        into.points.push(pen);
        lastControl = undefined;
        lastQuad = undefined;
      } else if (lower === "h") {
        pen = { x: a(0) + ox, y: pen.y };
        into.points.push(pen);
        lastControl = undefined;
        lastQuad = undefined;
      } else if (lower === "v") {
        pen = { x: pen.x, y: a(0) + oy };
        into.points.push(pen);
        lastControl = undefined;
        lastQuad = undefined;
      } else if (lower === "c" || lower === "s") {
        const p0 = pen;
        let p1: Point;
        let k = 0;
        if (lower === "c") {
          p1 = { x: a(0) + ox, y: a(1) + oy };
          k = 2;
        } else {
          p1 = lastControl ? { x: 2 * p0.x - lastControl.x, y: 2 * p0.y - lastControl.y } : p0;
        }
        const p2 = { x: a(k) + ox, y: a(k + 1) + oy };
        const p3 = { x: a(k + 2) + ox, y: a(k + 3) + oy };
        for (let step = 1; step <= CURVE_STEPS; step += 1) {
          into.points.push(cubic(p0, p1, p2, p3, step / CURVE_STEPS));
        }
        pen = p3;
        lastControl = p2;
        lastQuad = undefined;
      } else if (lower === "q" || lower === "t") {
        const p0 = pen;
        let p1: Point;
        let k = 0;
        if (lower === "q") {
          p1 = { x: a(0) + ox, y: a(1) + oy };
          k = 2;
        } else {
          p1 = lastQuad ? { x: 2 * p0.x - lastQuad.x, y: 2 * p0.y - lastQuad.y } : p0;
        }
        const p2 = { x: a(k) + ox, y: a(k + 1) + oy };
        for (let step = 1; step <= CURVE_STEPS; step += 1) {
          into.points.push(quadratic(p0, p1, p2, step / CURVE_STEPS));
        }
        pen = p2;
        lastQuad = p1;
        lastControl = undefined;
      } else if (lower === "a") {
        const target = { x: a(5) + ox, y: a(6) + oy };
        into.points.push(...arcPoints(pen, a(0), a(1), a(2), a(3) !== 0, a(4) !== 0, target));
        pen = target;
        lastControl = undefined;
        lastQuad = undefined;
      }
    }
  }
  return subpaths.filter((s) => s.points.length > 1);
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Signed area, positive for clockwise on a screen (y down). */
export function signedArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i] as Point;
    const q = points[(i + 1) % points.length] as Point;
    sum += p.x * q.y - q.x * p.y;
  }
  return sum / 2;
}

/** `count` points at equal arc length along a polyline (closed ones wrap, open ones keep both ends). */
export function resample(points: readonly Point[], count: number, closed: boolean): Point[] {
  const loop = closed ? [...points, points[0] as Point] : [...points];
  const lengths = [0];
  for (let i = 1; i < loop.length; i += 1) {
    lengths.push((lengths[i - 1] as number) + dist(loop[i - 1] as Point, loop[i] as Point));
  }
  const total = lengths[lengths.length - 1] as number;
  if (total === 0) return Array.from({ length: count }, () => ({ ...(points[0] as Point) }));
  const out: Point[] = [];
  let segment = 1;
  for (let k = 0; k < count; k += 1) {
    const at = closed ? (k / count) * total : (k / (count - 1)) * total;
    while (segment < loop.length - 1 && (lengths[segment] as number) < at) segment += 1;
    const a = loop[segment - 1] as Point;
    const b = loop[segment] as Point;
    const span = (lengths[segment] as number) - (lengths[segment - 1] as number);
    const u = span === 0 ? 0 : (at - (lengths[segment - 1] as number)) / span;
    out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  }
  return out;
}

/** Turns `to` (and flips it if it winds the other way) so that its points sit near `from`'s. */
function align(from: Point[], to: Point[], closed: boolean): Point[] {
  const cost = (candidate: Point[], shift: number) => {
    let sum = 0;
    for (let i = 0; i < from.length; i += 1) {
      const p = from[i] as Point;
      const q = candidate[(i + shift) % candidate.length] as Point;
      sum += (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    }
    return sum;
  };
  const options: Point[][] = [to];
  if (closed) {
    if (signedArea(from) * signedArea(to) < 0) options[0] = [...to].reverse();
  } else {
    options.push([...to].reverse());
  }
  let best = { cost: Number.POSITIVE_INFINITY, points: to };
  for (const candidate of options) {
    const shifts = closed ? candidate.length : 1;
    for (let shift = 0; shift < shifts; shift += 1) {
      const c = cost(candidate, shift);
      if (c < best.cost) {
        best = {
          cost: c,
          points: candidate.map((_, i) => candidate[(i + shift) % candidate.length] as Point),
        };
      }
    }
  }
  return best.points;
}

const f = (n: number) => Number(n.toFixed(2));

/** A smooth closed or open curve through the points, as cubic Beziers (Catmull-Rom). */
export function smoothPath(points: readonly Point[], closed: boolean): string {
  const n = points.length;
  const at = (i: number) =>
    closed
      ? (points[((i % n) + n) % n] as Point)
      : (points[Math.max(0, Math.min(n - 1, i))] as Point);
  let d = `M${f(at(0).x)} ${f(at(0).y)}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    d += `C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return closed ? `${d}Z` : d;
}

const centroid = (points: readonly Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
});

const extent = (points: readonly Point[]): number => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
};

export interface MorphOptions {
  /** Points per subpath. More is smoother and slower. Default 96. */
  points?: number | undefined;
}

/**
 * A function from progress to path data that carries `fromD` into `toD`. Paths with several
 * subpaths pair them by size, and a subpath with no partner shrinks to (or grows from) its own
 * centre. Progress 0 and 1 give the original path data exactly.
 */
export function morphPaths(
  fromD: string,
  toD: string,
  options: MorphOptions = {},
): (progress: number) => string {
  const n = Math.max(12, options.points ?? 96);
  const a = parsePath(fromD).sort((p, q) => extent(q.points) - extent(p.points));
  const b = parsePath(toD).sort((p, q) => extent(q.points) - extent(p.points));
  const pairs = Math.max(a.length, b.length);
  const frames: { from: Point[]; to: Point[]; closed: boolean }[] = [];
  for (let k = 0; k < pairs; k += 1) {
    const one = a[k];
    const two = b[k];
    const closed = (one ?? two)?.closed === true && (two ?? one)?.closed === true;
    const from = one ? resample(one.points, n, closed) : undefined;
    const to = two ? resample(two.points, n, closed) : undefined;
    if (from && to) frames.push({ from, to: align(from, to, closed), closed });
    else if (from) {
      const c = centroid(from);
      frames.push({ from, to: from.map(() => ({ ...c })), closed });
    } else if (to) {
      const c = centroid(to);
      frames.push({ from: to.map(() => ({ ...c })), to, closed });
    }
  }
  return (progress) => {
    if (progress <= 0) return fromD;
    if (progress >= 1) return toD;
    return frames
      .map((frame) =>
        smoothPath(
          frame.from.map((p, i) => {
            const q = frame.to[i] as Point;
            return { x: p.x + (q.x - p.x) * progress, y: p.y + (q.y - p.y) * progress };
          }),
          frame.closed,
        ),
      )
      .join("");
  };
}

// ---- liquid blobs ----------------------------------------------------------------------------

export interface BlobSpec {
  seed: number | string;
  /** Number of lobes, 5 to 12. */
  points?: number | undefined;
  /** How far the radius wanders from a circle, 0 to 0.6. */
  irregularity?: number | undefined;
}

/** A smooth blob inside the 0 to 100 box, the same for the same seed. */
export function blobPoints(spec: BlobSpec, wobble?: { time: number; amount: number }): Point[] {
  const count = Math.max(5, Math.min(12, spec.points ?? 8));
  const irregularity = Math.max(0, Math.min(0.6, spec.irregularity ?? 0.22));
  const rand = createRandom(`${spec.seed}:blob`);
  const out: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const base = 1 - irregularity * rand.next();
    const phase = rand.range(0, 6.283);
    const rate = rand.range(0.5, 1.2);
    const wave = wobble ? Math.sin(wobble.time * rate * 2 + phase) * wobble.amount : 0;
    const radius = 46 * Math.max(0.3, Math.min(1, base + wave));
    const angle = (i / count) * Math.PI * 2;
    out.push({ x: 50 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius });
  }
  return out;
}

/** Path data of a blob, optionally wobbling at a time: liquid that is a pure function of time. */
export function blobPath(spec: BlobSpec, wobble?: { time: number; amount: number }): string {
  return smoothPath(blobPoints(spec, wobble), true);
}

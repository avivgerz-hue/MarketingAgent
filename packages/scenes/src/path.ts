/**
 * Paths for text that follows a curve. Only absolute M, L, Q and C commands are read: enough for
 * arcs, waves and swooshes, small enough to check completely. Curves are flattened to short
 * straight pieces, and a position along the path is a distance in pixels, so characters land
 * exactly where their advance widths put them.
 */

export interface Point {
  x: number;
  y: number;
}

export interface FlatPath {
  points: Point[];
  /** Distance from the start to each point. */
  lengths: number[];
  length: number;
}

export class PathError extends Error {
  override name = "PathError";
}

const CURVE_STEPS = 40;

/** Reads path data in a 0 to 100 box and returns it scaled into a width by height box, flattened. */
export function flattenPath(d: string, width: number, height: number): FlatPath {
  const tokens = d.match(/[MLQC]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens || tokens.length === 0) throw new PathError("The path is empty.");
  const sx = width / 100;
  const sy = height / 100;
  const points: Point[] = [];
  let i = 0;
  let command = "";
  let pen: Point = { x: 0, y: 0 };
  const num = (): number => {
    const raw = tokens[i];
    i += 1;
    const value = Number(raw);
    if (raw === undefined || Number.isNaN(value)) {
      throw new PathError(`The path has "${raw ?? "nothing"}" where a number belongs.`);
    }
    return value;
  };
  const read = (): Point => ({ x: num() * sx, y: num() * sy });
  while (i < tokens.length) {
    const token = tokens[i] as string;
    if (/[MLQC]/i.test(token)) {
      if (token !== token.toUpperCase()) {
        throw new PathError(
          `Use capital letters in the path: "${token}" is relative, and only absolute commands are read.`,
        );
      }
      command = token;
      i += 1;
    } else if (command === "") {
      throw new PathError("The path must start with M.");
    } else if (command === "M") {
      command = "L";
    }
    if (command === "M" || command === "L") {
      pen = read();
      points.push(pen);
    } else if (command === "Q") {
      const c = read();
      const e = read();
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const u = 1 - t;
        points.push({
          x: u * u * pen.x + 2 * u * t * c.x + t * t * e.x,
          y: u * u * pen.y + 2 * u * t * c.y + t * t * e.y,
        });
      }
      pen = e;
    } else if (command === "C") {
      const c1 = read();
      const c2 = read();
      const e = read();
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const u = 1 - t;
        points.push({
          x: u ** 3 * pen.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * e.x,
          y: u ** 3 * pen.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * e.y,
        });
      }
      pen = e;
    } else {
      throw new PathError(`Unknown path command "${command}". Use M, L, Q and C.`);
    }
  }
  if (points.length < 2) throw new PathError("The path needs at least two points.");
  const lengths = [0];
  for (let k = 1; k < points.length; k += 1) {
    const a = points[k - 1] as Point;
    const b = points[k] as Point;
    lengths.push((lengths[k - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { points, lengths, length: lengths[lengths.length - 1] as number };
}

/** The point at a distance along the path, and the direction of the path there in degrees. */
export function pointAt(path: FlatPath, distance: number): Point & { angle: number } {
  const s = Math.min(path.length, Math.max(0, distance));
  let lo = 0;
  let hi = path.lengths.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((path.lengths[mid] as number) <= s) lo = mid;
    else hi = mid;
  }
  const a = path.points[lo] as Point;
  const b = path.points[hi] as Point;
  const span = (path.lengths[hi] as number) - (path.lengths[lo] as number);
  const t = span === 0 ? 0 : (s - (path.lengths[lo] as number)) / span;
  // The direction is taken over a short window so a corner between two pieces does not snap.
  const behind = path.points[Math.max(0, lo - 1)] as Point;
  const ahead = path.points[Math.min(path.points.length - 1, hi + 1)] as Point;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI,
  };
}

import type { Viseme } from "./rig.js";

/**
 * Mouth shapes, drawn in a box about 14 units wide with the centre of the lips at the origin.
 * `kind` says whether the path is a line (stroked) or an opening (filled with the dark of the mouth).
 */
export interface MouthShape {
  d: string;
  kind: "line" | "open";
  /** A strip of teeth, when the shape shows them. */
  teeth?: string;
}

const r = (n: number) => Math.round(n * 100) / 100;

/** The path for a mouth shape. `smile` bends the resting line: 1 is a grin, -1 a frown. */
export function mouthShape(viseme: Viseme, smile: number): MouthShape {
  switch (viseme) {
    case "rest": {
      const corner = r(-smile * 2.4);
      const middle = r(smile * 4.4 + 0.4);
      return { kind: "line", d: `M -6 ${corner} Q 0 ${middle} 6 ${corner}` };
    }
    case "mbp":
      return {
        kind: "line",
        d: `M -5.5 ${r(-smile * 0.8)} Q 0 ${r(smile * 1.4)} 5.5 ${r(-smile * 0.8)}`,
      };
    case "fv":
      return {
        kind: "open",
        d: "M -6 -1.2 Q 0 -2.6 6 -1.2 L 5 2.2 Q 0 3.8 -5 2.2 Z",
        teeth: "M -4.6 -1.6 Q 0 -2.5 4.6 -1.6 L 4.3 0.4 Q 0 -0.3 -4.3 0.4 Z",
      };
    case "o":
      return { kind: "open", d: "M 0 -4.6 C 3.6 -4.6 3.6 4.8 0 4.8 C -3.6 4.8 -3.6 -4.6 0 -4.6 Z" };
    case "u":
      return { kind: "open", d: "M 0 -2.6 C 2.8 -2.6 2.8 2.8 0 2.8 C -2.8 2.8 -2.8 -2.6 0 -2.6 Z" };
    case "e":
      return {
        kind: "open",
        d: "M -7 -1 Q 0 -3 7 -1 Q 0 6.2 -7 -1 Z",
        teeth: "M -5.6 -1.4 Q 0 -2.9 5.6 -1.4 L 5 0.5 Q 0 -0.4 -5 0.5 Z",
      };
    case "a":
      return {
        kind: "open",
        d: "M -6.5 -2.2 Q 0 -4.4 6.5 -2.2 Q 6 8.4 0 8.8 Q -6 8.4 -6.5 -2.2 Z",
        teeth: "M -5.3 -2.4 Q 0 -4 5.3 -2.4 L 4.8 -0.2 Q 0 -1.4 -4.8 -0.2 Z",
      };
    case "i":
      return {
        kind: "open",
        d: "M -7 -0.6 Q 0 -2.2 7 -0.6 Q 0 3.8 -7 -0.6 Z",
        teeth: "M -5.8 -0.9 Q 0 -2 5.8 -0.9 L 5.2 0.4 Q 0 -0.2 -5.2 0.4 Z",
      };
    case "l":
      return {
        kind: "open",
        d: "M -5 -1.6 Q 0 -3.2 5 -1.6 Q 5 5.2 0 5.6 Q -5 5.2 -5 -1.6 Z",
        teeth: "M -4 -1.8 Q 0 -3 4 -1.8 L 3.6 -0.2 Q 0 -1 -3.6 -0.2 Z",
      };
    case "s":
      return {
        kind: "open",
        d: "M -6 -0.6 Q 0 -1.8 6 -0.6 Q 0 2.8 -6 -0.6 Z",
        teeth: "M -5 -0.8 Q 0 -1.6 5 -0.8 L 4.6 0.3 Q 0 -0.3 -4.6 0.3 Z",
      };
  }
}

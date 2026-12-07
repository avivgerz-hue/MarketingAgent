import type { PersonPose } from "@marketingagent/schema";
import type { Prim, Role } from "./kit.js";

/**
 * Geometric people in twelve poses. Each pose is a skeleton of points on the 100 by 100 canvas;
 * the figure is drawn from thick round lines and circles, so it restyles like any other object.
 * Roles S, P, K and H are shirt, pants, skin and hair.
 */

type Pt = readonly [number, number];
interface Pose {
  head: Pt;
  neck: Pt;
  hip: Pt;
  /** Shoulder, elbow, hand. */
  armL: readonly [Pt, Pt, Pt];
  armR: readonly [Pt, Pt, Pt];
  /** Hip, knee, foot. */
  legL: readonly [Pt, Pt, Pt];
  legR: readonly [Pt, Pt, Pt];
  /** Props drawn with the figure. */
  extra?: readonly Prim[];
}

const stand = { head: [50, 17], neck: [50, 28], hip: [50, 58] } as const;

export const POSES: Record<PersonPose, Pose> = {
  stand: {
    ...stand,
    armL: [
      [43, 31],
      [39, 46],
      [39, 59],
    ],
    armR: [
      [57, 31],
      [61, 46],
      [61, 59],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [56, 92],
    ],
  },
  wave: {
    ...stand,
    armL: [
      [43, 31],
      [39, 46],
      [39, 59],
    ],
    armR: [
      [57, 31],
      [70, 24],
      [76, 8],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [56, 92],
    ],
  },
  point: {
    ...stand,
    armL: [
      [43, 31],
      [39, 46],
      [39, 59],
    ],
    armR: [
      [57, 31],
      [74, 32],
      [92, 30],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [56, 92],
    ],
  },
  walk: {
    head: [52, 17],
    neck: [51, 28],
    hip: [50, 58],
    armL: [
      [44, 31],
      [50, 46],
      [56, 56],
    ],
    armR: [
      [58, 31],
      [52, 46],
      [44, 56],
    ],
    legL: [
      [47, 58],
      [41, 76],
      [33, 91],
    ],
    legR: [
      [53, 58],
      [58, 75],
      [66, 88],
    ],
  },
  run: {
    head: [60, 18],
    neck: [55, 28],
    hip: [46, 57],
    armL: [
      [50, 31],
      [62, 40],
      [72, 32],
    ],
    armR: [
      [56, 31],
      [40, 40],
      [30, 50],
    ],
    legL: [
      [44, 57],
      [60, 66],
      [56, 86],
    ],
    legR: [
      [48, 57],
      [34, 72],
      [18, 82],
    ],
  },
  sit: {
    head: [46, 18],
    neck: [46, 29],
    hip: [46, 60],
    armL: [
      [40, 32],
      [42, 46],
      [58, 52],
    ],
    armR: [
      [52, 32],
      [58, 46],
      [64, 54],
    ],
    legL: [
      [44, 62],
      [70, 62],
      [72, 90],
    ],
    legR: [
      [48, 62],
      [76, 62],
      [78, 90],
    ],
    extra: [
      ["r", 28, 62, 40, 6, 2, "m"],
      ["l", 32, 68, 32, 92, 4, "m"],
      ["l", 62, 68, 62, 92, 4, "m"],
    ],
  },
  celebrate: {
    ...stand,
    armL: [
      [43, 31],
      [34, 18],
      [26, 5],
    ],
    armR: [
      [57, 31],
      [66, 18],
      [74, 5],
    ],
    legL: [
      [46, 58],
      [40, 75],
      [34, 92],
    ],
    legR: [
      [54, 58],
      [60, 75],
      [66, 92],
    ],
  },
  think: {
    head: [52, 17],
    neck: [50, 28],
    hip: [50, 58],
    armL: [
      [43, 31],
      [50, 46],
      [62, 46],
    ],
    armR: [
      [57, 31],
      [66, 40],
      [54, 27],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [58, 92],
    ],
  },
  present: {
    ...stand,
    armL: [
      [43, 31],
      [28, 38],
      [14, 36],
    ],
    armR: [
      [57, 31],
      [66, 46],
      [76, 58],
    ],
    legL: [
      [46, 58],
      [44, 75],
      [42, 92],
    ],
    legR: [
      [54, 58],
      [56, 75],
      [58, 92],
    ],
  },
  carry: {
    ...stand,
    armL: [
      [43, 31],
      [48, 46],
      [66, 46],
    ],
    armR: [
      [57, 31],
      [62, 46],
      [72, 44],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [56, 92],
    ],
    extra: [
      ["r", 62, 34, 28, 24, 3, "a"],
      ["l", 62, 44, 90, 44, 3, "g"],
    ],
  },
  type: {
    head: [42, 19],
    neck: [43, 30],
    hip: [44, 60],
    armL: [
      [38, 33],
      [50, 46],
      [66, 52],
    ],
    armR: [
      [48, 33],
      [58, 48],
      [70, 54],
    ],
    legL: [
      [42, 62],
      [66, 62],
      [68, 90],
    ],
    legR: [
      [46, 62],
      [72, 62],
      [74, 90],
    ],
    extra: [
      ["r", 26, 62, 34, 6, 2, "m"],
      ["l", 30, 68, 30, 92, 4, "m"],
      ["r", 66, 54, 26, 4, 1, "i"],
      ["p", "M70 54 L74 36 H90 L90 54 Z", "i"],
      ["r", 72, 38, 16, 12, 1, "s"],
    ],
  },
  shrug: {
    head: [50, 18],
    neck: [50, 29],
    hip: [50, 58],
    armL: [
      [43, 31],
      [28, 44],
      [22, 34],
    ],
    armR: [
      [57, 31],
      [72, 44],
      [78, 34],
    ],
    legL: [
      [46, 58],
      [45, 75],
      [44, 92],
    ],
    legR: [
      [54, 58],
      [55, 75],
      [56, 92],
    ],
  },
};

/** The primitives of a figure in a pose, back to front. */
export function personPrims(pose: PersonPose): Prim[] {
  const spec = POSES[pose];
  const out: Prim[] = [];
  const line = (a: Pt, b: Pt, w: number, role: Role): Prim => [
    "l",
    a[0],
    a[1],
    b[0],
    b[1],
    w,
    role,
  ];
  // Back limbs first: the left side is the far side.
  out.push(line(spec.legL[0], spec.legL[1], 10, "P"), line(spec.legL[1], spec.legL[2], 9, "P"));
  out.push(line(spec.legL[2], [spec.legL[2][0] + 7, spec.legL[2][1]], 5, "i"));
  out.push(line(spec.armL[0], spec.armL[1], 7.5, "S"), line(spec.armL[1], spec.armL[2], 6, "K"));
  out.push(["c", spec.armL[2][0], spec.armL[2][1], 3.4, "K"]);
  out.push(line(spec.hip, [spec.hip[0], spec.hip[1] - 2], 17, "P"));
  out.push(line(spec.legR[0], spec.legR[1], 10, "P"), line(spec.legR[1], spec.legR[2], 9, "P"));
  out.push(line(spec.legR[2], [spec.legR[2][0] + 7, spec.legR[2][1]], 5, "i"));
  out.push(line([spec.neck[0], spec.neck[1] + 2], [spec.hip[0], spec.hip[1] - 6], 19, "S"));
  out.push(line(spec.neck, [spec.head[0], spec.head[1] + 8], 5.5, "K"));
  out.push(["c", spec.head[0], spec.head[1], 9, "K"]);
  out.push([
    "p",
    `M${spec.head[0] - 9.4} ${spec.head[1] - 1} A9.4 9.4 0 0 1 ${spec.head[0] + 9.4} ${spec.head[1] - 1} C${spec.head[0] + 4} ${spec.head[1] - 6} ${spec.head[0] - 4} ${spec.head[1] - 6} ${spec.head[0] - 9.4} ${spec.head[1] - 1} Z`,
    "H",
  ]);
  out.push(line(spec.armR[0], spec.armR[1], 7.5, "S"), line(spec.armR[1], spec.armR[2], 6, "K"));
  out.push(["c", spec.armR[2][0], spec.armR[2][1], 3.4, "K"]);
  if (spec.extra) out.push(...spec.extra);
  return out;
}

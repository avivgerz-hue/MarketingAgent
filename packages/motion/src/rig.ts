import { createRandom } from "./random.js";

/**
 * The character rig: a paper puppet skeleton, a library of poses, gestures built from them, a walk
 * cycle, seeded blinks, expressions and mouth shapes. Everything is a pure function of time and a
 * seed. The art is drawn elsewhere, in a frame where every bone hangs from its pivot at rest, so a
 * pose is only a set of angles: a joint can never stretch or come apart, whatever the angles are.
 */

export const BONES = [
  "lean",
  "head",
  "armL",
  "elbowL",
  "armR",
  "elbowR",
  "thighL",
  "kneeL",
  "thighR",
  "kneeR",
] as const;
export type Bone = (typeof BONES)[number];

/** Bone lengths and pivots in rig units, where a character is about 150 units tall. */
export const SKELETON = {
  torso: 38,
  neck: 6,
  head: 44,
  upperArm: 26,
  foreArm: 24,
  hand: 10,
  thigh: 30,
  shin: 30,
  foot: 8,
  shoulderX: 17,
  shoulderY: -32,
  hipX: 8,
} as const;

/** The angle each bone may reach, in degrees. Poses are checked against it. */
export const LIMITS: Record<Bone, [number, number]> = {
  lean: [-24, 24],
  head: [-34, 34],
  armL: [-14, 178],
  elbowL: [-28, 150],
  armR: [-14, 178],
  elbowR: [-28, 150],
  thighL: [-55, 55],
  kneeL: [0, 105],
  thighR: [-55, 55],
  kneeR: [0, 105],
};

export const HAND_SHAPES = ["relaxed", "open", "fist", "point", "thumb", "flat"] as const;
export type HandShape = (typeof HAND_SHAPES)[number];

export interface Pose {
  angles: Partial<Record<Bone, number>>;
  handL?: HandShape;
  handR?: HandShape;
  /** Hip height change in rig units, negative lowers the body. */
  y?: number;
}

const rest = (): Record<Bone, number> => ({
  lean: 0,
  head: 0,
  armL: 9,
  elbowL: 8,
  armR: 9,
  elbowR: 8,
  thighL: 2,
  kneeL: 0,
  thighR: -2,
  kneeR: 0,
});

/** Twenty four poses. Names are what an animator would call them. */
export const POSES: Record<string, Pose> = {
  idle: { angles: {} },
  relaxed: { angles: { armL: 14, elbowL: 14, armR: 14, elbowR: 14, head: 3 } },
  tall: { angles: { lean: -3, armL: 6, armR: 6, elbowL: 2, elbowR: 2 }, y: 2 },
  "arms-crossed": {
    angles: { armL: 40, elbowL: 120, armR: 40, elbowR: 120, head: -2 },
    handL: "flat",
    handR: "flat",
  },
  "hands-on-hips": {
    angles: { armL: 48, elbowL: 100, armR: 48, elbowR: 100 },
    handL: "flat",
    handR: "flat",
  },
  "point-out": {
    angles: { armR: 96, elbowR: 2, lean: 3, head: -4 },
    handR: "point",
  },
  "point-up": { angles: { armR: 168, elbowR: 2, head: -5 }, handR: "point" },
  "wave-a": { angles: { armR: 150, elbowR: 40, head: -6 }, handR: "open" },
  "wave-b": { angles: { armR: 150, elbowR: 76, head: -6 }, handR: "open" },
  "shrug-up": {
    angles: { armL: 44, elbowL: 72, armR: 44, elbowR: 72, head: 8 },
    handL: "open",
    handR: "open",
    y: 3,
  },
  "shrug-down": {
    angles: { armL: 24, elbowL: 40, armR: 24, elbowR: 40, head: 5 },
    handL: "open",
    handR: "open",
  },
  facepalm: { angles: { armL: 92, elbowL: 122, head: 14, lean: 6 }, handL: "flat", y: -2 },
  "thumbs-up": { angles: { armR: 62, elbowR: 82, head: -4 }, handR: "thumb" },
  "think-chin": {
    angles: { armR: 62, elbowR: 118, head: 8, armL: 30, elbowL: 100 },
    handR: "fist",
    handL: "flat",
  },
  "think-scratch": { angles: { armR: 124, elbowR: 104, head: -8 }, handR: "open" },
  surprised: {
    angles: { armL: 56, elbowL: 30, armR: 56, elbowR: 30, lean: -8, head: -6 },
    handL: "open",
    handR: "open",
    y: 3,
  },
  cheer: {
    angles: { armL: 160, elbowL: 20, armR: 160, elbowR: 20, head: -6, lean: -4 },
    handL: "fist",
    handR: "fist",
    y: 4,
  },
  recoil: { angles: { lean: -16, head: -12, armL: 40, elbowL: 40, armR: 40, elbowR: 40 }, y: 2 },
  "lean-in": { angles: { lean: 15, head: 8, armL: 18, armR: 18 }, y: -2 },
  "talk-open": { angles: { armL: 34, elbowL: 62, armR: 20, elbowR: 30, head: 2 }, handL: "open" },
  "talk-count": {
    angles: { armR: 52, elbowR: 92, armL: 12, head: -3 },
    handR: "point",
  },
  offer: { angles: { armL: 40, elbowL: 50, armR: 40, elbowR: 50 }, handL: "open", handR: "open" },
  shy: { angles: { armL: 16, elbowL: 40, armR: 16, elbowR: 40, head: 10, lean: 6 }, y: -1 },
  slump: { angles: { lean: 12, head: 16, armL: 4, armR: 4, elbowL: 4, elbowR: 4 }, y: -5 },
  "walk-contact": {
    angles: { thighL: -26, kneeL: 4, thighR: 26, kneeR: 14, armL: 22, armR: -4 },
  },
  "walk-passing": {
    angles: { thighL: 4, kneeL: 40, thighR: -4, kneeR: 2, armL: 8, armR: 8 },
    y: 1,
  },
};

export const POSE_NAMES = Object.keys(POSES);

const fullAngles = (pose: Pose): Record<Bone, number> => ({ ...rest(), ...pose.angles });

/** A step of a gesture: reach a pose, then hold it. */
interface Step {
  pose: string;
  /** Seconds to reach the pose from the one before. */
  reach: number;
  hold: number;
}

/** Gestures: the named things a character does with its arms, as short sequences of poses. */
export const GESTURES: Record<string, Step[]> = {
  point: [
    { pose: "point-out", reach: 0.22, hold: 0.7 },
    { pose: "idle", reach: 0.3, hold: 0 },
  ],
  wave: [
    { pose: "wave-a", reach: 0.25, hold: 0.05 },
    { pose: "wave-b", reach: 0.18, hold: 0.02 },
    { pose: "wave-a", reach: 0.18, hold: 0.02 },
    { pose: "wave-b", reach: 0.18, hold: 0.02 },
    { pose: "wave-a", reach: 0.18, hold: 0.05 },
    { pose: "idle", reach: 0.3, hold: 0 },
  ],
  shrug: [
    { pose: "shrug-up", reach: 0.2, hold: 0.55 },
    { pose: "shrug-down", reach: 0.25, hold: 0.2 },
    { pose: "idle", reach: 0.3, hold: 0 },
  ],
  facepalm: [
    { pose: "facepalm", reach: 0.3, hold: 1.0 },
    { pose: "idle", reach: 0.4, hold: 0 },
  ],
  "thumbs-up": [
    { pose: "thumbs-up", reach: 0.22, hold: 0.9 },
    { pose: "idle", reach: 0.3, hold: 0 },
  ],
  think: [
    { pose: "think-chin", reach: 0.35, hold: 1.1 },
    { pose: "think-scratch", reach: 0.25, hold: 0.6 },
    { pose: "idle", reach: 0.35, hold: 0 },
  ],
  cheer: [
    { pose: "cheer", reach: 0.16, hold: 0.7 },
    { pose: "idle", reach: 0.3, hold: 0 },
  ],
  recoil: [
    { pose: "recoil", reach: 0.1, hold: 0.55 },
    { pose: "idle", reach: 0.35, hold: 0 },
  ],
};

export const GESTURE_NAMES = Object.keys(GESTURES);

/** How long a gesture takes from its first move to its last. */
export function gestureSeconds(name: string): number {
  return (GESTURES[name] ?? []).reduce((n, s) => n + s.reach + s.hold, 0);
}

// ---- face ------------------------------------------------------------------------------------

export const EXPRESSIONS = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "surprised",
  "smug",
  "worried",
  "thinking",
] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export interface Face {
  /** Eyebrow height, -1 down to 1 up, and tilt in degrees (positive slopes the inner end down). */
  browY: number;
  browTilt: number;
  /** How open the eyes are, 0 closed to 1 wide. */
  eyeOpen: number;
  /** Where the pupils look, -1 to 1. */
  lookX: number;
  lookY: number;
  /** The mouth shape when nothing is being said. */
  mouth: Viseme;
  /** How far the mouth corners lift, -1 to 1: happy and sad bend the same shapes. */
  smile: number;
}

export const FACES: Record<Expression, Face> = {
  neutral: { browY: 0, browTilt: 0, eyeOpen: 1, lookX: 0, lookY: 0, mouth: "rest", smile: 0.2 },
  happy: { browY: 0.5, browTilt: -4, eyeOpen: 0.85, lookX: 0, lookY: 0, mouth: "rest", smile: 1 },
  sad: { browY: -0.2, browTilt: 14, eyeOpen: 0.8, lookX: 0, lookY: 0.4, mouth: "rest", smile: -1 },
  angry: {
    browY: -0.5,
    browTilt: 22,
    eyeOpen: 0.8,
    lookX: 0,
    lookY: 0,
    mouth: "rest",
    smile: -0.6,
  },
  surprised: { browY: 1, browTilt: 0, eyeOpen: 1.2, lookX: 0, lookY: 0, mouth: "o", smile: 0 },
  smug: {
    browY: 0.3,
    browTilt: -10,
    eyeOpen: 0.6,
    lookX: 0.3,
    lookY: 0,
    mouth: "rest",
    smile: 0.8,
  },
  worried: {
    browY: 0.4,
    browTilt: 16,
    eyeOpen: 1,
    lookX: -0.3,
    lookY: 0.2,
    mouth: "rest",
    smile: -0.5,
  },
  thinking: {
    browY: 0.2,
    browTilt: -6,
    eyeOpen: 0.9,
    lookX: 0.6,
    lookY: -0.7,
    mouth: "rest",
    smile: 0,
  },
};

/** The mouth shapes. Every phoneme maps to one of these. */
export const VISEMES = ["rest", "mbp", "fv", "o", "u", "e", "a", "i", "l", "s"] as const;
export type Viseme = (typeof VISEMES)[number];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};

// ---- performance -----------------------------------------------------------------------------

/** One thing a character does at a time. */
export type Action =
  | { at: number; pose: string; reach?: number }
  | { at: number; gesture: string }
  | { at: number; expression: Expression; reach?: number }
  | { at: number; walk: { to: number; seconds: number } }
  | { at: number; look: [number, number] };

export interface Performance {
  seed: number;
  /** The expression the character starts with. */
  expression: Expression;
  actions: Action[];
  /** Mouth shape changes, sorted by time: [seconds, viseme]. */
  visemes: [number, Viseme][];
  /** Whether it breathes and blinks on its own. Default true. */
  idle: boolean;
}

export interface RigState {
  angles: Record<Bone, number>;
  handL: HandShape;
  handR: HandShape;
  /** Body offset in rig units: x along the walk, y for bounce and posture. */
  x: number;
  y: number;
  squash: number;
  face: Face & { blink: number };
  viseme: Viseme;
}

/** When the character blinks: seeded, 2 to 5.5 seconds apart. Each blink is 0.16 s. */
export function blinkTimes(seed: number, duration: number): number[] {
  const random = createRandom(seed * 7919 + 13);
  const times: number[] = [];
  let t = 0.8 + random.next() * 1.6;
  while (t < duration) {
    times.push(Math.round(t * 1000) / 1000);
    t += 2.2 + random.next() * 3.3;
  }
  return times;
}

/** 0 open to 1 closed at time t, for a list of blink starts. */
export function blinkAmount(times: number[], t: number): number {
  for (const start of times) {
    const u = (t - start) / 0.16;
    if (u >= 0 && u <= 1) return u < 0.35 ? u / 0.35 : u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
    if (u > 1) continue;
    if (u < 0) break;
  }
  return 0;
}

/** Blends the angles of two poses. */
function mix(a: Record<Bone, number>, b: Record<Bone, number>, k: number): Record<Bone, number> {
  const out = { ...a };
  for (const bone of BONES) out[bone] = lerp(a[bone], b[bone], k);
  return out;
}

interface Segment {
  from: number;
  reach: number;
  to: number;
  pose: Pose;
}

/** Flattens poses and gestures into a list of timed targets. */
function segments(actions: Action[]): Segment[] {
  const out: Segment[] = [];
  for (const action of [...actions].sort((a, b) => a.at - b.at)) {
    if ("pose" in action) {
      out.push({
        from: action.at,
        reach: action.reach ?? 0.3,
        to: action.at + (action.reach ?? 0.3),
        pose: POSES[action.pose] ?? POSES.idle ?? { angles: {} },
      });
    } else if ("gesture" in action) {
      let t = action.at;
      for (const step of GESTURES[action.gesture] ?? []) {
        out.push({
          from: t,
          reach: step.reach,
          to: t + step.reach,
          pose: POSES[step.pose] ?? { angles: {} },
        });
        t += step.reach + step.hold;
        // the hold is the time until the next step starts
        const last = out[out.length - 1];
        if (last) last.to = t - step.hold;
      }
    }
  }
  return out;
}

/** The pose at a time: the last target reached, blended toward the next while it is arriving. */
function poseAt(segs: Segment[], t: number): { angles: Record<Bone, number>; pose: Pose } {
  let angles = fullAngles(POSES.idle as Pose);
  let held: Pose = POSES.idle as Pose;
  for (const s of segs) {
    if (t < s.from) break;
    const k = s.reach <= 0 ? 1 : smooth((t - s.from) / s.reach);
    angles = mix(angles, fullAngles(s.pose), k);
    if (k >= 0.5) held = s.pose;
    if (k < 1) break;
  }
  return { angles, pose: held };
}

/** The whole character at a time. */
export function solveRig(performance: Performance, t: number, duration = 60): RigState {
  const { actions } = performance;
  const segs = segments(actions);
  const { angles, pose } = poseAt(segs, t);
  const walks = actions.filter((a): a is Extract<Action, { walk: unknown }> => "walk" in a);
  let x = 0;
  let walking = 0;
  let startX = 0;
  for (const w of walks) {
    const end = w.at + w.walk.seconds;
    if (t >= end) {
      startX = w.walk.to;
      x = w.walk.to;
    } else if (t > w.at) {
      const k = smooth((t - w.at) / w.walk.seconds);
      x = lerp(startX, w.walk.to, k);
      walking = 1;
      // a stride is 0.9 seconds
      const phase = ((t - w.at) / 0.9) * Math.PI * 2;
      const a = 24 * Math.sin(phase);
      angles.thighL = a;
      angles.thighR = -a;
      angles.kneeL = 6 + 32 * Math.max(0, Math.sin(phase + Math.PI / 2));
      angles.kneeR = 6 + 32 * Math.max(0, Math.sin(phase - Math.PI / 2));
      angles.armL = 10 + 18 * Math.sin(phase + Math.PI);
      angles.armR = 10 + 18 * Math.sin(phase);
      angles.elbowL = 10;
      angles.elbowR = 10;
    }
  }
  let y = pose.y ?? 0;
  if (walking) y += Math.abs(Math.sin(((t - (walks[0]?.at ?? 0)) / 0.9) * Math.PI * 2)) * 2.2;
  // breathing
  let squash = 1;
  if (performance.idle) {
    squash = 1 + 0.008 * Math.sin(t * 2.1 + performance.seed);
    angles.lean += 0.8 * Math.sin(t * 1.3 + performance.seed * 2);
  }
  // expression
  let face = FACES[performance.expression];
  let lookOverride: [number, number] | undefined;
  for (const a of [...actions].sort((p, q) => p.at - q.at)) {
    if ("expression" in a && t >= a.at) {
      const k = smooth((t - a.at) / (a.reach ?? 0.2));
      const target = FACES[a.expression];
      face = {
        browY: lerp(face.browY, target.browY, k),
        browTilt: lerp(face.browTilt, target.browTilt, k),
        eyeOpen: lerp(face.eyeOpen, target.eyeOpen, k),
        lookX: lerp(face.lookX, target.lookX, k),
        lookY: lerp(face.lookY, target.lookY, k),
        mouth: k > 0.5 ? target.mouth : face.mouth,
        smile: lerp(face.smile, target.smile, k),
      };
    }
    if ("look" in a && t >= a.at) lookOverride = a.look;
  }
  const blink = performance.idle ? blinkAmount(blinkTimes(performance.seed, duration), t) : 0;
  let viseme: Viseme = face.mouth;
  for (const [at, v] of performance.visemes) {
    if (at <= t) viseme = v;
    else break;
  }
  return {
    angles,
    handL: pose.handL ?? "relaxed",
    handR: pose.handR ?? "relaxed",
    x,
    y,
    squash,
    face: {
      ...face,
      ...(lookOverride ? { lookX: lookOverride[0], lookY: lookOverride[1] } : {}),
      blink,
    },
    viseme,
  };
}

// ---- forward kinematics (for checks) ---------------------------------------------------------

export interface Joint {
  x: number;
  y: number;
}

const rotate = (p: Joint, deg: number): Joint => {
  const r = (deg * Math.PI) / 180;
  return { x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) };
};

/** Joint positions for a set of angles, in rig units, with the hip at the origin. */
export function forwardKinematics(angles: Record<Bone, number>): Record<string, Joint> {
  const S = SKELETON;
  const neck = rotate({ x: 0, y: -S.torso }, angles.lean);
  const chain = (origin: Joint, parentAngle: number, bones: [number, number][]): Joint[] => {
    let total = parentAngle;
    let at = origin;
    const points: Joint[] = [];
    for (const [length, angle] of bones) {
      total += angle;
      const step = rotate({ x: 0, y: length }, total);
      at = { x: at.x + step.x, y: at.y + step.y };
      points.push(at);
    }
    return points;
  };
  const shoulderL = {
    ...rotate({ x: -S.shoulderX, y: S.shoulderY + S.torso * 0 }, angles.lean),
  };
  const shoulderR = rotate({ x: S.shoulderX, y: S.shoulderY }, angles.lean);
  const [elbowL, handL] = chain(shoulderL, angles.lean, [
    [S.upperArm, angles.armL],
    [S.foreArm, angles.elbowL],
  ]) as [Joint, Joint];
  const [elbowR, handR] = chain(shoulderR, angles.lean, [
    [S.upperArm, -angles.armR],
    [S.foreArm, -angles.elbowR],
  ]) as [Joint, Joint];
  const hipL = { x: -S.hipX, y: 0 };
  const hipR = { x: S.hipX, y: 0 };
  const [kneeL, footL] = chain(hipL, 0, [
    [S.thigh, angles.thighL],
    [S.shin, angles.kneeL],
  ]) as [Joint, Joint];
  const [kneeR, footR] = chain(hipR, 0, [
    [S.thigh, angles.thighR],
    [S.shin, angles.kneeR],
  ]) as [Joint, Joint];
  return {
    neck,
    shoulderL,
    elbowL,
    handL,
    shoulderR,
    elbowR,
    handR,
    hipL,
    kneeL,
    footL,
    hipR,
    kneeR,
    footR,
  };
}

/** Distances between joints that must never change, whatever the pose. */
export function limbLengths(joints: Record<string, Joint>): Record<string, number> {
  const d = (a: string, b: string) => {
    const p = joints[a] as Joint;
    const q = joints[b] as Joint;
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  return {
    upperArmL: d("shoulderL", "elbowL"),
    foreArmL: d("elbowL", "handL"),
    upperArmR: d("shoulderR", "elbowR"),
    foreArmR: d("elbowR", "handR"),
    thighL: d("hipL", "kneeL"),
    shinL: d("kneeL", "footL"),
    thighR: d("hipR", "kneeR"),
    shinR: d("kneeR", "footR"),
  };
}

/** The angles of a named pose, filled in from the rest pose. */
export function poseAngles(name: string): Record<Bone, number> {
  const pose = POSES[name];
  if (!pose) throw new Error(`There is no pose "${name}".`);
  return fullAngles(pose);
}

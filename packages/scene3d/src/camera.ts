import { wobble } from "./rand.js";
import type { Camera3D, CameraMove, Vec3 } from "./spec.js";

export interface Pose {
  position: Vec3;
  target: Vec3;
  fov: number;
  /** Roll in degrees. */
  roll: number;
}

export function ease(kind: CameraMove["ease"], u: number): number {
  const x = Math.min(1, Math.max(0, u));
  switch (kind) {
    case "linear":
      return x;
    case "in":
      return x * x * x;
    case "out":
      return 1 - (1 - x) ** 3;
    case "inout":
      return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
    default:
      return x * x * (3 - 2 * x);
  }
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Rotates a vector about the y axis. */
function yaw(v: Vec3, degrees: number): Vec3 {
  const r = (degrees * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** What one move does to a pose after the share `u` (0 to 1, already eased) of it has played. */
export function applyMove(pose: Pose, move: CameraMove, u: number): Pose {
  const forward = norm(sub(pose.target, pose.position));
  const right = norm(cross(forward, [0, 1, 0]));
  switch (move.kind) {
    case "dolly":
      return { ...pose, position: add(pose.position, mul(forward, (move.distance ?? 0) * u)) };
    case "truck": {
      const d = mul(right, (move.distance ?? 0) * u);
      return { ...pose, position: add(pose.position, d), target: add(pose.target, d) };
    }
    case "crane": {
      const up = (move.distance ?? 0) * u;
      return {
        ...pose,
        position: add(pose.position, [0, up, 0]),
        target: add(pose.target, [0, (move.tilt ?? 0) * u, 0]),
      };
    }
    case "orbit": {
      const around = sub(pose.position, pose.target);
      return { ...pose, position: add(pose.target, yaw(around, (move.degrees ?? 0) * u)) };
    }
    case "pan": {
      const ahead = sub(pose.target, pose.position);
      return { ...pose, target: add(pose.position, yaw(ahead, (move.degrees ?? 0) * u)) };
    }
    case "zoom":
      return { ...pose, fov: pose.fov + ((move.fov ?? pose.fov) - pose.fov) * u };
    case "roll":
      return { ...pose, roll: pose.roll + (move.degrees ?? 0) * u };
  }
}

/**
 * The camera at a time. Moves play one after another in the order written; a move that has not
 * started leaves the pose as the moves before it left it, and one that has finished stays done.
 * Handheld shake is smooth seeded noise on the position and the target, never a random number.
 */
export function cameraAt(camera: Camera3D, t: number, seed: number): Pose {
  let pose: Pose = {
    position: [...camera.position] as Vec3,
    target: [...camera.target] as Vec3,
    fov: camera.fov,
    roll: 0,
  };
  for (const move of camera.moves) {
    if (t <= move.at) break;
    const u = ease(move.ease, (t - move.at) / move.duration);
    pose = applyMove(pose, move, u);
    if (t < move.at + move.duration) break;
  }
  if (camera.shake > 0) {
    const s = camera.shake;
    const n = (c: number) => wobble(seed, c, t) * s;
    pose = {
      ...pose,
      position: add(pose.position, [n(0), n(1) * 0.7, n(2) * 0.4]),
      target: add(pose.target, [n(3) * 0.6, n(4) * 0.5, 0]),
      roll: pose.roll + n(5) * 18,
    };
  }
  return pose;
}

/** The vertical field of view that keeps the horizontal view of a 16:9 frame on every aspect. */
export function fitFov(fov: number, aspect: number): number {
  const reference = 16 / 9;
  if (aspect >= reference) return fov;
  const half = Math.tan((fov * Math.PI) / 360);
  return (2 * Math.atan((half * reference) / aspect) * 180) / Math.PI;
}

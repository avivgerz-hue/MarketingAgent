import { mouthShape } from "./mouth.js";
import {
  BONES,
  type Bone,
  type HandShape,
  type Performance,
  type RigState,
  solveRig,
} from "./rig.js";

/** The slice of a DOM element the rig applier needs, so tests can use plain objects. */
export interface RigElement {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  querySelectorAll?(selector: string): ArrayLike<RigElement>;
}
export interface RigRoot extends RigElement {
  querySelectorAll(selector: string): ArrayLike<RigElement>;
}

const num = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * Moves a character's SVG to a state. The markup puts every bone in a group with data-bone, a pivot
 * and a sign (the right arm turns the other way), so a pose is only a list of rotations.
 */
export function applyRig(root: RigRoot, state: RigState): void {
  for (const el of Array.from(root.querySelectorAll("[data-bone]"))) {
    const bone = el.getAttribute("data-bone") as Bone;
    if (!BONES.includes(bone)) continue;
    const [px, py] = (el.getAttribute("data-pivot") ?? "0,0").split(",").map(Number);
    const sign = Number(el.getAttribute("data-sign") ?? 1);
    el.setAttribute(
      "transform",
      `translate(${px} ${py}) rotate(${num(sign * state.angles[bone])})`,
    );
  }
  for (const el of Array.from(root.querySelectorAll("[data-rig-body]"))) {
    el.setAttribute(
      "transform",
      `translate(${num(state.x)} ${num(-state.y)}) scale(1 ${num(state.squash)})`,
    );
  }
  for (const el of Array.from(root.querySelectorAll("[data-hand]"))) {
    const side = el.getAttribute("data-hand");
    const shape: HandShape = side === "L" ? state.handL : state.handR;
    el.setAttribute("data-shape", shape);
    for (const child of Array.from(el.querySelectorAll?.("[data-shape-of]") ?? [])) {
      child.setAttribute(
        "display",
        child.getAttribute("data-shape-of")?.split(" ").includes(shape) ? "inline" : "none",
      );
    }
  }
  const { face } = state;
  const open = Math.max(0.04, face.eyeOpen * (1 - face.blink));
  for (const el of Array.from(root.querySelectorAll("[data-face]"))) {
    const part = el.getAttribute("data-face");
    switch (part) {
      case "eyeL":
      case "eyeR": {
        const ry = Number(el.getAttribute("data-ry") ?? 6);
        el.setAttribute("ry", num(ry * open));
        break;
      }
      case "pupilL":
      case "pupilR": {
        const cx = Number(el.getAttribute("data-cx") ?? 0);
        const cy = Number(el.getAttribute("data-cy") ?? 0);
        el.setAttribute("cx", num(cx + face.lookX * 2.2));
        el.setAttribute("cy", num(cy + face.lookY * 2));
        el.setAttribute("display", open < 0.25 ? "none" : "inline");
        break;
      }
      case "browL":
      case "browR": {
        const left = part === "browL";
        const [bx, by] = (el.getAttribute("data-pivot") ?? "0,0").split(",").map(Number);
        const tilt = left ? face.browTilt : -face.browTilt;
        el.setAttribute(
          "transform",
          `translate(${bx} ${num((by ?? 0) - face.browY * 3.4)}) rotate(${num(tilt)})`,
        );
        break;
      }
      case "mouth": {
        const shape = mouthShape(state.viseme, face.smile);
        el.setAttribute("d", shape.d);
        el.setAttribute("data-kind", shape.kind);
        el.setAttribute(
          "fill",
          shape.kind === "open" ? (el.getAttribute("data-dark") ?? "#2a1418") : "none",
        );
        break;
      }
      case "teeth": {
        const shape = mouthShape(state.viseme, face.smile);
        el.setAttribute("d", shape.teeth ?? "");
        el.setAttribute("display", shape.teeth ? "inline" : "none");
        break;
      }
    }
  }
}

/** What the applier reads from a character's root: a Performance with its length. */
export type RigSpec = Performance & { duration: number };

/** Applies the performance stored on an element at a time. */
export function drawRig(root: RigRoot, time: number): void {
  const raw = root.getAttribute("data-rig");
  if (!raw) return;
  const spec = JSON.parse(raw) as RigSpec;
  applyRig(root, solveRig(spec, Math.max(0, time), spec.duration));
}

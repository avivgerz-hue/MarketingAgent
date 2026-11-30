import type { EaseFn, EaseName } from "./easing.js";
import { Timeline } from "./timeline.js";

export interface CameraState {
  /** Pan as a share of the canvas width. Positive moves the camera right, so content moves left. */
  x: number;
  y: number;
  zoom: number;
  /** Degrees, clockwise. */
  rotate: number;
  /** Point to zoom and rotate around, as shares of the canvas. */
  fx: number;
  fy: number;
}

export interface CameraMove {
  at: number;
  duration: number;
  to: {
    x?: number | undefined;
    y?: number | undefined;
    zoom?: number | undefined;
    rotate?: number | undefined;
  };
  ease?: EaseName | EaseFn | undefined;
  focus?: { x: number; y: number } | undefined;
}

interface StyleTarget {
  style: { setProperty(name: string, value: string): void };
}

const round = (n: number) => Number(n.toFixed(4));

/**
 * The CSS transform for a camera state on a canvas of the given size. The matrix is
 * translate(F) rotate scale translate(-F - pan), so zoom and rotation pivot on the focus point.
 */
export function cameraTransform(state: CameraState, width: number, height: number): string {
  const identity = state.zoom === 1 && state.rotate === 0 && state.x === 0 && state.y === 0;
  if (identity) return "none";
  const fx = state.fx * width;
  const fy = state.fy * height;
  const px = state.x * width;
  const py = state.y * height;
  return (
    `translate(${round(fx)}px, ${round(fy)}px) rotate(${round(state.rotate)}deg) ` +
    `scale(${round(state.zoom)}) translate(${round(-fx - px)}px, ${round(-fy - py)}px)`
  );
}

/**
 * A 2D camera over a group of layers. It is an animated state plus a function that turns the
 * state into one transform on the group's element, so it is a pure function of time.
 */
export class Camera {
  readonly state: CameraState;

  constructor(
    private readonly timeline: Timeline,
    world: StyleTarget,
    size: { width: number; height: number },
    start: {
      x?: number | undefined;
      y?: number | undefined;
      zoom?: number | undefined;
      rotate?: number | undefined;
    } = {},
    extras?: {
      /** Handheld shake added on top of the camera's own state, scaled by the layer's depth factor. */
      noise: (time: number) => { x: number; y: number; rotate: number };
      factor: number;
    },
  ) {
    this.state = {
      x: start.x ?? 0,
      y: start.y ?? 0,
      zoom: start.zoom ?? 1,
      rotate: start.rotate ?? 0,
      fx: 0.5,
      fy: 0.5,
    };
    world.style.setProperty("transform-origin", "0 0");
    timeline.addApplier((time) => {
      const shake = extras?.noise(time);
      const factor = extras?.factor ?? 1;
      const state = shake
        ? {
            ...this.state,
            x: this.state.x + shake.x * factor,
            y: this.state.y + shake.y * factor,
            rotate: this.state.rotate + shake.rotate,
          }
        : this.state;
      world.style.setProperty("transform", cameraTransform(state, size.width, size.height));
    });
  }

  /** Moves the camera. Unspecified values hold where the previous move left them. */
  move({ at, duration, to, ease, focus }: CameraMove): this {
    const target: Record<string, number> = {};
    for (const [key, value] of Object.entries(to)) if (value !== undefined) target[key] = value;
    if (focus) {
      target.fx = focus.x;
      target.fy = focus.y;
    }
    this.timeline.to(this.state, target, { at, duration, ease });
    return this;
  }
}

/**
 * Where a camera is at a time, for tools that need to know where a thing lands on screen (a magic
 * move starts and ends under the camera of two different scenes). Runs the same moves the renderer
 * runs, on a stand in for the world.
 */
export function cameraStateAt(
  camera: {
    size: { width: number; height: number };
    start?:
      | {
          x?: number | undefined;
          y?: number | undefined;
          zoom?: number | undefined;
          rotate?: number | undefined;
        }
      | undefined;
    moves: CameraMove[];
  },
  time: number,
): CameraState {
  const element = { style: { setProperty() {}, getPropertyValue: () => "" } };
  const horizon = Math.max(1, time + 1, ...camera.moves.map((m) => m.at + m.duration + 1));
  const timeline = new Timeline({ duration: horizon, resolve: () => [] });
  const cam = new Camera(timeline, element, camera.size, camera.start);
  for (const move of camera.moves) cam.move(move);
  timeline.time(Math.max(0, Math.min(horizon, time)));
  return { ...cam.state };
}

/** Where a point of the canvas lands on screen under a camera state (rotation is ignored). */
export function cameraMapPoint(
  state: CameraState,
  size: { width: number; height: number },
  point: { x: number; y: number },
): { x: number; y: number } {
  const fx = state.fx * size.width;
  const fy = state.fy * size.height;
  return {
    x: fx + state.zoom * (point.x - fx - state.x * size.width),
    y: fy + state.zoom * (point.y - fy - state.y * size.height),
  };
}

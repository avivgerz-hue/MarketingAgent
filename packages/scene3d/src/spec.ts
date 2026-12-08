/**
 * The description of a 3D scene. It is plain JSON: the compiler writes it into the page, the
 * browser bundle (`ma-three.js`) draws it. Everything in it is a pure function of the film clock:
 * the same spec and the same time give the same picture. Units are world units, one unit is about
 * the height of one line of a large title; y is up and the camera looks down negative z.
 */

export type Vec3 = [number, number, number];

export const QUALITIES = ["low", "medium", "high"] as const;
export type Quality3D = (typeof QUALITIES)[number];

/** The CPU levels. Width is the drawing width of the canvas, the rest is what the level pays for. */
export interface QualityLevel {
  width: number;
  antialias: boolean;
  /** Shadow map size, 0 for none (a soft blob under each object instead). */
  shadowMap: number;
  /** Size of the generated environment cube, 0 for none. */
  envSize: number;
  curveSegments: number;
  bevelSegments: number;
  particles: number;
}

export const QUALITY_LEVELS: Record<Quality3D, QualityLevel> = {
  low: {
    width: 480,
    antialias: false,
    shadowMap: 0,
    envSize: 0,
    curveSegments: 4,
    bevelSegments: 1,
    particles: 0.4,
  },
  medium: {
    width: 960,
    antialias: true,
    shadowMap: 1024,
    envSize: 64,
    curveSegments: 8,
    bevelSegments: 3,
    particles: 1,
  },
  high: {
    width: 1920,
    antialias: true,
    shadowMap: 2048,
    envSize: 128,
    curveSegments: 12,
    bevelSegments: 5,
    particles: 1,
  },
};

export const MATERIALS = [
  "chrome",
  "gold",
  "copper",
  "brushed",
  "plastic",
  "matte",
  "glass",
  "emissive",
  "screen",
] as const;
export type MaterialKind = (typeof MATERIALS)[number];

export const ENVIRONMENTS = ["studio", "noir", "neon", "sunset", "daylight"] as const;
export type EnvironmentKind = (typeof ENVIRONMENTS)[number];

export const OBJECT_KINDS = [
  "text",
  "logo",
  "box",
  "slab",
  "sphere",
  "cylinder",
  "cone",
  "torus",
  "capsule",
  "phone",
  "dust",
] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const ENTRANCES = ["rise", "drop", "scale", "fade", "spin", "slide"] as const;
export type Entrance = (typeof ENTRANCES)[number];

export interface Material3D {
  kind: MaterialKind;
  /** CSS hex. */
  color: string;
  /** For emissive and screen: how bright it glows. */
  glow?: number;
}

export interface Entrance3D {
  kind: Entrance;
  at: number;
  duration: number;
  /** Distance travelled for rise, drop and slide, in world units. */
  distance?: number;
  /** Degrees turned for spin. */
  degrees?: number;
}

export interface Object3D {
  id: string;
  kind: ObjectKind;
  position: Vec3;
  /** Degrees. */
  rotation: Vec3;
  scale: number;
  material: Material3D;
  /** text: the words, lines split by a line feed. */
  text?: string;
  /** text and logo: an SVG path, y up, in world units already (text) or 0 to 100, y down (logo). */
  path?: string;
  /** text and logo: width and height of the path's box in its own units. */
  box?: { w: number; h: number };
  /** text: one path for each line (y up, baseline at 0), its width, and where its baseline sits. */
  lines?: { d: string; w: number; y: number }[];
  /** Extrusion depth for text, logo and slab, in world units. */
  depth?: number;
  bevel?: number;
  /** Corner radius for slab and phone. */
  radius?: number;
  /** box, slab, phone: width, height, depth. */
  size?: Vec3;
  /** sphere, cylinder, cone, torus, capsule: radius and length or tube. */
  radii?: [number, number];
  /** Degrees per second about y. */
  spin?: number;
  /** Seconds the object bobs up and down by `float` units. */
  float?: { amount: number; period: number };
  in?: Entrance3D;
  out?: { at: number; duration: number };
  /** dust: how many motes and the box they live in. */
  count?: number;
  spread?: Vec3;
  /** Reflect the object in the floor. Default true. */
  reflect?: boolean;
  /** Seconds of a bright pass of light sweeping across the surface, starting at the given times. */
  sweep?: number[];
}

export interface Light3D {
  kind: "key" | "rim" | "fill" | "spot" | "point";
  color: string;
  intensity: number;
  position: Vec3;
  /** Spot lights aim here. */
  target?: Vec3;
  /** Whether this light makes a shadow. */
  shadow?: boolean;
}

export const CAMERA_MOVES = ["dolly", "orbit", "crane", "truck", "pan", "zoom", "roll"] as const;
export type CameraMoveKind = (typeof CAMERA_MOVES)[number];

export interface CameraMove {
  kind: CameraMoveKind;
  at: number;
  duration: number;
  ease: "linear" | "smooth" | "in" | "out" | "inout";
  /** dolly: world units toward the target (negative backs away). truck: sideways units. crane: units up. */
  distance?: number;
  /** orbit and pan: degrees. roll: degrees. */
  degrees?: number;
  /** zoom: the field of view to reach. */
  fov?: number;
  /** crane: move the target up by this much as well, to tilt. */
  tilt?: number;
}

export interface Camera3D {
  fov: number;
  position: Vec3;
  target: Vec3;
  moves: CameraMove[];
  /** Seeded handheld shake, in world units. 0 is a locked camera. */
  shake: number;
}

export interface Floor3D {
  kind: "none" | "mirror" | "matte";
  color: string;
  /** 0 to 1: how much of the reflection shows. */
  reflection: number;
  y: number;
}

export interface Scene3DSpec {
  quality: Quality3D;
  seed: number;
  /** A CSS color, or "transparent". */
  background: string;
  environment: EnvironmentKind;
  /** The light of the scene, as lights the author may add to. */
  lights: Light3D[];
  camera: Camera3D;
  floor: Floor3D;
  fog?: { color: string; near: number; far: number };
  objects: Object3D[];
  /** Exposure of the tone mapper. Default 1. */
  exposure: number;
}

import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { cameraAt, fitFov } from "./camera.js";
import { seeded } from "./rand.js";
import {
  type EnvironmentKind,
  type Material3D,
  type Object3D,
  QUALITY_LEVELS,
  type QualityLevel,
  type Scene3DSpec,
} from "./spec.js";

/**
 * Draws a Scene3DSpec at a time onto a 2D canvas. One WebGL renderer per anti aliasing mode is
 * shared by every canvas on the page (browsers allow only a few contexts), scenes are built once
 * and then only moved, and every value is a function of the time and the seed: there is no clock,
 * no animation loop and no unseeded random number in this file.
 */

interface Thing {
  def: Object3D;
  root: THREE.Group;
  materials: THREE.Material[];
  baseOpacity: Map<THREE.Material, number>;
  fadeable: boolean;
  dust?: { points: THREE.Points; base: Float32Array; velocity: Float32Array; spread: number[] };
  blob?: THREE.Mesh;
}

interface State {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  things: Thing[];
  world: THREE.Group;
  mirror: THREE.Group | undefined;
  sweep: THREE.PointLight | undefined;
  level: QualityLevel;
  spec: Scene3DSpec;
  width: number;
  height: number;
}

const renderers = new Map<boolean, THREE.WebGLRenderer>();
const states = new Map<string, State>();
const environments = new Map<string, THREE.Texture>();

function rendererFor(antialias: boolean): THREE.WebGLRenderer {
  let renderer = renderers.get(antialias);
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({
      antialias,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "default",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(1);
    renderers.set(antialias, renderer);
  }
  return renderer;
}

function hashOf(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}:${text.length}`;
}

// ---- textures made on the CPU -----------------------------------------------------------------

function canvasTexture(size: number, paint: (c: CanvasRenderingContext2D) => void): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function radialTexture(): THREE.Texture {
  return canvasTexture(64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}

function screenTexture(color: string): THREE.Texture {
  return canvasTexture(256, (c) => {
    const base = new THREE.Color(color);
    const dark = base.clone().multiplyScalar(0.25);
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, `#${base.getHexString()}`);
    g.addColorStop(1, `#${dark.getHexString()}`);
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "rgba(255,255,255,0.10)";
    c.fillRect(24, 40, 150, 14);
    c.fillStyle = "rgba(255,255,255,0.06)";
    for (let i = 0; i < 4; i += 1) c.fillRect(24, 80 + i * 36, 208, 22);
  });
}

// ---- the environment: softboxes on a dark dome, filtered into a reflection map ----------------

interface Box {
  color: string;
  strength: number;
  position: [number, number, number];
  size: [number, number];
}

interface EnvironmentSetup {
  /** The dome, top to bottom: sky, the bright band just above the horizon, the ground below it. */
  sky: [string, string, string];
  /** How much brighter than a picture the dome is, so metal has something to reflect. */
  gain: number;
  boxes: Box[];
}

const ENVIRONMENT_SETUPS: Record<EnvironmentKind, EnvironmentSetup> = {
  studio: {
    sky: ["#7d8798", "#f4efe6", "#0c0d10"],
    gain: 1.6,
    boxes: [
      { color: "#ffffff", strength: 7, position: [0, 9, 0], size: [10, 10] },
      { color: "#ffe9cf", strength: 4, position: [-9, 2, 4], size: [3, 10] },
      { color: "#cfe0ff", strength: 3, position: [9, 2, -3], size: [2.5, 10] },
    ],
  },
  noir: {
    sky: ["#39465e", "#b9c8e8", "#05070b"],
    gain: 1.5,
    boxes: [
      { color: "#cfe0ff", strength: 9, position: [-8, 3, -2], size: [1.5, 12] },
      { color: "#ffffff", strength: 2.5, position: [6, 7, 5], size: [4, 2] },
    ],
  },
  neon: {
    sky: ["#3a1d6e", "#ff7ad0", "#07040f"],
    gain: 1.4,
    boxes: [
      { color: "#ff3fa4", strength: 6, position: [-9, 1, 2], size: [3, 10] },
      { color: "#2fe6ff", strength: 6, position: [9, 1, 0], size: [3, 10] },
      { color: "#ffffff", strength: 2, position: [0, 9, 0], size: [8, 8] },
    ],
  },
  sunset: {
    sky: ["#3a2a66", "#ffb36a", "#0d0710"],
    gain: 1.7,
    boxes: [
      { color: "#ff9a4d", strength: 8, position: [-4, 0, -9], size: [14, 4] },
      { color: "#ffd2a1", strength: 3, position: [8, 3, 3], size: [3, 8] },
    ],
  },
  daylight: {
    sky: ["#5d93e0", "#eaf3ff", "#566070"],
    gain: 1.3,
    boxes: [
      { color: "#ffffff", strength: 6, position: [0, 10, 0], size: [14, 14] },
      { color: "#fff6e5", strength: 3, position: [-8, 4, 4], size: [4, 8] },
    ],
  },
};

function environment(
  renderer: THREE.WebGLRenderer,
  kind: EnvironmentKind,
  size: number,
): THREE.Texture | undefined {
  // The generator's cube is fixed at 256 in this version, so the level only switches it on or off.
  if (size === 0) return undefined;
  const key = `${kind}:${size}`;
  const cached = environments.get(key);
  if (cached) return cached;
  const setup = ENVIRONMENT_SETUPS[kind];
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 24),
    new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      color: new THREE.Color().setScalar(setup.gain),
      toneMapped: false,
      map: canvasTexture(128, (c) => {
        const g = c.createLinearGradient(0, 0, 0, 128);
        g.addColorStop(0, setup.sky[0]);
        g.addColorStop(0.47, setup.sky[1]);
        g.addColorStop(0.5, setup.sky[2]);
        g.addColorStop(1, setup.sky[2]);
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      }),
    }),
  );
  scene.add(dome);
  for (const box of setup.boxes) {
    const color = new THREE.Color(box.color).multiplyScalar(box.strength);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(box.size[0], box.size[1]),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }),
    );
    mesh.position.set(...box.position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 100);
  pmrem.dispose();
  environments.set(key, target.texture);
  return target.texture;
}

// ---- materials -------------------------------------------------------------------------------

function makeMaterial(def: Material3D, envOn: boolean): THREE.Material {
  const color = new THREE.Color(def.color);
  const envMapIntensity = envOn ? 1 : 0;
  switch (def.kind) {
    case "chrome":
      return new THREE.MeshStandardMaterial({
        color,
        metalness: 1,
        roughness: 0.12,
        envMapIntensity: envOn ? 1.3 : 0,
      });
    case "gold":
    case "copper":
      return new THREE.MeshStandardMaterial({
        color,
        metalness: 1,
        roughness: def.kind === "gold" ? 0.2 : 0.28,
        envMapIntensity: envOn ? 1.2 : 0,
      });
    case "brushed":
      return new THREE.MeshStandardMaterial({
        color,
        metalness: 0.9,
        roughness: 0.38,
        envMapIntensity,
      });
    case "plastic":
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.38,
        clearcoat: envOn ? 1 : 0,
        clearcoatRoughness: 0.18,
        envMapIntensity,
      });
    case "glass":
      return new THREE.MeshStandardMaterial({
        color,
        metalness: 0.1,
        roughness: 0.05,
        transparent: true,
        opacity: 0.38,
        envMapIntensity: envOn ? 1.6 : 0,
      });
    case "emissive":
      return new THREE.MeshStandardMaterial({
        color: color.clone().multiplyScalar(0.15),
        emissive: color,
        emissiveIntensity: def.glow ?? 1.6,
        roughness: 0.6,
        envMapIntensity: 0,
      });
    case "screen":
      return new THREE.MeshBasicMaterial({ map: screenTexture(def.color), toneMapped: false });
    default:
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.82,
        metalness: 0,
        envMapIntensity,
      });
  }
}

// ---- geometry --------------------------------------------------------------------------------

const loader = new SVGLoader();

function shapesOf(d: string): THREE.Shape[] {
  const doc = loader.parse(
    `<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#000"/></svg>`,
  );
  return doc.paths.flatMap((path) => SVGLoader.createShapes(path));
}

function extrude(
  shapes: THREE.Shape[],
  depth: number,
  bevel: number,
  level: QualityLevel,
): THREE.ExtrudeGeometry {
  return new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelOffset: 0,
    bevelSegments: level.bevelSegments,
    curveSegments: level.curveSegments,
  });
}

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const k = Math.min(r, w / 2, h / 2);
  s.moveTo(x + k, y);
  s.lineTo(x + w - k, y);
  s.quadraticCurveTo(x + w, y, x + w, y + k);
  s.lineTo(x + w, y + h - k);
  s.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  s.lineTo(x + k, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - k);
  s.lineTo(x, y + k);
  s.quadraticCurveTo(x, y, x + k, y);
  return s;
}

function centered(geometry: THREE.BufferGeometry, z = true): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;
  geometry.translate(
    -(box.min.x + box.max.x) / 2,
    -(box.min.y + box.max.y) / 2,
    z ? -(box.min.z + box.max.z) / 2 : 0,
  );
  return geometry;
}

function build(def: Object3D, level: QualityLevel, seed: number, material: THREE.Material): Thing {
  const root = new THREE.Group();
  root.name = def.id;
  const things: Thing = {
    def,
    root,
    materials: [material],
    baseOpacity: new Map(),
    fadeable: Boolean(def.in || def.out),
  };
  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material = material) => {
    const m = new THREE.Mesh(geometry, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const depth = def.depth ?? 0.3;
  const bevel = def.bevel ?? Math.min(0.03, depth / 4);
  switch (def.kind) {
    case "text": {
      for (const line of def.lines ?? []) {
        const geometry = extrude(shapesOf(line.d), depth, bevel, level);
        geometry.translate(-line.w / 2, 0, -depth / 2);
        const m = mesh(geometry);
        m.position.y = line.y;
        root.add(m);
      }
      break;
    }
    case "logo": {
      const box = def.box ?? { w: 100, h: 100 };
      const k = (def.size?.[0] ?? 1.6) / Math.max(box.w, box.h);
      const geometry = extrude(shapesOf(def.path ?? ""), depth / k, bevel / k, level);
      centered(geometry);
      const m = mesh(geometry);
      m.scale.set(k, -k, k);
      root.add(m);
      break;
    }
    case "box": {
      const s = def.size ?? [1, 1, 1];
      root.add(mesh(new THREE.BoxGeometry(...s)));
      break;
    }
    case "slab": {
      const s = def.size ?? [2, 1.2, 0.12];
      const geometry = extrude([roundedRect(s[0], s[1], def.radius ?? 0.1)], s[2], bevel, level);
      root.add(mesh(centered(geometry)));
      break;
    }
    case "phone": {
      const s = def.size ?? [0.9, 1.9, 0.1];
      const body = centered(
        extrude([roundedRect(s[0], s[1], def.radius ?? 0.14)], s[2], 0.02, level),
      );
      const shell = new THREE.MeshStandardMaterial({
        color: 0x16181d,
        metalness: 0.85,
        roughness: 0.3,
        envMapIntensity: level.envSize ? 1.2 : 0,
      });
      things.materials.push(shell);
      root.add(mesh(body, shell));
      const display = new THREE.Mesh(
        new THREE.ShapeGeometry(roundedRect(s[0] - 0.1, s[1] - 0.1, (def.radius ?? 0.14) - 0.03)),
        material,
      );
      display.position.z = s[2] / 2 + 0.025;
      root.add(display);
      break;
    }
    case "sphere": {
      const r = def.radii?.[0] ?? 0.6;
      root.add(mesh(new THREE.SphereGeometry(r, level.curveSegments * 4, level.curveSegments * 3)));
      break;
    }
    case "cylinder": {
      const [r, h] = def.radii ?? [0.5, 1];
      root.add(mesh(new THREE.CylinderGeometry(r, r, h, level.curveSegments * 4)));
      break;
    }
    case "cone": {
      const [r, h] = def.radii ?? [0.5, 1];
      root.add(mesh(new THREE.ConeGeometry(r, h, level.curveSegments * 4)));
      break;
    }
    case "torus": {
      const [r, tube] = def.radii ?? [0.6, 0.18];
      root.add(
        mesh(new THREE.TorusGeometry(r, tube, level.curveSegments * 2, level.curveSegments * 6)),
      );
      break;
    }
    case "capsule": {
      const [r, h] = def.radii ?? [0.3, 0.8];
      root.add(mesh(new THREE.CapsuleGeometry(r, h, level.curveSegments, level.curveSegments * 3)));
      break;
    }
    case "dust": {
      const count = Math.max(8, Math.round((def.count ?? 120) * level.particles));
      const spread = def.spread ?? [8, 4, 6];
      const random = seeded(seed * 31 + def.id.length * 977);
      const base = new Float32Array(count * 3);
      const velocity = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        base[i * 3] = (random() - 0.5) * spread[0];
        base[i * 3 + 1] = (random() - 0.5) * spread[1];
        base[i * 3 + 2] = (random() - 0.5) * spread[2];
        velocity[i * 3] = (random() - 0.5) * 0.05;
        velocity[i * 3 + 1] = 0.02 + random() * 0.07;
        velocity[i * 3 + 2] = (random() - 0.5) * 0.05;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(base), 3));
      const points = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({
          color: new THREE.Color(def.material.color),
          size: 0.06,
          map: radialTexture(),
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      );
      points.frustumCulled = false;
      root.add(points);
      things.materials = [points.material as THREE.Material];
      things.dust = { points, base, velocity, spread };
      break;
    }
  }
  return things;
}

// ---- the scene -------------------------------------------------------------------------------

function buildState(spec: Scene3DSpec, width: number, height: number): State {
  const level = QUALITY_LEVELS[spec.quality];
  const renderer = rendererFor(level.antialias);
  const scene = new THREE.Scene();
  if (spec.background !== "transparent") scene.background = new THREE.Color(spec.background);
  // A floor fades into the ground color at the horizon, so there is no hard line where it ends.
  const fog =
    spec.fog ??
    (spec.floor.kind === "none" ? undefined : { color: spec.floor.color, near: 9, far: 28 });
  if (fog) scene.fog = new THREE.Fog(fog.color, fog.near, fog.far);
  const env = environment(renderer, spec.environment, level.envSize);
  if (env) scene.environment = env;
  const envOn = Boolean(env);

  // Without a reflection map a light from above and a ground bounce keep dark metal readable.
  scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x1a1410, envOn ? 0.18 : 0.7));

  let shadowLight = false;
  for (const l of spec.lights) {
    const color = new THREE.Color(l.color);
    let light: THREE.Light;
    if (l.kind === "spot") {
      const spot = new THREE.SpotLight(color, l.intensity, 0, 0.5, 0.6, 0);
      if (l.target) spot.target.position.set(...l.target);
      scene.add(spot.target);
      light = spot;
    } else if (l.kind === "point") {
      light = new THREE.PointLight(color, l.intensity, 0, 0);
    } else {
      light = new THREE.DirectionalLight(color, l.intensity);
    }
    light.position.set(...l.position);
    if (l.shadow && level.shadowMap > 0 && !shadowLight && light.shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(level.shadowMap, level.shadowMap);
      light.shadow.radius = 5;
      light.shadow.bias = -0.0004;
      light.shadow.normalBias = 0.02;
      if (light instanceof THREE.DirectionalLight) {
        const c = light.shadow.camera;
        c.left = -6;
        c.right = 6;
        c.top = 6;
        c.bottom = -6;
        c.near = 0.5;
        c.far = 30;
      }
      shadowLight = true;
    }
    scene.add(light);
  }
  renderer.shadowMap.enabled = shadowLight;

  const world = new THREE.Group();
  const things: Thing[] = [];
  for (const def of spec.objects) {
    const thing = build(def, level, spec.seed, makeMaterial(def.material, envOn));
    for (const material of thing.materials) {
      thing.baseOpacity.set(material, material.opacity);
      if (thing.fadeable) material.transparent = true;
    }
    world.add(thing.root);
    things.push(thing);
  }
  scene.add(world);

  // The floor: a dark glossy plane that shows a faded flipped copy of the objects, or a plain one.
  let mirror: THREE.Group | undefined;
  if (spec.floor.kind !== "none") {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({
        color: spec.floor.color,
        roughness: 0.55,
        metalness: 0,
        envMapIntensity: envOn ? 0.04 : 0,
        transparent: spec.floor.kind === "mirror",
        opacity: spec.floor.kind === "mirror" ? 1 - 0.85 * spec.floor.reflection : 1,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = spec.floor.y;
    floor.receiveShadow = true;
    floor.renderOrder = 2;
    scene.add(floor);
    if (spec.floor.kind === "mirror") {
      mirror = new THREE.Group();
      mirror.add(world.clone(true));
      mirror.scale.y = -1;
      mirror.position.y = spec.floor.y * 2;
      mirror.traverse((o) => {
        o.castShadow = false;
        o.receiveShadow = false;
      });
      scene.add(mirror);
    }
    if (!shadowLight) {
      const texture = radialTexture();
      for (const thing of things) {
        if (thing.def.kind === "dust" || thing.def.reflect === false) continue;
        const blob = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({
            map: texture,
            color: 0x000000,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
          }),
        );
        blob.rotation.x = -Math.PI / 2;
        blob.position.y = spec.floor.y + 0.002;
        blob.renderOrder = 3;
        scene.add(blob);
        thing.blob = blob;
      }
    }
  }
  const sweep = new THREE.PointLight(0xffffff, 0, 0, 2);
  sweep.visible = false;
  scene.add(sweep);

  const camera = new THREE.PerspectiveCamera(spec.camera.fov, width / height, 0.1, 200);
  return { scene, camera, things, world, mirror, sweep, level, spec, width, height };
}

function sync(source: THREE.Object3D, copy: THREE.Object3D): void {
  copy.position.copy(source.position);
  copy.quaternion.copy(source.quaternion);
  copy.scale.copy(source.scale);
  copy.visible = source.visible;
  source.children.forEach((child, i) => {
    const other = copy.children[i];
    if (other) sync(child, other);
  });
}

const ease = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return 1 - (1 - x) ** 3;
};
const bounce = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
  return n * (x - 2.625 / d) ** 2 + 0.984375;
};
const back = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};

function place(state: State, t: number): void {
  const { spec } = state;
  for (const thing of state.things) {
    const d = thing.def;
    const root = thing.root;
    let alpha = 1;
    let sx = d.scale;
    let dy = 0;
    let dx = 0;
    let spinExtra = 0;
    if (d.in) {
      const u = (t - d.in.at) / d.in.duration;
      const distance = d.in.distance ?? 1.2;
      const p = ease(u);
      alpha = Math.min(1, Math.max(0, u * 1.6));
      switch (d.in.kind) {
        case "rise":
          dy = -distance * (1 - p);
          break;
        case "drop":
          dy = distance * (1 - bounce(u));
          alpha = u > 0 ? 1 : 0;
          break;
        case "scale":
          sx = d.scale * Math.max(0.0001, back(u));
          break;
        case "slide":
          dx = -distance * (1 - p);
          break;
        case "spin":
          spinExtra = (d.in.degrees ?? 180) * (1 - p);
          break;
        default:
          break;
      }
      if (u <= 0) alpha = 0;
    }
    if (d.out) alpha *= 1 - Math.min(1, Math.max(0, (t - d.out.at) / d.out.duration));
    if (d.float) dy += d.float.amount * Math.sin((t / d.float.period) * Math.PI * 2);
    root.position.set(d.position[0] + dx, d.position[1] + dy, d.position[2]);
    const spin = (d.spin ?? 0) * t + spinExtra;
    root.rotation.set(
      (d.rotation[0] * Math.PI) / 180,
      ((d.rotation[1] + spin) * Math.PI) / 180,
      (d.rotation[2] * Math.PI) / 180,
    );
    root.scale.setScalar(sx);
    root.visible = alpha > 0.002;
    if (thing.fadeable) {
      for (const m of thing.materials) m.opacity = (thing.baseOpacity.get(m) ?? 1) * alpha;
    }
    if (thing.dust) {
      const { points, base, velocity, spread } = thing.dust;
      const attribute = points.geometry.getAttribute("position") as THREE.BufferAttribute;
      const wrap = (v: number, size: number) =>
        ((((v + size / 2) % size) + size) % size) - size / 2;
      for (let i = 0; i < base.length; i += 3) {
        attribute.setXYZ(
          i / 3,
          wrap((base[i] as number) + (velocity[i] as number) * t, spread[0] as number),
          wrap((base[i + 1] as number) + (velocity[i + 1] as number) * t, spread[1] as number),
          wrap((base[i + 2] as number) + (velocity[i + 2] as number) * t, spread[2] as number),
        );
      }
      attribute.needsUpdate = true;
    }
    if (thing.blob) {
      const size = (d.size?.[0] ?? d.radii?.[0] ?? 1.4) * d.scale * 2.4;
      thing.blob.position.x = root.position.x;
      thing.blob.position.z = root.position.z;
      thing.blob.scale.set(size, size, 1);
      (thing.blob.material as THREE.MeshBasicMaterial).opacity =
        0.5 * alpha * Math.max(0.2, 1 - Math.max(0, dy) * 0.3);
    }
  }
  if (state.mirror?.children[0]) sync(state.world, state.mirror.children[0]);

  // A sweep: a point light crosses in front of the object, once for every time in its list.
  let sweeping = false;
  if (state.sweep) {
    for (const thing of state.things) {
      for (const at of thing.def.sweep ?? []) {
        const u = (t - at) / 1.1;
        if (u < 0 || u > 1) continue;
        const width = (thing.def.box?.w ?? 6) * 0.5;
        const reach = Math.max(2.5, (thing.def.lines?.[0]?.w ?? width) * 0.6) * thing.def.scale;
        state.sweep.position.set(
          thing.root.position.x + (u * 2 - 1) * reach * 1.4,
          thing.root.position.y + 0.3,
          thing.root.position.z + 1.1,
        );
        state.sweep.intensity = 14 * Math.sin(u * Math.PI) ** 2;
        sweeping = true;
      }
    }
    state.sweep.visible = sweeping;
  }

  const pose = cameraAt(spec.camera, t, spec.seed);
  const camera = state.camera;
  camera.aspect = state.width / state.height;
  camera.fov = fitFov(pose.fov, camera.aspect);
  camera.position.set(...pose.position);
  const roll = (pose.roll * Math.PI) / 180;
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(...pose.target);
  camera.updateProjectionMatrix();
}

/** Draws the scene at film time `t` (seconds) onto a 2D canvas. */
export function draw(context: CanvasRenderingContext2D, spec: Scene3DSpec, t: number): void {
  const level = QUALITY_LEVELS[spec.quality];
  const width = context.canvas.width;
  const height = context.canvas.height;
  const key = `${hashOf(JSON.stringify(spec))}:${width}x${height}`;
  let state = states.get(key);
  if (!state) {
    state = buildState(spec, width, height);
    states.set(key, state);
  }
  const renderer = rendererFor(level.antialias);
  renderer.setSize(width, height, false);
  renderer.toneMappingExposure = spec.exposure;
  renderer.setClearColor(0x000000, spec.background === "transparent" ? 0 : 1);
  renderer.shadowMap.enabled = state.scene.children.some(
    (c) => c instanceof THREE.Light && c.castShadow,
  );
  place(state, Math.max(0, t));
  renderer.render(state.scene, state.camera);
  context.clearRect(0, 0, width, height);
  context.drawImage(renderer.domElement, 0, 0, width, height);
}

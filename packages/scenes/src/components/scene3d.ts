import {
  type Camera3D,
  type CameraMove,
  type Floor3D,
  lightRig,
  type Material3D,
  type Object3D,
  QUALITY_LEVELS,
  readThreeBundle,
  type Scene3DSpec,
  type Vec3,
} from "@marketingagent/scene3d";
import type { Layer } from "@marketingagent/schema";
import { MeasuredFont } from "../measure.js";
import { roleType } from "../type-engine.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";

type Scene3DLayer = Extract<Layer, { component: "scene3d" }>;
type Props = Scene3DLayer["props"];
type ObjectProps = Props["objects"][number];

/** The path the bundle is written to in a render project. */
export const THREE_ASSET = "assets/ma-three.js";

const LINE_HEIGHT = 1.12;

function hexOf(value: string): string {
  if (value.startsWith("#"))
    return value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join("")}` : value;
  const parts = /rgba?\(([^)]+)\)/
    .exec(value)?.[1]
    ?.split(",")
    .map((v) => Number(v.trim()));
  if (!parts) return "#ffffff";
  return `#${parts
    .slice(0, 3)
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

function textObject(
  o: ObjectProps,
  ctx: BuildContext,
  material: Material3D,
): { object: Partial<Object3D>; problems: string[] } {
  const role = o.font ?? "display";
  const rt = roleType(ctx.style, role, ctx.canvas, {});
  const font = MeasuredFont.of(rt.font);
  const upper = ctx.style.type[role].case === "upper";
  const raw = (o.text ?? "").split("\n");
  const tracking = o.tracking ?? Math.max(-0.04, rt.trackingEm);
  const texts = raw.map((line) => (upper ? line.toUpperCase() : line));
  const problems = font.covers(texts.join("")).map((c) => c);
  let size = o.size ?? 1;
  let measured = texts.map((line) => font.pathData(line, size, tracking));
  const widest = Math.max(...measured.map((m) => m.width));
  if (o.maxWidth && widest > o.maxWidth) {
    size = (size * o.maxWidth) / widest;
    measured = texts.map((line) => font.pathData(line, size, tracking));
  }
  const cap = measured[0]?.capHeight ?? size * 0.7;
  const n = texts.length;
  const lines = measured.map((m, i) => ({
    d: m.d,
    w: round(m.width, 4),
    y: round(((n - 1) / 2 - i) * LINE_HEIGHT * size - cap / 2, 4),
  }));
  const width = Math.max(...measured.map((m) => m.width));
  return {
    object: {
      lines,
      box: { w: round(width, 3), h: round(n * LINE_HEIGHT * size, 3) },
      material,
    },
    problems,
  };
}

/** Everything the browser needs, derived from the layer and the pack. Exported for tests and sheets. */
export function sceneSpec(props: Props, ctx: BuildContext): Scene3DSpec {
  const { style } = ctx;
  const environment = props.environment ?? "studio";
  const camera: Camera3D = {
    fov: props.camera?.fov ?? 35,
    position: (props.camera?.from ?? [0, 0.4, 7]) as Vec3,
    target: (props.camera?.to ?? [0, 0, 0]) as Vec3,
    moves: (props.camera?.moves ?? []).map(
      (m): CameraMove => ({
        kind: m.kind,
        at: m.at,
        duration: m.duration,
        ease: m.ease ?? "smooth",
        ...(m.distance !== undefined ? { distance: m.distance } : {}),
        ...(m.degrees !== undefined ? { degrees: m.degrees } : {}),
        ...(m.fov !== undefined ? { fov: m.fov } : {}),
        ...(m.tilt !== undefined ? { tilt: m.tilt } : {}),
      }),
    ),
    shake: props.camera?.shake ?? 0,
  };
  const floor: Floor3D = {
    kind: props.floor?.kind ?? "none",
    color: hexOf(resolveColor(props.floor?.color, style, "ground")),
    reflection: props.floor?.reflection ?? 0.5,
    y: props.floor?.y ?? -1,
  };
  const objects: Object3D[] = props.objects.map((o) => {
    const material: Material3D = {
      kind: o.material ?? "plastic",
      color: hexOf(resolveColor(o.color, style, "ink")),
      ...(o.glow !== undefined ? { glow: o.glow } : {}),
    };
    const base: Object3D = {
      id: o.id,
      kind: o.kind,
      position: (o.position ?? [0, 0, 0]) as Vec3,
      rotation: (o.rotation ?? [0, 0, 0]) as Vec3,
      scale: o.scale ?? 1,
      material,
      ...(o.depth !== undefined ? { depth: o.depth } : {}),
      ...(o.bevel !== undefined ? { bevel: o.bevel } : {}),
      ...(o.radius !== undefined ? { radius: o.radius } : {}),
      ...(o.dimensions ? { size: o.dimensions as Vec3 } : {}),
      ...(o.radii ? { radii: o.radii as [number, number] } : {}),
      ...(o.spin !== undefined ? { spin: o.spin } : {}),
      ...(o.float ? { float: o.float as NonNullable<Object3D["float"]> } : {}),
      ...(o.in ? { in: o.in as NonNullable<Object3D["in"]> } : {}),
      ...(o.out ? { out: o.out as NonNullable<Object3D["out"]> } : {}),
      ...(o.reflect !== undefined ? { reflect: o.reflect } : {}),
      ...(o.sweep ? { sweep: o.sweep } : {}),
      ...(o.count !== undefined ? { count: o.count } : {}),
      ...(o.spread ? { spread: o.spread as Vec3 } : {}),
    };
    if (o.kind === "text")
      return {
        ...base,
        ...textObject(o, ctx, material).object,
        ...(o.text ? { text: o.text } : {}),
      };
    if (o.kind === "logo") {
      return {
        ...base,
        path: (o.d ?? "").replace(/"/g, ""),
        box: { w: 100, h: 100 },
        size: [o.size ?? 1.6, 0, 0] as Vec3,
      };
    }
    return base;
  });
  return {
    quality: props.quality ?? "medium",
    seed: props.seed ?? 1,
    background:
      props.background === undefined || props.background === "transparent"
        ? "transparent"
        : hexOf(resolveColor(props.background, style, "ground")),
    environment,
    lights: lightRig(environment),
    camera,
    floor,
    ...(props.fog
      ? {
          fog: {
            color: hexOf(resolveColor(props.fog.color, style, "ground")),
            near: props.fog.near,
            far: props.fog.far,
          },
        }
      : {}),
    objects,
    exposure: props.exposure ?? 1,
  };
}

let bundle: Uint8Array | undefined;

/** A canvas that the 3D runtime draws on at every seek. Everything in it is a function of time. */
export function buildScene3d(layer: Scene3DLayer, ctx: BuildContext): Built {
  const { canvas, layout } = ctx;
  // A 3D world is full bleed like a background: a floor or a fog that stopped at a layout box would show its edge.
  void layout;
  const rect = { x: 0, y: 0, w: canvas.width, h: canvas.height };
  const props = layer.props;
  const id = elementId(ctx);
  const diagnostics = [];
  const spec = sceneSpec(props, ctx);
  const level = QUALITY_LEVELS[spec.quality];
  const width = Math.max(64, Math.min(level.width, Math.round(rect.w), canvas.width));
  const height = Math.max(36, Math.round((width * rect.h) / rect.w));

  for (const o of props.objects) {
    if (o.kind === "text") {
      if (!o.text) {
        diagnostics.push(
          diagnostic(
            ctx,
            "error",
            "scene3d-text-empty",
            `The 3D text "${o.id}" has no words.`,
            'Set "text".',
          ),
        );
      } else {
        const missing = textObject(o, ctx, spec.objects[0]?.material as Material3D).problems;
        if (missing.length > 0) {
          diagnostics.push(
            diagnostic(
              ctx,
              "error",
              "scene3d-missing-glyph",
              `The pack's font has no glyph for ${missing.join(" ")} in "${o.id}".`,
              "Use other characters.",
            ),
          );
        }
      }
    }
    if (o.kind === "logo" && !o.d) {
      diagnostics.push(
        diagnostic(
          ctx,
          "error",
          "scene3d-logo-empty",
          `The 3D logo "${o.id}" has no path.`,
          'Set "d" to SVG path data in a 0 to 100 box.',
        ),
      );
    }
  }
  const json = escapeHtml(JSON.stringify(spec));
  bundle ??= new TextEncoder().encode(readThreeBundle());
  const html =
    `<div id="${id}" class="s3" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}">` +
    `<canvas class="fx" data-scene3d="${json}" width="${width}" height="${height}" style="width:100%;height:100%"></canvas></div>`;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: {},
    fonts: [],
    files: { [THREE_ASSET]: bundle },
    readWords: props.objects
      .filter((o) => o.kind === "text")
      .reduce((n, o) => n + (o.text ?? "").split(/\s+/).filter(Boolean).length, 0),
    diagnostics,
    meta: { quality: spec.quality, objects: spec.objects.length },
  };
}

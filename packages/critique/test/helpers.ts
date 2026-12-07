import { buildMotion, compileFilm, type MotionFilm } from "@marketingagent/compiler";
import type { Layer, Scene, VideoJson } from "@marketingagent/schema";

export const noAssets = (path: string): Uint8Array => {
  throw new Error(`no such file: ${path}`);
};

export const bg: Layer = { id: "bg", component: "background", props: {} };

export const title = (
  id: string,
  text: string,
  opts: {
    at?: number;
    row?: number;
    rows?: number;
    col?: number;
    span?: number;
    extra?: Partial<Layer>;
  } = {},
): Layer =>
  ({
    id,
    component: "title",
    props: { text, fit: "shrink" },
    layout: {
      box: { col: opts.col ?? 2, span: opts.span ?? 10, row: opts.row ?? 4, rows: opts.rows ?? 3 },
      valign: "center",
    },
    in: { preset: "rise", unit: "lines", at: opts.at ?? 0.2, duration: 0.6 },
    ...(opts.extra ?? {}),
  }) as Layer;

export const dot = (
  id: string,
  i: number,
  at: number,
  extra: Record<string, unknown> = {},
): Layer =>
  ({
    id,
    component: "shape",
    props: { shape: "circle", fill: "accent" },
    layout: { box: { col: 1 + (i % 6) * 2, span: 1, row: 1 + Math.floor(i / 6) * 2, rows: 1 } },
    in: { preset: "pop", at, duration: 0.4 },
    ...extra,
  }) as unknown as Layer;

export function video(
  scenes: Scene[],
  extra: Partial<VideoJson> & { genre?: string; pack?: string } = {},
): VideoJson {
  const { genre, pack, ...rest } = extra;
  return {
    schema: 1,
    meta: {
      id: "t",
      fps: 30,
      aspects: ["16:9", "9:16"],
      seed: 1,
      ...(genre ? { genre: genre as never } : {}),
    },
    style: { pack: pack ?? "swiss-minimal" },
    scenes,
    ...rest,
  } as VideoJson;
}

export function compile(v: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9") {
  return compileFilm({ video: v, aspect, shortSide: 540, fps: v.meta.fps, readAsset: noAssets });
}

export function motionOf(v: VideoJson, aspect: "16:9" | "9:16" | "1:1" = "16:9"): MotionFilm {
  return buildMotion(compile(v, aspect));
}

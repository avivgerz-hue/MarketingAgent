import type { Layer } from "@marketingagent/schema";
import { type Built, px, round } from "../types.js";
import type { BuildContext } from "../util.js";
import { elementId, escapeHtml } from "../util.js";
import { cardCss } from "./kit.js";
import { type Keyframe, kfAttr, zoomTrack } from "./track.js";

type ClipLayer = Extract<Layer, { component: "clip" }>;

/**
 * A short piece of real footage in its grid box. The footage is a folder of numbered frames, and the
 * frame on screen is a pure function of time: frame n is visible from n / fps to (n + 1) / fps, and the
 * last frame holds. Nothing plays by itself, so the render is deterministic.
 */
export function buildClip(layer: ClipLayer, ctx: BuildContext): Built {
  const props = layer.props;
  const rect = ctx.layout.rect;
  const id = elementId(ctx);

  // The footage (and its window) fitted inside the box, centred.
  const barShare = props.window ? 0.055 : 0;
  let outer = rect;
  // A wide recording on a tall frame would be too small to read: the window turns square and the
  // camera follows the action across the picture.
  const follow =
    !!props.zooms?.length && (props.aspect ?? 0) > 1 && ctx.canvas.height > ctx.canvas.width;
  if (props.aspect) {
    const tall = 1 / (follow ? 1 : props.aspect) + barShare;
    const w = Math.min(rect.w, rect.h / tall);
    outer = { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - w * tall) / 2, w, h: w * tall };
  }
  const bar = outer.w * barShare;
  const sw = outer.w;
  const sh = outer.h - bar;
  // The picture itself: the screen's size, or wider than it when the camera follows.
  const cw = follow ? sh * (props.aspect as number) : sw;
  const radius = ((props.radius ?? (props.window ? 0.05 : 0)) * Math.min(sw, sh)) / 2;

  const step = 1 / props.fps;
  const dir = props.dir.replace(/\/+$/, "");
  let frames = "";
  for (let n = 0; n < props.count; n++) {
    const file = `${dir}/${String(n + 1).padStart(4, "0")}.jpg`;
    const src = ctx.asset(file);
    const on = round(n * step, 3);
    const track: Keyframe[] = [[0, 0, 0, 1, n === 0 ? 1 : 0, 0]];
    if (n > 0) {
      track.push([round(Math.max(0, on - 0.001), 3), 0, 0, 1, 0, 0], [on, 0, 0, 1, 1, 0]);
    }
    if (n < props.count - 1) {
      const off = round((n + 1) * step, 3);
      track.push([round(off - 0.001, 3), 0, 0, 1, 1, 0], [off, 0, 0, 1, 0, 0]);
    }
    frames +=
      `<div ${kfAttr(track, true)} style="opacity:${n === 0 ? 1 : 0};position:absolute;left:0;top:0;width:${px(cw)};height:${px(sh)};` +
      `background-image:url('${escapeHtml(src)}');background-size:${props.fit ?? "cover"};` +
      `background-position:${escapeHtml(props.position ?? "center")};background-repeat:no-repeat"></div>`;
  }
  // The camera is one wrapper around every frame, so a zoom moves the picture and not the window.
  const camera = props.zooms?.length
    ? `<div ${kfAttr(zoomTrack(props.zooms, cw, sh, { w: sw, h: sh }))} style="position:absolute;left:0;top:0;width:${px(cw)};height:${px(sh)};transform-origin:0 0">${frames}</div>`
    : frames;

  const place = `left:${px(outer.x)};top:${px(outer.y)};width:${px(outer.w)};height:${px(outer.h)}`;
  let html: string;
  if (props.window) {
    const dot = bar * 0.28;
    let dots = "";
    for (let i = 0; i < 3; i += 1) {
      dots += `<div style="position:absolute;left:${px(bar * 0.5 + i * dot * 1.7)};top:${px((bar - dot) / 2)};width:${px(dot)};height:${px(dot)};border-radius:50%;background:${ctx.style.colors.muted}"></div>`;
    }
    html =
      `<div id="${id}" class="im" style="${place}">` +
      `<div style="position:absolute;inset:0;${cardCss(ctx.style, outer.w, outer.h, "surface", ctx.canvas.unit)}border-radius:${round(radius)}px"></div>` +
      `<div style="position:absolute;left:0;top:0;width:${px(sw)};height:${px(bar)}">${dots}</div>` +
      `<div style="position:absolute;left:0;top:${px(bar)};width:${px(sw)};height:${px(sh)};border-radius:0 0 ${round(radius)}px ${round(radius)}px;overflow:hidden">${camera}</div></div>`;
  } else {
    html = `<div id="${id}" class="im" style="${place};border-radius:${round(radius)}px;overflow:hidden">${camera}</div>`;
  }
  return {
    html,
    box: outer,
    ink: outer,
    size: { width: outer.w, height: outer.h },
    units: { items: `#${id} [data-kf]` },
    counts: { items: props.count + (props.zooms?.length ? 1 : 0) },
    fonts: [],
    readWords: 0,
    diagnostics: [],
  };
}

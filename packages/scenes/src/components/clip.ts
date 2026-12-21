import type { Layer } from "@marketingagent/schema";
import { type Built, px, round } from "../types.js";
import type { BuildContext } from "../util.js";
import { elementId, escapeHtml } from "../util.js";
import { type Keyframe, kfAttr } from "./track.js";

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
  const radius = ((props.radius ?? 0) * Math.min(rect.w, rect.h)) / 2;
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
      `<div ${kfAttr(track, true)} style="opacity:${n === 0 ? 1 : 0};position:absolute;left:0;top:0;width:${px(rect.w)};height:${px(rect.h)};` +
      `background-image:url('${escapeHtml(src)}');background-size:${props.fit ?? "cover"};` +
      `background-position:${escapeHtml(props.position ?? "center")};background-repeat:no-repeat"></div>`;
  }
  const html =
    `<div id="${id}" class="im" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)};` +
    `border-radius:${round(radius)}px;overflow:hidden">${frames}</div>`;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: { items: `#${id} [data-kf]` },
    counts: { items: props.count },
    fonts: [],
    readWords: 0,
    diagnostics: [],
  };
}

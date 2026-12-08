import { hashSeed } from "@marketingagent/motion";
import type { Layer } from "@marketingagent/schema";
import {
  type CameraSample,
  type DemoInput,
  type DemoPlan,
  type DemoStepInput,
  packMaxZoom,
  planDemo,
} from "../demo/plan.js";
import { type Built, px, round } from "../types.js";
import { type BuildContext, diagnostic, escapeHtml } from "../util.js";
import { buildDevice, type DeviceHook, deviceRatio } from "./device.js";
import { mix, roundedRect, staticText } from "./kit.js";
import { CURSOR_SVG, type Keyframe, kfAttr, rippleTrack } from "./track.js";

type DemoLayer = Extract<Layer, { component: "demo" }>;
export type DemoProps = DemoLayer["props"];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The planner's input from a demo layer's props. `seed` and `maxZoom` are resolved by the caller. */
export function demoInput(
  props: DemoProps,
  extra: { seed: number; maxZoom: number; screenPx?: number },
): DemoInput {
  const kind = props.kind ?? "browser";
  return {
    screens: props.screens.map((s) => ({ id: s.id, src: s.src, page: s.page })),
    steps: props.steps as DemoStepInput[],
    viewport: props.viewport ?? { width: 1440, height: 900 },
    seed: props.seed ?? extra.seed,
    pace: props.pace,
    maxZoom: props.maxZoom ?? extra.maxZoom,
    touch: kind === "phone" || kind === "tablet",
    intro: props.intro,
    outro: props.outro,
    ...(extra.screenPx !== undefined ? { screenPx: extra.screenPx } : {}),
  };
}

/** The plan for a layer on a given pack, without building anything. Used by templates and sound. */
export function planForLayer(
  props: DemoProps,
  seedLabel: string,
  vector: { energy: number; weight: number },
  explicitMaxZoom?: number,
  screenPx?: number,
): DemoPlan {
  return planDemo(
    demoInput(props, {
      seed: hashSeed(seedLabel),
      maxZoom: packMaxZoom(vector, explicitMaxZoom),
      ...(screenPx !== undefined ? { screenPx } : {}),
    }),
  );
}

/** Linear lookup of the camera zoom at a time. */
function zoomAt(camera: CameraSample[], t: number): number {
  let lo = 0;
  let hi = camera.length - 1;
  if (hi < 0) return 1;
  if (t <= (camera[0] as CameraSample).t) return (camera[0] as CameraSample).z;
  if (t >= (camera[hi] as CameraSample).t) return (camera[hi] as CameraSample).z;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((camera[mid] as CameraSample).t <= t) lo = mid;
    else hi = mid;
  }
  const a = camera[lo] as CameraSample;
  const b = camera[hi] as CameraSample;
  const u = (t - a.t) / (b.t - a.t || 1);
  return a.z + (b.z - a.z) * u;
}

const smoother = (u: number) => {
  const v = clamp(u, 0, 1);
  return v * v * v * (v * (v * 6 - 15) + 10);
};

/**
 * A product demo: a real capture of an app on a device, with a cursor, clicks, typing, scrolls,
 * a camera that follows the action and callouts that mark what matters. The scene layer only
 * carries what happened (steps and screens); every motion is planned here by `planDemo`, from the
 * seed, so the same layer always plays the same.
 */
export function buildDemo(layer: DemoLayer, ctx: BuildContext): Built {
  const { style } = ctx;
  const props = layer.props;
  const kind = props.kind ?? "browser";
  const viewport = props.viewport ?? { width: 1440, height: 900 };
  const screenById = new Map(props.screens.map((s) => [s.id, s]));
  const firstStep = props.steps[0];
  const baseScreen = screenById.get(firstStep?.screen ?? "") ?? props.screens[0];
  const aspect = viewport.height / viewport.width;
  let plan: DemoPlan | undefined;

  const hook: DeviceHook = ({ sw, sh, w }) => {
    const accent = style.colors.accent;
    const ground = style.colors.ground;
    const touch = kind === "phone" || kind === "tablet";
    const screenPx = sw / ctx.canvas.unit;
    plan = planDemo(
      demoInput(props, {
        seed: hashSeed(`${ctx.sceneId}/${ctx.layerId}`),
        maxZoom: packMaxZoom(style.motion.vector),
        screenPx,
      }),
    );
    const p = plan;
    let count = 0;
    let html = "";
    const kf = (track: Keyframe[], style: string, linear = true, extra = "") => {
      count += 1;
      return `<div ${kfAttr(track, linear)} ${extra} style="position:absolute;left:0;top:0;${style}">`;
    };
    const img = (src: string) =>
      `background-image:url('${escapeHtml(ctx.asset(src))}');background-size:100% 100%;background-repeat:no-repeat`;
    const srcOf = (id: string) => screenById.get(id)?.src ?? "";

    // Screens: each swap fades the next screenshot in over the last. A scroll replays one tall page.
    for (const swap of p.swaps.slice(1)) {
      if (swap.scroll) {
        const sc = swap.scroll;
        const track: Keyframe[] = [
          [0, 0, -sc.from * sh, 1, 0, 0],
          [round(Math.max(0, swap.t - 0.001), 3), 0, -sc.from * sh, 1, 0, 0],
          [round(swap.t + 0.04, 3), 0, -sc.from * sh, 1, 1, 0],
          [round(sc.t0, 3), 0, -sc.from * sh, 1, 1, 0],
        ];
        const n = Math.max(4, Math.ceil((sc.t1 - sc.t0) * 30));
        for (let k = 1; k <= n; k += 1) {
          const u = smoother(k / n);
          track.push([
            round(sc.t0 + ((sc.t1 - sc.t0) * k) / n, 3),
            0,
            round(-(sc.from + (sc.to - sc.from) * u) * sh, 2),
            1,
            1,
            0,
          ]);
        }
        html += `${kf(track, `width:${px(sw)};height:${px(sh * sc.height)};${img(sc.src)}`)}</div>`;
      } else {
        const track: Keyframe[] =
          props.transition === "slide"
            ? [
                [0, sw, 0, 1, 0, 0],
                [round(Math.max(0, swap.t - 0.001), 3), sw, 0, 1, 0, 0],
                [round(swap.t, 3), sw, 0, 1, 1, 0],
                ...[1, 2, 3, 4, 5, 6, 7, 8].map((k): Keyframe => {
                  const u = 1 - (1 - k / 8) ** 3;
                  return [round(swap.t + 0.4 * (k / 8), 3), round(sw * (1 - u), 2), 0, 1, 1, 0];
                }),
              ]
            : [
                [0, 0, 0, 1, 0, 0],
                [round(Math.max(0, swap.t - 0.001), 3), 0, 0, 1, 0, 0],
                [round(swap.t + 0.14, 3), 0, 0, 1, 1, 0],
              ];
        html += `${kf(track, `width:${px(sw)};height:${px(sh)};${img(srcOf(swap.screen))}`)}</div>`;
      }
    }

    // Typed text: the app's own pixels for every few characters, and a caret the film draws.
    for (const typing of p.typings) {
      const left = typing.rect.x * sw;
      const top = typing.rect.y * sh;
      const width = typing.rect.w * sw;
      const height = typing.rect.h * sh;
      typing.frames.forEach((f, k) => {
        const a = f.t;
        const b = typing.frames[k + 1]?.t ?? typing.t1;
        const track: Keyframe[] = [
          [0, left, top, 1, 0, 0],
          [round(Math.max(0, a - 0.001), 3), left, top, 1, 0, 0],
          [round(a, 3), left, top, 1, 1, 0],
          [round(Math.max(a, b - 0.001), 3), left, top, 1, 1, 0],
          [round(b, 3), left, top, 1, 0, 0],
        ];
        html += `${kf(track, `width:${px(width)};height:${px(height)};${img(f.src)}`)}</div>`;
      });
      const caretFrames = typing.frames.filter((f) => f.caretX !== null);
      if (caretFrames.length > 0) {
        const caretTop = top + height * 0.2;
        const caretH = height * 0.6;
        const track: Keyframe[] = [[0, 0, caretTop, 1, 0, 0]];
        const first = caretFrames[0];
        if (first) {
          let lastT = first.t;
          let x = (first.caretX as number) * sw;
          track.push([round(Math.max(0, first.t - 0.001), 3), x, caretTop, 1, 0, 0]);
          track.push([round(first.t, 3), x, caretTop, 1, 1, 0]);
          for (const f of caretFrames.slice(1)) {
            // Blink while the hand rests, solid while characters arrive.
            for (let b = lastT + 0.5; b < f.t - 0.05; b += 0.5) {
              track.push([round(b, 3), x, caretTop, 1, 1, 0]);
              track.push([round(b + 0.001, 3), x, caretTop, 1, 0, 0]);
              track.push([round(Math.min(f.t - 0.001, b + 0.5), 3), x, caretTop, 1, 0, 0]);
              track.push([round(Math.min(f.t - 0.0005, b + 0.5001), 3), x, caretTop, 1, 1, 0]);
            }
            track.push([round(Math.max(lastT, f.t - 0.001), 3), x, caretTop, 1, 1, 0]);
            x = (f.caretX as number) * sw;
            track.push([round(f.t, 3), x, caretTop, 1, 1, 0]);
            lastT = f.t;
          }
          track.push([round(typing.t1 - 0.2, 3), x, caretTop, 1, 1, 0]);
          track.push([round(typing.t1 - 0.19, 3), x, caretTop, 1, 0, 0]);
        }
        html += `${kf(track, `width:${px(Math.max(2, sw * 0.0014))};height:${px(caretH)};background:#fff;mix-blend-mode:difference`)}</div>`;
      }
    }

    // Callouts, marked by the step's own target, that ride the camera.
    for (const c of p.callouts) {
      const cx = (c.rect.x + c.rect.w / 2) * sw;
      const cy = (c.rect.y + c.rect.h / 2) * sh;
      const pad = Math.max(sw * 0.006, 6);
      const rw = c.rect.w * sw + pad * 2;
      const rh = c.rect.h * sh + pad * 2;
      const fade = 0.3;
      const track = (x: number, y: number, s = 1): Keyframe[] => [
        [0, x, y, 0.96 * s, 0, 0],
        [round(c.t, 3), x, y, 0.96 * s, 0, 0],
        [round(c.t + fade, 3), x, y, s, 1, 0],
        [round(c.t + fade + c.hold, 3), x, y, s, 1, 0],
        [round(c.t + fade * 2 + c.hold, 3), x, y, 1.02 * s, 0, 0],
      ];
      const radius = Math.min(rw, rh) * 0.22 + 6;
      const stroke = Math.max(3, w * 0.0035);
      if (c.kind === "spotlight") {
        html += `${kf(track(cx, cy), "width:0;height:0")}<div style="position:absolute;left:${px(-rw / 2)};top:${px(-rh / 2)};width:${px(rw)};height:${px(rh)};border-radius:${px(radius)};box-shadow:0 0 0 ${px(Math.max(sw, sh) * 2)} rgba(5,7,12,0.55)"></div></div>`;
      } else if (c.kind === "underline") {
        html += `${kf(track(cx, cy + rh / 2 + stroke), "width:0;height:0")}<div style="position:absolute;left:${px(-rw / 2)};top:${px(-stroke / 2)};width:${px(rw)};height:${px(stroke)};border-radius:${px(stroke)};background:${accent}"></div></div>`;
      } else if (c.kind === "pointer") {
        html += `${kf(track(cx, cy), "width:0;height:0")}<div style="position:absolute;left:${px(-stroke * 1.6)};top:${px(-stroke * 1.6)};width:${px(stroke * 3.2)};height:${px(stroke * 3.2)};border-radius:50%;background:${accent};box-shadow:0 0 0 ${px(stroke)} ${accent}44"></div></div>`;
      } else {
        html += `${kf(track(cx, cy), "width:0;height:0")}<div style="position:absolute;left:${px(-rw / 2)};top:${px(-rh / 2)};width:${px(rw)};height:${px(rh)};border-radius:${px(radius)};border:${px(stroke)} solid ${accent};box-shadow:0 0 0 ${px(w * 0.004)} ${mix(accent, "#ffffff", 0.7)}33"></div></div>`;
      }
      if (c.label) {
        // The label is a chip that keeps a readable size while the camera is in close.
        const z = zoomAt(p.camera, c.t + fade + c.hold / 2);
        const comp = 1 / z ** 0.55;
        const probe = staticText(ctx, c.label, {
          role: "label",
          slot: "text",
          x: 0,
          y: 0,
          maxWidth: sw * 0.5,
          color: ground,
          maxLines: 1,
          weight: 700,
        });
        const target = sw * 0.0185;
        const scale = probe.layout.sizePx > 0 ? target / probe.layout.sizePx : 1;
        const text = staticText(ctx, c.label, {
          role: "label",
          slot: "text",
          x: 0,
          y: 0,
          maxWidth: sw * 0.5,
          color: ground,
          scale,
          maxLines: 1,
          weight: 700,
        });
        const padX = text.height * 0.62;
        const padY = text.height * 0.34;
        const cw = text.width + padX * 2;
        const ch = text.height + padY * 2;
        const above = c.rect.y > 0.3;
        // Keep the chip inside the view the camera will have then.
        const camAt = p.camera.reduce(
          (best, s) =>
            Math.abs(s.t - (c.t + fade + 0.4)) < Math.abs(best.t - (c.t + fade + 0.4)) ? s : best,
          p.camera[0] as CameraSample,
        );
        const viewL = (camAt.cx - 0.5 / camAt.z) * sw;
        const viewR = (camAt.cx + 0.5 / camAt.z) * sw;
        const chipW = cw * comp;
        const ax = clamp(
          c.rect.x * sw - pad,
          viewL + sw * 0.01,
          Math.max(viewL, viewR - chipW - sw * 0.01),
        );
        const ay = above
          ? c.rect.y * sh - pad - sw * 0.008
          : (c.rect.y + c.rect.h) * sh + pad + sw * 0.008;
        html += `${kf(track(ax, ay, comp), "width:0;height:0;z-index:4")}${roundedRect(0, above ? -ch : 0, cw, ch, ch / 2, `background:${accent};box-shadow:0 ${px(ch * 0.18)} ${px(ch * 0.5)} rgba(0,0,0,0.28)`)}<div style="position:absolute;left:${px(padX)};top:${px((above ? -ch : 0) + padY)};width:${px(text.width)};height:${px(text.height)}">${text.html.replace(/left:[^;]+;top:[^;]+;/, "left:0px;top:0px;")}</div></div>`;
      }
    }

    // Clicks, and the cursor.
    const comp = (t: number) => 1 / zoomAt(p.camera, t) ** 0.6;
    for (const c of p.clicks) {
      const d = w * (touch ? 0.1 : 0.075);
      html += `${kf(rippleTrack({ t: c.t, x: c.x, y: c.y }, sw, sh), "width:0;height:0", true)}<div style="position:absolute;left:${px(-d / 2)};top:${px(-d / 2)};width:${px(d)};height:${px(d)};border-radius:50%;border:${px(w * 0.004)} solid ${accent};background:${accent}22"></div></div>`;
    }
    if (p.cursor.length > 0) {
      const track: Keyframe[] = p.cursor.map((c) => [
        round(c.t, 3),
        round(c.x * sw, 2),
        round(c.y * sh, 2),
        round(c.scale * comp(c.t), 4),
        c.opacity,
        0,
      ]);
      const size = w * (touch ? 0.05 : 0.03);
      html += `${kf(track, "width:0;height:0;z-index:5")}${
        touch
          ? `<div style="position:absolute;left:${px(-size / 2)};top:${px(-size / 2)};width:${px(size)};height:${px(size)};border-radius:50%;background:rgba(255,255,255,0.55);box-shadow:0 0 0 ${px(size * 0.08)} rgba(20,22,28,0.35),0 ${px(size * 0.2)} ${px(size * 0.5)} rgba(0,0,0,0.3)"></div>`
          : CURSOR_SVG(size, "#ffffff", "#111318")
      }</div>`;
    }

    // The camera.
    const zoom: Keyframe[] = p.camera.map((c) => {
      const tx = sw / 2 - c.z * c.cx * sw;
      const ty = sh / 2 - c.z * c.cy * sh;
      return [round(c.t, 3), round(tx, 2), round(ty, 2), round(c.z, 4), 1, 0];
    });
    const diagnostics = p.issues.map((issue) =>
      diagnostic(ctx, issue.severity, issue.code, issue.message, issue.fix),
    );
    return { html, count, zoom, diagnostics };
  };

  const device: Extract<Layer, { component: "device" }> = {
    ...layer,
    component: "device",
    props: {
      kind,
      ratio: deviceRatio(kind, aspect),
      ...(baseScreen ? { src: baseScreen.src } : {}),
      ...(props.url ? { url: props.url } : {}),
      ...(props.title ? { title: props.title } : {}),
      fit: "cover" as const,
      position: "top left",
    },
  };
  const built = buildDevice(device, ctx, hook);
  return { ...built, meta: { ...(built.meta ?? {}), demoDuration: plan?.duration ?? 0 } };
}

import type { Layer } from "@marketingagent/schema";
import { anchorIn } from "../layout.js";
import type { Diagnostic } from "../types.js";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, elementId, escapeHtml, resolveColor } from "../util.js";
import { mix, roundedRect } from "./kit.js";
import {
  CURSOR_SVG,
  cursorTrack,
  type Keyframe,
  kfAttr,
  ringTrack,
  rippleTrack,
  zoomTrack,
} from "./track.js";

type DeviceLayer = Extract<Layer, { component: "device" }>;

/** Width to height of the whole drawn device, and where its screen sits (shares of its width). */
const SPECS = {
  phone: { ratio: 0.5, screen: { x: 0.04, y: 0.03, w: 0.92, h: 0 }, bezel: 0.04, radius: 0.13 },
  tablet: {
    ratio: 1.34,
    screen: { x: 0.045, y: 0.06, w: 0.91, h: 0 },
    bezel: 0.045,
    radius: 0.045,
  },
  laptop: {
    ratio: 1.32,
    screen: { x: 0.065, y: 0.04, w: 0.87, h: 0 },
    bezel: 0.025,
    radius: 0.025,
  },
  browser: { ratio: 1.45, screen: { x: 0, y: 0.065, w: 1, h: 0 }, bezel: 0, radius: 0.012 },
  desktop: { ratio: 1.5, screen: { x: 0, y: 0.055, w: 1, h: 0 }, bezel: 0, radius: 0.014 },
  terminal: { ratio: 1.55, screen: { x: 0, y: 0.055, w: 1, h: 0 }, bezel: 0, radius: 0.014 },
  bleed: { ratio: 1.6, screen: { x: 0, y: 0, w: 1, h: 0 }, bezel: 0, radius: 0.012 },
} as const;

/** What a component that drives a device (the demo) adds once the screen's size is known. */
export type DeviceHook = (g: { sw: number; sh: number; w: number; kind: string }) => {
  /** HTML placed inside the zoomable screen, above the screenshot. */
  html: string;
  /** How many `data-kf` elements it holds. */
  count: number;
  /** The camera, if the demo has one. */
  zoom?: Keyframe[] | undefined;
  diagnostics?: Diagnostic[] | undefined;
};

/** Width over height of a whole device that has a screen of the given shape. */
export function deviceRatio(kind: keyof typeof SPECS, screenAspect: number): number {
  // screenAspect is the screen's height over its width.
  switch (kind) {
    case "phone":
      return 1 / (0.92 * screenAspect + 0.08);
    case "tablet":
      return 1 / (0.91 * screenAspect + 0.09);
    case "laptop":
      return 1 / (0.95 * screenAspect + 0.105);
    case "bleed":
      return 1 / screenAspect;
    case "desktop":
    case "terminal":
      return 1 / (0.055 + screenAspect);
    default:
      return 1 / (0.065 + screenAspect);
  }
}

const BEZEL = "#15171c";

/**
 * Generic devices drawn in code: a phone with a punch-hole camera, a tablet, a laptop and a
 * browser window. They have no brand's industrial design. The screen shows the project's
 * screenshot, or a generic interface drawn from the pack's own colors when there is none.
 */
export function buildDevice(layer: DeviceLayer, ctx: BuildContext, hook?: DeviceHook): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const spec = SPECS[props.kind];
  // The device fits its box, as large as it can be, centred unless the layer is anchored.
  const ratio = props.ratio ?? spec.ratio;
  let w = rect.w;
  let h = w / ratio;
  if (h > rect.h) {
    h = rect.h;
    w = h * ratio;
  }
  const anchor = anchorIn(rect, w, h, layout.align, layout.valign);
  const radius = spec.radius * w;
  const frame = props.tint ? resolveColor(props.tint, style, "surface") : BEZEL;
  const dark = style.mode === "dark";

  // The screen rectangle, relative to the device.
  const bezel = spec.bezel * w;
  let screen: Rect;
  let body = "";
  if (props.kind === "phone") {
    screen = { x: bezel, y: bezel, w: w - 2 * bezel, h: h - 2 * bezel };
    body =
      roundedRect(
        0,
        0,
        w,
        h,
        radius,
        `background:${frame};box-shadow:inset 0 0 0 ${round(w * 0.006)}px rgba(255,255,255,0.14)`,
      ) +
      `<div style="position:absolute;left:${px(w / 2 - w * 0.022)};top:${px(bezel + w * 0.03)};width:${px(w * 0.044)};height:${px(w * 0.044)};border-radius:50%;background:#050608;z-index:3"></div>`;
  } else if (props.kind === "bleed") {
    screen = { x: 0, y: 0, w, h };
    body = "";
  } else if (props.kind === "tablet") {
    screen = { x: bezel, y: bezel, w: w - 2 * bezel, h: h - 2 * bezel };
    body =
      roundedRect(
        0,
        0,
        w,
        h,
        radius,
        `background:${frame};box-shadow:inset 0 0 0 ${round(w * 0.004)}px rgba(255,255,255,0.14)`,
      ) +
      `<div style="position:absolute;left:${px(w / 2 - w * 0.006)};top:${px(bezel * 0.4)};width:${px(w * 0.012)};height:${px(w * 0.012)};border-radius:50%;background:#050608"></div>`;
  } else if (props.kind === "laptop") {
    const lidH = h - w * 0.035;
    screen = { x: bezel, y: bezel, w: w - 2 * bezel, h: lidH - 2 * bezel - bezel * 0.4 };
    body =
      roundedRect(
        0,
        0,
        w,
        lidH,
        radius,
        `background:${frame};box-shadow:inset 0 0 0 ${round(w * 0.004)}px rgba(255,255,255,0.14)`,
      ) +
      `<div style="position:absolute;left:${px(-w * 0.045)};top:${px(lidH)};width:${px(w * 1.09)};height:${px(w * 0.035)};border-radius:0 0 ${round(w * 0.03)}px ${round(w * 0.03)}px;background:linear-gradient(180deg,${dark ? "#8b909a" : "#d6d9de"},${dark ? "#5a5e66" : "#a9adb5"})"></div>` +
      `<div style="position:absolute;left:${px(w / 2 - w * 0.07)};top:${px(lidH)};width:${px(w * 0.14)};height:${px(w * 0.012)};border-radius:0 0 ${round(w * 0.012)}px ${round(w * 0.012)}px;background:rgba(0,0,0,0.22)"></div>`;
    // Make room for the base overhang so the layer box stays honest.
  } else {
    const bar = spec.screen.y * w;
    screen = { x: 0, y: bar, w, h: h - bar };
    const dot = (cx: number, color: string) =>
      `<div style="position:absolute;left:${px(cx)};top:${px(bar / 2 - w * 0.0065)};width:${px(w * 0.013)};height:${px(w * 0.013)};border-radius:50%;background:${color}"></div>`;
    const windowed = props.kind === "desktop" || props.kind === "terminal";
    const urlW = w * 0.46;
    const urlText = props.url
      ? `<div style="position:absolute;left:${px(w * 0.5 - urlW / 2 + w * 0.02)};top:${px(bar / 2 - w * 0.0105)};width:${px(urlW - w * 0.03)};height:${px(w * 0.021)};line-height:${px(w * 0.021)};font:600 ${px(w * 0.0145)} 'Inter',sans-serif;color:${dark ? "#aeb4bf" : "#5c6270"};overflow:hidden;white-space:nowrap">${escapeHtml(props.url)}</div>`
      : "";
    const night = dark || props.kind === "terminal";
    const titleText =
      windowed && (props.title || props.url)
        ? `<div style="position:absolute;left:${px(w * 0.2)};top:${px(bar / 2 - w * 0.0105)};width:${px(w * 0.6)};height:${px(w * 0.021)};line-height:${px(w * 0.021)};text-align:center;font:600 ${px(w * 0.0145)} 'Inter',sans-serif;color:${night ? "#aeb4bf" : "#5c6270"};overflow:hidden;white-space:nowrap">${escapeHtml(props.title ?? props.url ?? "")}</div>`
        : "";
    body =
      roundedRect(
        0,
        0,
        w,
        h,
        radius,
        `background:${props.kind === "terminal" ? "#14161b" : dark ? "#1b1e24" : "#f2f3f5"};box-shadow:0 0 0 ${round(w * 0.0025)}px ${night ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)"}`,
      ) +
      dot(w * 0.022, "#ff6058") +
      dot(w * 0.044, "#ffbd2e") +
      dot(w * 0.066, "#28c940") +
      (windowed
        ? titleText
        : roundedRect(
            w * 0.5 - urlW / 2,
            bar / 2 - w * 0.0125,
            urlW,
            w * 0.025,
            w * 0.0125,
            `background:${dark ? "#2a2e36" : "#ffffff"}`,
          ) + urlText);
  }

  const inside = props.src
    ? `<div style="position:absolute;inset:0;background-image:url('${escapeHtml(ctx.asset(props.src))}');background-size:${props.fit ?? "cover"};background-position:${escapeHtml(props.position ?? "top center")};background-repeat:no-repeat"></div>`
    : placeholderScreen(props.screen ?? "dashboard", screen, style);
  // Overlays that live inside the screen: a camera that zooms into regions, rings, a cursor.
  let overlayCount = 0;
  const kf = (track: Keyframe[], extra: string, style: string, linear = false) => {
    overlayCount += 1;
    return `<div ${kfAttr(track, linear)} ${extra} style="position:absolute;left:0;top:0;${style}">`;
  };
  let overlays = "";
  const sw = screen.w;
  const sh = screen.h;
  for (const next of props.screens ?? []) {
    const fade: Keyframe[] = [
      [0, 0, 0, 1, 0, 0],
      [round(Math.max(0, next.t - 0.001), 3), 0, 0, 1, 0, 0],
      [round(next.t + 0.18, 3), 0, 0, 1, 1, 0],
    ];
    overlays += `${kf(
      fade,
      "",
      `width:${px(sw)};height:${px(sh)};background-image:url('${escapeHtml(ctx.asset(next.src))}');background-size:${props.fit ?? "cover"};background-position:${escapeHtml(props.position ?? "top center")};background-repeat:no-repeat`,
      true,
    )}</div>`;
  }
  for (const ring of props.rings ?? []) {
    const rw = ring.w * sw;
    const rh = ring.h * sh;
    const cx = ring.x * sw;
    const cy = ring.y * sh;
    const accent = style.colors.accent;
    const track = ringTrack(ring.t, ring.hold ?? 1.4, cx, cy);
    overlays +=
      kf(track, "", `width:0;height:0`) +
      `<div style="position:absolute;left:${px(-rw / 2)};top:${px(-rh / 2)};width:${px(rw)};height:${px(rh)};border-radius:${px(Math.min(rw, rh) * 0.22 + 6)};border:${px(Math.max(3, w * 0.0035))} solid ${accent};box-shadow:0 0 0 ${px(w * 0.004)} ${mix(accent, "#ffffff", 0.7)}33"></div>` +
      (ring.label
        ? `<div style="position:absolute;${cx > sw * 0.6 ? `right:${px(-rw / 2)}` : `left:${px(-rw / 2)}`};top:${px(rh / 2 + w * 0.012)};padding:${px(w * 0.006)} ${px(w * 0.012)};border-radius:${px(w * 0.012)};background:${accent};color:${style.colors.ground};font:700 ${px(w * 0.019)} '${style.fonts.text.family}',sans-serif;white-space:nowrap">${escapeHtml(ring.label)}</div>`
        : "") +
      "</div>";
  }
  // Notification toasts slide in from the top of the screen, hold, and leave.
  for (const toast of props.toasts ?? []) {
    const tw = sw * (props.kind === "phone" ? 0.9 : 0.42);
    const th = tw * (toast.text ? 0.26 : 0.17);
    const margin = sw * 0.03;
    const hold = toast.hold ?? 2.2;
    const track: Keyframe[] = [
      [0, margin, -th - margin, 1, 0, 0],
      [round(toast.t, 3), margin, -th - margin, 1, 0, 0],
      [round(toast.t + 0.05, 3), margin, -th - margin, 1, 1, 0],
      [round(toast.t + 0.5, 3), margin, margin, 1, 1, 0],
      [round(toast.t + 0.5 + hold, 3), margin, margin, 1, 1, 0],
      [round(toast.t + 0.95 + hold, 3), margin, -th - margin, 1, 0, 0],
    ];
    const left = props.kind === "phone" ? 0 : sw - tw - margin * 2;
    overlays +=
      `${kf(track, "", `left:${px(left)};width:${px(tw)};height:${px(th)};z-index:6;border-radius:${px(th * 0.26)};background:${dark ? "#2a2e36" : "#ffffff"};box-shadow:0 ${px(th * 0.12)} ${px(th * 0.4)} rgba(0,0,0,0.25);overflow:hidden`)}` +
      `<div style="position:absolute;left:${px(th * 0.16)};top:${px(th * 0.18)};width:${px(th * 0.26)};height:${px(th * 0.26)};border-radius:${px(th * 0.07)};background:${style.colors.accent}"></div>` +
      `<div style="position:absolute;left:${px(th * 0.56)};top:${px(th * 0.16)};width:${px(tw - th * 0.7)};font:700 ${px(th * 0.2)} '${style.fonts.text.family}',sans-serif;color:${dark ? "#f3f5f8" : "#14161b"};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(toast.title)}</div>` +
      (toast.text
        ? `<div style="position:absolute;left:${px(th * 0.56)};top:${px(th * 0.44)};width:${px(tw - th * 0.7)};font:500 ${px(th * 0.17)} '${style.fonts.text.family}',sans-serif;color:${dark ? "#aeb4bf" : "#5c6270"};line-height:1.25;overflow:hidden;max-height:${px(th * 0.46)}">${escapeHtml(toast.text)}</div>`
        : "") +
      "</div>";
  }
  // A modal slides up over a dimmed screen and stays.
  for (const modal of props.modals ?? []) {
    const mw = sw * 0.72;
    const mh = sh * 0.34;
    const dim: Keyframe[] = [
      [0, 0, 0, 1, 0, 0],
      [round(modal.t, 3), 0, 0, 1, 0, 0],
      [round(modal.t + 0.35, 3), 0, 0, 1, 1, 0],
    ];
    overlays += `${kf(dim, "", `width:${px(sw)};height:${px(sh)};background:rgba(0,0,0,0.45);z-index:6`, true)}</div>`;
    const rise: Keyframe[] = [
      [0, (sw - mw) / 2, sh * 0.5, 0.96, 0, 0],
      [round(modal.t, 3), (sw - mw) / 2, sh * 0.5, 0.96, 0, 0],
      [round(modal.t + 0.5, 3), (sw - mw) / 2, (sh - mh) / 2, 1, 1, 0],
    ];
    overlays +=
      kf(
        rise,
        "",
        `width:${px(mw)};height:${px(mh)};z-index:7;border-radius:${px(mh * 0.1)};background:${dark ? "#2a2e36" : "#ffffff"};box-shadow:0 ${px(mh * 0.1)} ${px(mh * 0.3)} rgba(0,0,0,0.35)`,
      ) +
      `<div style="position:absolute;left:${px(mw * 0.08)};top:${px(mh * 0.12)};width:${px(mw * 0.84)};font:800 ${px(mh * 0.13)} '${style.fonts.text.family}',sans-serif;color:${dark ? "#f3f5f8" : "#14161b"}">${escapeHtml(modal.title)}</div>` +
      (modal.text
        ? `<div style="position:absolute;left:${px(mw * 0.08)};top:${px(mh * 0.34)};width:${px(mw * 0.84)};font:500 ${px(mh * 0.095)} '${style.fonts.text.family}',sans-serif;line-height:1.3;color:${dark ? "#aeb4bf" : "#5c6270"}">${escapeHtml(modal.text)}</div>`
        : "") +
      (modal.button
        ? `<div style="position:absolute;right:${px(mw * 0.06)};bottom:${px(mh * 0.1)};padding:${px(mh * 0.05)} ${px(mh * 0.12)};border-radius:${px(mh * 0.08)};background:${style.colors.accent};color:${style.colors.ground};font:800 ${px(mh * 0.09)} '${style.fonts.text.family}',sans-serif">${escapeHtml(modal.button)}</div>`
        : "") +
      "</div>";
  }
  const clicks = (props.cursor ?? []).filter((p) => p.click);
  for (const c of clicks) {
    const d = w * 0.075;
    overlays +=
      kf(rippleTrack(c, sw, sh), "", "width:0;height:0", true) +
      `<div style="position:absolute;left:${px(-d / 2)};top:${px(-d / 2)};width:${px(d)};height:${px(d)};border-radius:50%;border:${px(w * 0.004)} solid ${style.colors.accent};background:${style.colors.accent}22"></div></div>`;
  }
  if (props.cursor && props.cursor.length > 0) {
    overlays +=
      kf(cursorTrack(props.cursor, sw, sh), "", "width:0;height:0;z-index:5", true) +
      CURSOR_SVG(w * 0.03, "#ffffff", "#111318") +
      "</div>";
  }
  // A component that drives the device (the demo) adds its own overlays and camera.
  const hosted = hook?.({ sw, sh, w, kind: props.kind });
  if (hosted) {
    overlays += hosted.html;
    overlayCount += hosted.count;
  }
  const diagnostics: Diagnostic[] = hosted?.diagnostics ?? [];
  const zoomed = hosted?.zoom ? true : props.zooms && props.zooms.length > 0;
  let scrolled = inside;
  if (props.scroll && props.scroll.length > 0) {
    // The screenshot is taller than the screen and scrolls: eased moves between offsets.
    const track: Keyframe[] = [[0, 0, 0, 1, 1, 0]];
    let y = 0;
    for (const move of [...props.scroll].sort((a, b) => a.t - b.t)) {
      track.push([round(move.t, 3), 0, y, 1, 1, 0]);
      y = -move.to * sh;
      track.push([round(move.t + (move.duration ?? 0.9), 3), 0, y, 1, 1, 0]);
    }
    overlayCount += 1;
    scrolled = `<div ${kfAttr(track)} style="position:absolute;left:0;top:0;width:${px(sw)};height:${px(sh * (1 + Math.max(...props.scroll.map((m) => m.to))))};">${inside.replace(/inset:0/, "left:0;top:0;width:100%;height:100%").replace(/background-size:[a-z]+;background-position:[^;"]+/, "background-size:100% auto;background-position:top center")}</div>`;
  }
  const content = zoomed
    ? `<div ${kfAttr(hosted?.zoom ?? zoomTrack(props.zooms ?? [], sw, sh), Boolean(hosted?.zoom))} style="position:absolute;left:0;top:0;width:${px(sw)};height:${px(sh)};transform-origin:0 0">${scrolled}${overlays}</div>`
    : `${scrolled}${overlays}`;
  if (zoomed) overlayCount += 1;
  const screenRadius =
    props.kind === "browser" || props.kind === "desktop" || props.kind === "terminal"
      ? `0 0 ${round(radius)}px ${round(radius)}px`
      : `${round(radius * 0.72)}px`;
  const screenHtml = `<div style="position:absolute;left:${px(screen.x)};top:${px(screen.y)};width:${px(screen.w)};height:${px(screen.h)};border-radius:${screenRadius};overflow:hidden;background:${style.colors.groundLift}" data-screen>${content}</div>`;

  const shadow = dark
    ? "filter:drop-shadow(0 28px 44px rgba(0,0,0,0.55))"
    : "filter:drop-shadow(0 26px 40px rgba(20,24,32,0.22))";
  const html =
    `<div id="${id}" class="dv" style="left:${px(anchor.x)};top:${px(anchor.y)};width:${px(w)};height:${px(h)};${shadow}">` +
    `${body}${screenHtml}</div>`;
  const screenAbs: Rect = {
    x: anchor.x + screen.x,
    y: anchor.y + screen.y,
    w: screen.w,
    h: screen.h,
  };
  void canvas;
  return {
    html,
    box: rect,
    ink: { x: anchor.x, y: anchor.y, w, h },
    size: { width: w, height: h },
    units: { items: `#${id} [data-kf]` },
    counts: { items: overlayCount },
    fonts: [],
    readWords: 0,
    diagnostics,
    meta: { screen: screenAbs },
  };
}

/** A generic interface from the pack's colors: nothing readable, everything plausible. */
function placeholderScreen(kind: string, s: Rect, style: BuildContext["style"]): string {
  const c = style.colors;
  const card = c.surface;
  const line = mix(c.ink, c.groundLift, 0.82);
  const muted = mix(c.ink, c.groundLift, 0.65);
  const u = s.w / 100;
  const px_ = (n: number) => px(n * u);
  const bar = (x: number, y: number, w: number, h: number, color: string, extra = "") =>
    `<div ${extra} style="position:absolute;left:${px_(x)};top:${px_(y)};width:${px_(w)};height:${px_(h)};border-radius:${px_(Math.min(w, h) * 0.3)};background:${color}"></div>`;
  const box = (x: number, y: number, w: number, h: number, extra = "") =>
    `<div ${extra} style="position:absolute;left:${px_(x)};top:${px_(y)};width:${px_(w)};height:${px_(h)};border-radius:${px_(1.4)};background:${card};box-shadow:0 0 0 ${round(u * 0.12)}px ${line}"></div>`;
  const ratio = s.h / s.w;
  const H = 100 * ratio;
  let out = `<div style="position:absolute;inset:0;background:${c.groundLift}"></div>`;
  if (kind === "blank") return out;
  if (kind === "terminal") {
    out = `<div style="position:absolute;inset:0;background:#14161b"></div>`;
    const lines = Math.max(4, Math.floor((H - 8) / 6.2));
    for (let i = 0; i < lines; i += 1) {
      const y = 5 + i * 6.2;
      const prompt = i % 3 === 0;
      out += bar(4, y + 1, 2.2, 2, prompt ? c.accent : "#6b7280");
      out += bar(8, y + 1, 14 + ((i * 13) % 40), 2, prompt ? "#e5e7eb" : "#9ca3af");
    }
    return out;
  }
  if (kind === "list") {
    const rows = Math.max(4, Math.floor((H - 16) / 11));
    out += bar(5, 5, 40, 3.2, c.ink);
    for (let i = 0; i < rows; i += 1) {
      const y = 14 + i * 11;
      out += box(4, y, 92, 9, "data-u");
      out += `<div style="position:absolute;left:${px_(7)};top:${px_(y + 2)};width:${px_(5)};height:${px_(5)};border-radius:50%;background:${i === 1 ? c.accent : muted}"></div>`;
      out += bar(16, y + 2, 34 + ((i * 7) % 20), 2, c.ink);
      out += bar(16, y + 5.4, 22 + ((i * 11) % 18), 1.6, muted);
    }
    return out;
  }
  if (kind === "chat") {
    out += bar(5, 5, 30, 3, c.ink);
    const bubbles = [
      [4, 15, 52, 10, false],
      [44, 28, 52, 12, true],
      [4, 43, 40, 9, false],
      [38, 55, 58, 14, true],
    ] as const;
    bubbles.forEach(([x, y, w, h, mine], i) => {
      if (y + h > H - 8) return;
      out += `<div data-i style="position:absolute;left:${px_(x)};top:${px_(y)};width:${px_(w)};height:${px_(h)};border-radius:${px_(3)};background:${mine ? c.accent : card};box-shadow:0 0 0 ${round(u * 0.12)}px ${line}"></div>`;
      out += bar(x + 4, y + 3, w - 14 - i * 3, 1.8, mine ? c.ground : c.ink);
      out += bar(x + 4, y + 6.4, w * 0.5, 1.6, mine ? mix(c.ground, c.accent, 0.3) : muted);
    });
    return out;
  }
  // dashboard and chart
  out += `<div style="position:absolute;left:0;top:0;width:${px_(17)};height:100%;background:${card};box-shadow:1px 0 0 ${line}"></div>`;
  for (let i = 0; i < 5; i += 1)
    out += bar(3, 7 + i * 7, i === 0 ? 11 : 9 + (i % 2) * 2, 2.2, i === 0 ? c.accent : muted);
  out += bar(21, 4, 24, 2.6, c.ink);
  out += bar(81, 3.6, 12, 3.4, c.accent);
  const cw = (100 - 21 - 4) / 3 - 1.4;
  for (let i = 0; i < 3; i += 1) {
    const x = 21 + i * (cw + 2);
    out += box(x, 12, cw, 15, "data-u");
    out += bar(x + 2, 14.5, cw * 0.4, 1.6, muted);
    out += bar(x + 2, 18.5, cw * 0.55, 4.4, c.ink);
  }
  if (kind === "chart") {
    out += box(21, 31, 75, H - 36, "data-u");
    const n = 14;
    for (let i = 0; i < n; i += 1) {
      const bh = (H - 52) * (0.25 + 0.75 * Math.abs(Math.sin(i * 1.7 + 1)));
      out += bar(
        25 + i * 4.9,
        H - 8 - bh,
        3,
        bh,
        i === 9 ? c.accent : mix(c.ink, c.groundLift, 0.78),
      );
    }
  } else {
    out += box(21, 31, 46, H - 36, "data-u");
    for (let i = 0; i < 8; i += 1) {
      const bh = (H - 52) * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.3 + 0.5)));
      out += bar(
        25 + i * 5,
        H - 9 - bh,
        3.2,
        bh,
        i === 5 ? c.accent : mix(c.ink, c.groundLift, 0.78),
      );
    }
    out += box(69, 31, 27, H - 36, "data-u");
    for (let i = 0; i < 5; i += 1) {
      out += bar(72, 35 + i * 8, 7, 5, i === 1 ? c.accent2 : mix(c.ink, c.groundLift, 0.8));
      out += bar(81, 35.8 + i * 8, 11 - (i % 3) * 2, 1.8, c.ink);
      out += bar(81, 39 + i * 8, 7, 1.4, muted);
    }
  }
  return out;
}

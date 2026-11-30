import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { MotionFilm, MotionLayer, MotionScene, MotionTrack } from "@marketingagent/compiler";
import { findBrowser } from "@marketingagent/engine";
import { easeFromName, interpolate } from "@marketingagent/motion";
import type { EnergyTarget } from "./energy.js";
import { energyFit } from "./motion-lint.js";
import { pacingCurves } from "./pacing.js";
import type { Finding } from "./types.js";

/**
 * The pictures the agent looks at. Every chart is a small web page (SVG or canvas) drawn from the
 * measurements and photographed with the same Chrome the renderer uses, so nothing extra is
 * installed and the result is the same on every machine.
 */

const COLORS = [
  "#e69f00",
  "#56b4e9",
  "#2fbf8f",
  "#f0e442",
  "#4f8bd6",
  "#e8643c",
  "#cc79a7",
  "#b8b8c0",
];
const BG = "#101214";
const PANEL = "#16191c";
const GRID = "#2a2e33";
const TEXT = "#e8e9ec";
const MUTED = "#9aa0a8";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number, places = 2) => Number(v.toFixed(places));

export class ChartRenderer {
  private browser:
    | Awaited<ReturnType<typeof import("playwright-core")["chromium"]["launch"]>>
    | undefined;

  constructor(
    private readonly workDir: string,
    private readonly fontFile: string,
  ) {}

  private async open() {
    if (this.browser) return this.browser;
    const found = findBrowser();
    if (!found) {
      throw new Error(
        "No Chrome or Chromium found. Run `marketingagent doctor` for how to install one.",
      );
    }
    const { chromium } = await import("playwright-core");
    this.browser = await chromium.launch({
      executablePath: found.path,
      args: ["--no-sandbox", "--allow-file-access-from-files", "--disable-web-security"],
    });
    return this.browser;
  }

  /** Writes the page next to its images, opens it, waits for it to finish drawing, and photographs it. */
  async shoot(
    name: string,
    body: string,
    size: { width: number; height: number },
    out: string,
    script = "",
  ): Promise<void> {
    await mkdir(this.workDir, { recursive: true });
    await mkdir(dirname(out), { recursive: true });
    const file = join(this.workDir, `${name}.html`);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:"Inter";src:url("${pathToFileURL(this.fontFile).href}");font-weight:100 900}
html,body{margin:0;background:${BG};color:${TEXT};font-family:Inter,system-ui,sans-serif}
svg text{font-family:Inter,system-ui,sans-serif}
canvas{display:block}
</style></head><body>${body}<script>window.__ready=false;${script}</script></body></html>`;
    await writeFile(file, html);
    const browser = await this.open();
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    try {
      await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
      if (script) {
        try {
          await page.waitForFunction("window.__ready === true", undefined, { timeout: 30_000 });
        } catch (error) {
          throw new Error(
            `The ${name} chart did not finish drawing${problems.length > 0 ? `: ${problems.slice(0, 3).join("; ")}` : ""}`,
            { cause: error },
          );
        }
      }
      await page.evaluate("document.fonts.ready");
      await page.screenshot({ path: out, fullPage: true });
    } finally {
      await page.close();
    }
  }

  async close(): Promise<void> {
    await this.browser?.close();
    this.browser = undefined;
  }
}

// ---- motion graphs ---------------------------------------------------------------------------

function valueAtTime(track: MotionTrack, t: number): number | undefined {
  const segs = track.segments;
  const first = segs[0];
  if (!first) return undefined;
  let active = first;
  let before = true;
  for (const s of segs) {
    if (s.start <= t) {
      active = s;
      before = false;
    } else break;
  }
  const num = (v: number | string) => (typeof v === "number" ? v : undefined);
  if (before) return num(first.from);
  if (t >= active.end) return num(active.to);
  const p = (t - active.start) / Math.max(1e-9, active.end - active.start);
  const eased = easeFromName(active.ease)(p);
  if (typeof active.from === "number" && typeof active.to === "number") {
    return interpolate(active.from, active.to, eased) as number;
  }
  return undefined;
}

/** For clip reveals and filters, which are not numbers: a 0 to 1 progress of the whole move. */
function progressOf(track: MotionTrack, t: number): number {
  const segs = track.segments;
  const first = segs[0];
  if (!first) return 1;
  let value = 0;
  for (const s of segs) {
    if (t < s.start) break;
    const p = Math.min(1, Math.max(0, (t - s.start) / Math.max(1e-9, s.end - s.start)));
    value = easeFromName(s.ease)(p);
  }
  return value;
}

interface Curve {
  layer: string;
  color: string;
  dash: string;
  label: string;
  points: [number, number][];
  keys: [number, number][];
}

const PANELS = [
  {
    id: "position",
    title: "Position (percent of the frame)",
    props: ["x", "y", "xPercent", "yPercent"],
  },
  { id: "scale", title: "Scale", props: ["scale", "scaleX", "scaleY", "zoom"] },
  { id: "rotation", title: "Rotation (degrees)", props: ["rotate", "rotateX", "rotateY"] },
  {
    id: "opacity",
    title: "Opacity and reveal (0 hidden, 1 shown)",
    props: ["opacity", "draw", "clipPath", "filter"],
  },
] as const;

function curvesFor(
  scene: MotionScene,
  motion: MotionFilm,
  panel: (typeof PANELS)[number],
  colorIndex: Map<string, number>,
): Curve[] {
  const layers = new Map<string, MotionLayer>(scene.layers.map((l) => [l.id, l]));
  const curves: Curve[] = [];
  const steps = 160;
  for (const track of scene.tracks) {
    if (!(panel.props as readonly string[]).includes(track.property)) continue;
    const layer = layers.get(track.layer);
    if (!layer && track.layer !== "camera") continue;
    const color = COLORS[(colorIndex.get(track.layer) as number) % COLORS.length] as string;
    const second = ["y", "yPercent", "scaleY", "rotateY", "rotateX"].includes(track.property);
    const isReveal =
      track.property === "draw" || track.property === "clipPath" || track.property === "filter";
    const scaleX = motion.canvas.width;
    const scaleY = motion.canvas.height;
    const points: [number, number][] = [];
    const convert = (v: number): number => {
      switch (track.property) {
        case "x":
          return (v / scaleX) * 100;
        case "y":
          return (v / scaleY) * 100;
        case "xPercent":
          return (((v / 100) * (layer?.ink.w ?? scaleX)) / scaleX) * 100;
        case "yPercent":
          return (((v / 100) * (layer?.ink.h ?? scaleY)) / scaleY) * 100;
        default:
          return v;
      }
    };
    for (let i = 0; i <= steps; i += 1) {
      const t = (i / steps) * scene.duration;
      const raw =
        isReveal && (track.property === "clipPath" || track.property === "filter")
          ? progressOf(track, t)
          : valueAtTime(track, t);
      if (raw === undefined) continue;
      points.push([t, isReveal && track.property !== "draw" ? raw : convert(raw)]);
    }
    const keys: [number, number][] = [];
    for (const s of track.segments) {
      for (const t of [s.start, s.end]) {
        if (t < -1e-6 || t > scene.duration + 1e-6) continue;
        const raw =
          isReveal && (track.property === "clipPath" || track.property === "filter")
            ? progressOf(track, t)
            : valueAtTime(track, t);
        if (raw !== undefined)
          keys.push([t, isReveal && track.property !== "draw" ? raw : convert(raw)]);
      }
    }
    const more =
      track.unit !== "block" && track.unit !== "camera" ? `${track.unit} ${track.index + 1}` : "";
    curves.push({
      layer: track.layer,
      color,
      dash: isReveal ? "2 3" : second ? "6 3" : "",
      label: `${track.layer}${more ? ` (${more})` : ""} ${track.property}`,
      points,
      keys,
    });
  }
  return curves;
}

/** The After Effects style graph editor for one scene: curves per property, keyframes, voice and beats. */
export function graphHtml(
  motion: MotionFilm,
  scene: MotionScene,
): { html: string; width: number; height: number } {
  const width = 1500;
  const left = 70;
  const right = 300;
  const plotW = width - left - right;
  const panelH = 190;
  const gap = 36;
  const top = 122;
  const duration = Math.max(0.1, scene.duration);
  const x = (t: number) => left + (t / duration) * plotW;
  const height = top + PANELS.length * (panelH + gap) + 40;
  const parts: string[] = [];
  parts.push(
    `<text x="${left}" y="30" font-size="22" font-weight="700" fill="${TEXT}">Scene "${esc(scene.id)}" motion graph</text>`,
  );
  parts.push(
    `<text x="${left}" y="52" font-size="13" fill="${MUTED}">${n(scene.duration)} s, ${motion.pack} pack, film frame rate ${motion.masterFps} fps. Dots mark keyframes. Dashed amber lines are beats, green ticks are voice words, dotted curves are reveals.</text>`,
  );
  // voice words band
  const words = motion.markers.words.filter((w) => w.end > scene.start && w.start < scene.end);
  words.forEach((w, i) => {
    const a = x(Math.max(0, w.start - scene.start));
    const b = x(Math.min(duration, w.end - scene.start));
    const row = i % 2;
    parts.push(
      `<rect x="${n(a)}" y="${64 + row * 14}" width="${n(Math.max(2, b - a))}" height="11" rx="2" fill="#1f3a2e" stroke="#2fbf8f" stroke-width="0.6"/>`,
    );
    parts.push(
      `<text x="${n(a + 2)}" y="${73 + row * 14}" font-size="9" fill="#9be3c6">${esc(w.text)}</text>`,
    );
  });
  const beats = motion.markers.beats.filter((b) => b >= scene.start && b <= scene.end);
  const hits = Object.entries(motion.markers.hits).filter(
    ([, t]) => t >= scene.start && t <= scene.end,
  );
  const legend = new Map<string, string>();
  const colorIndex = new Map<string, number>();
  for (const track of scene.tracks)
    if (!colorIndex.has(track.layer)) colorIndex.set(track.layer, colorIndex.size);

  PANELS.forEach((panel, pi) => {
    const y0 = top + pi * (panelH + gap);
    const curves = curvesFor(scene, motion, panel, colorIndex);
    const values = curves.flatMap((c) => c.points.map((p) => p[1]));
    let lo = Math.min(0, ...values);
    let hi = Math.max(panel.id === "scale" ? 1.05 : panel.id === "opacity" ? 1 : 1, ...values);
    if (panel.id === "scale") lo = Math.min(0.9, ...values);
    if (panel.id === "opacity") lo = Math.min(0, ...values);
    if (hi - lo < 1e-6) hi = lo + 1;
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const y = (v: number) => y0 + panelH - ((v - lo) / (hi - lo)) * panelH;
    parts.push(
      `<rect x="${left}" y="${y0}" width="${plotW}" height="${panelH}" fill="${PANEL}" stroke="${GRID}"/>`,
    );
    parts.push(
      `<text x="${left}" y="${y0 - 8}" font-size="13" font-weight="600" fill="${TEXT}">${panel.title}</text>`,
    );
    // horizontal grid and labels
    for (let k = 0; k <= 4; k += 1) {
      const v = lo + ((hi - lo) * k) / 4;
      parts.push(
        `<line x1="${left}" x2="${left + plotW}" y1="${n(y(v))}" y2="${n(y(v))}" stroke="${GRID}" stroke-width="0.6"/>`,
      );
      parts.push(
        `<text x="${left - 8}" y="${n(y(v) + 4)}" font-size="10" fill="${MUTED}" text-anchor="end">${n(v, Math.abs(hi - lo) < 3 ? 2 : 0)}</text>`,
      );
    }
    // time grid
    const tickEvery = duration > 12 ? 2 : duration > 5 ? 1 : 0.5;
    for (let t = 0; t <= duration + 1e-6; t += tickEvery) {
      parts.push(
        `<line x1="${n(x(t))}" x2="${n(x(t))}" y1="${y0}" y2="${y0 + panelH}" stroke="${GRID}" stroke-width="0.6"/>`,
      );
      if (pi === PANELS.length - 1) {
        parts.push(
          `<text x="${n(x(t))}" y="${y0 + panelH + 15}" font-size="10" fill="${MUTED}" text-anchor="middle">${n(t, 1)} s</text>`,
        );
        parts.push(
          `<text x="${n(x(t))}" y="${y0 + panelH + 27}" font-size="9" fill="#6b7178" text-anchor="middle">f${Math.round((scene.start + t) * motion.masterFps)}</text>`,
        );
      }
    }
    for (const b of beats) {
      parts.push(
        `<line x1="${n(x(b - scene.start))}" x2="${n(x(b - scene.start))}" y1="${y0}" y2="${y0 + panelH}" stroke="#e8a838" stroke-width="1" stroke-dasharray="4 4" opacity="0.7"/>`,
      );
    }
    for (const [name, t] of hits) {
      parts.push(
        `<line x1="${n(x(t - scene.start))}" x2="${n(x(t - scene.start))}" y1="${y0}" y2="${y0 + panelH}" stroke="#ff6b9d" stroke-width="1.2"/>`,
      );
      if (pi === 0)
        parts.push(
          `<text x="${n(x(t - scene.start) + 3)}" y="${y0 + 11}" font-size="9" fill="#ff6b9d">${esc(name)}</text>`,
        );
    }
    if (curves.length === 0) {
      parts.push(
        `<text x="${left + plotW / 2}" y="${y0 + panelH / 2}" font-size="13" fill="${MUTED}" text-anchor="middle">nothing in this scene animates ${panel.id}</text>`,
      );
    }
    for (const c of curves) {
      const d = c.points
        .map(([t, v], i) => `${i === 0 ? "M" : "L"}${n(x(t))},${n(y(v))}`)
        .join(" ");
      parts.push(
        `<path d="${d}" fill="none" stroke="${c.color}" stroke-width="2" ${c.dash ? `stroke-dasharray="${c.dash}"` : ""} stroke-linejoin="round"/>`,
      );
      for (const [t, v] of c.keys) {
        parts.push(
          `<circle cx="${n(x(t))}" cy="${n(y(v))}" r="3.4" fill="${BG}" stroke="${c.color}" stroke-width="1.6"/>`,
        );
      }
      legend.set(c.layer, c.color);
    }
  });

  // legend on the right: one chip per element, with what it does
  let ly = top;
  for (const [layerId, color] of legend) {
    const layer = scene.layers.find((l) => l.id === layerId);
    parts.push(
      `<rect x="${left + plotW + 24}" y="${ly}" width="12" height="12" rx="3" fill="${color}"/>`,
    );
    parts.push(
      `<text x="${left + plotW + 44}" y="${ly + 10}" font-size="12" font-weight="600" fill="${TEXT}">${esc(layerId)}</text>`,
    );
    const lines = (layer?.animations ?? [])
      .slice(0, 3)
      .map((a) => `${a.slot} ${a.preset} ${n(a.duration)}s ${a.ease}`);
    lines.forEach((line, i) => {
      parts.push(
        `<text x="${left + plotW + 44}" y="${ly + 24 + i * 12}" font-size="10" fill="${MUTED}">${esc(line)}</text>`,
      );
    });
    ly += 30 + Math.max(0, lines.length) * 12;
    if (ly > height - 40) break;
  }
  return {
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`,
    width,
    height,
  };
}

// ---- onion skin strips -----------------------------------------------------------------------

export interface StripFrame {
  /** Image file, relative to the work folder or absolute. */
  file: string;
  /** Film frame number at the film's own rate. */
  frame: number;
  timeSec: number;
}

/**
 * Frames of one scene ghosted over each other with rising opacity, each tagged with its frame
 * number where the picture changed, so one still shows where things travel and how they ease.
 */
export function stripPage(
  frames: StripFrame[],
  size: { width: number; height: number },
  dark: boolean,
  title: string,
): { body: string; script: string; height: number } {
  const legendH = 34;
  const headH = 34;
  const height = size.height + legendH + headH;
  const data = frames.map((f) => ({
    src: pathToFileURL(f.file).href,
    frame: f.frame,
    t: f.timeSec,
  }));
  const body = `<div style="width:${size.width}px"><div style="height:${headH}px;padding:8px 12px;box-sizing:border-box;font-size:15px;font-weight:700">${esc(title)}</div><canvas id="c" width="${size.width}" height="${size.height}"></canvas><div id="legend" style="height:${legendH}px;padding:9px 12px;box-sizing:border-box;font-size:12px;color:${MUTED};white-space:nowrap;overflow:hidden"></div></div>`;
  const script = `
const frames = ${JSON.stringify(data)};
const dark = ${dark ? "true" : "false"};
const W = ${size.width}, H = ${size.height};
const ctx = document.getElementById('c').getContext('2d', { willReadFrequently: true });
const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
(async () => {
  const imgs = await Promise.all(frames.map((f) => load(f.src)));
  ctx.fillStyle = dark ? '#000' : '#fff'; ctx.fillRect(0, 0, W, H);
  const last = imgs.length - 1;
  const grabs = [];
  imgs.forEach((img, i) => {
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
    const tc = tmp.getContext('2d', { willReadFrequently: true }); tc.drawImage(img, 0, 0, W, H);
    grabs.push(tc.getImageData(0, 0, W, H));
  });
  imgs.forEach((img, i) => {
    ctx.globalAlpha = i === last ? 1 : 0.28 + 0.5 * (i / Math.max(1, last));
    ctx.globalCompositeOperation = i === 0 ? 'source-over' : (dark ? 'lighten' : 'darken');
    ctx.drawImage(img, 0, 0, W, H);
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  // numbers: where did the picture change between this frame and the one before?
  const placed = [];
  grabs.forEach((g, i) => {
    if (i === 0) return;
    const p = grabs[i - 1].data, q = g.data;
    let sx = 0, sy = 0, w = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const k = (y * W + x) * 4;
      const d = Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]);
      if (d > 60) { sx += x * d; sy += y * d; w += d; }
    }
    if (w === 0) return;
    let cx = sx / w, cy = sy / w;
    for (const o of placed) if (Math.abs(o.x - cx) < 46 && Math.abs(o.y - cy) < 16) cy += 17;
    placed.push({ x: cx, y: cy });
    const label = 'f' + frames[i].frame;
    ctx.font = '600 12px Inter, sans-serif';
    const tw = ctx.measureText(label).width + 8;
    const lx = Math.min(W - tw - 2, Math.max(2, cx - tw / 2)), ly = Math.min(H - 18, Math.max(2, cy - 8));
    ctx.fillStyle = 'rgba(16,18,20,0.82)'; ctx.fillRect(lx, ly, tw, 16);
    ctx.strokeStyle = '#e8a838'; ctx.lineWidth = 1; ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, 15);
    ctx.fillStyle = '#ffd37a'; ctx.fillText(label, lx + 4, ly + 12);
  });
  document.getElementById('legend').textContent = frames.map((f) => 'f' + f.frame + ' ' + f.t.toFixed(2) + 's').join('   ');
  window.__ready = true;
})();`;
  return { body, script, height };
}

// ---- attention maps --------------------------------------------------------------------------

export interface AttentionCell {
  scene: string;
  label: string;
  /** Gray thumbnail, base64 of width*height bytes. */
  base: string;
  /** Heat, 0 to 255 per cell, base64. */
  heat: string;
  /** The focal element's rectangle as shares of the frame. */
  focus?: { x: number; y: number; w: number; h: number; name: string } | undefined;
  /** Share of this cell's motion that sits inside the focal rectangle, if there was motion. */
  focusShare?: number | undefined;
  peak: number;
}

export function attentionPage(
  cells: AttentionCell[],
  grid: { width: number; height: number },
  perRow = 5,
): { body: string; script: string; size: { width: number; height: number } } {
  const cw = 300;
  const ch = Math.round((cw * grid.height) / grid.width);
  const rows = Math.ceil(cells.length / perRow);
  const width = perRow * (cw + 10) + 10;
  const height = rows * (ch + 46) + 58;
  const body = `<div style="padding:12px 10px 0"><div style="font-size:17px;font-weight:700">Where the eye is pulled</div><div style="font-size:12px;color:${MUTED};margin:4px 0 10px">Each tile is one second. Warm colors are where the picture changed most. The dashed box is the scene's intended focal element. A tile with a warm spot outside it is a focal conflict.</div><canvas id="c" width="${width - 20}" height="${rows * (ch + 46)}"></canvas></div>`;
  const script = `
const cells = ${JSON.stringify(cells)};
const GW = ${grid.width}, GH = ${grid.height}, CW = ${cw}, CH = ${ch}, PER = ${perRow};
const ctx = document.getElementById('c').getContext('2d');
const dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ramp = (v) => { // black, deep red, orange, yellow, white
  const stops = [[0,[0,0,0]],[0.25,[120,10,10]],[0.5,[230,80,20]],[0.8,[255,210,60]],[1,[255,255,230]]];
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const a = stops[i-1], b = stops[i], t = (v - a[0]) / (b[0] - a[0]);
    return a[1].map((c, k) => Math.round(c + (b[1][k] - c) * t));
  }
  return stops[stops.length-1][1];
};
cells.forEach((cell, i) => {
  const ox = (i % PER) * (CW + 10), oy = Math.floor(i / PER) * (CH + 46) + 18;
  const img = ctx.createImageData(GW, GH);
  const base = dec(cell.base), heat = dec(cell.heat);
  for (let k = 0; k < GW * GH; k++) {
    const h = heat[k] / 255, g = base[k] * 0.45;
    const [r, gg, b] = ramp(Math.min(1, h * 1.4));
    const a = Math.min(1, h * 1.6);
    img.data[k*4] = g * (1 - a) + r * a; img.data[k*4+1] = g * (1 - a) + gg * a; img.data[k*4+2] = g * (1 - a) + b * a; img.data[k*4+3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = GW; tmp.height = GH; tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, ox, oy, CW, CH);
  ctx.fillStyle = '${MUTED}'; ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(cell.label, ox, oy - 5);
  if (cell.focus) {
    ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#7de3ff'; ctx.lineWidth = 2;
    ctx.strokeRect(ox + cell.focus.x * CW, oy + cell.focus.y * CH, cell.focus.w * CW, cell.focus.h * CH); ctx.restore();
  }
  const note = cell.peak < 0.02 ? 'still' : (cell.focusShare === undefined ? '' : Math.round(cell.focusShare * 100) + '% of motion on focus');
  ctx.fillStyle = (cell.focusShare !== undefined && cell.peak >= 0.02 && cell.focusShare < 0.25) ? '#ff8a6b' : '${MUTED}';
  ctx.font = '11px Inter, sans-serif'; ctx.fillText((cell.focus ? 'focus: ' + cell.focus.name + '   ' : '') + note, ox, oy + CH + 14);
});
window.__ready = true;`;
  return { body, script, size: { width, height } };
}

// ---- the whole film --------------------------------------------------------------------------

export interface TimelineInput {
  motion: MotionFilm;
  /** Text blocks with how long they need and how long they get. */
  readings: {
    scene: string;
    layer: string;
    words: number;
    from: number;
    to: number;
    need: number;
    arrive: number;
  }[];
  sfx: { t: number; kind: string }[];
  energyTarget?: EnergyTarget;
  /** The mix's loudness per second in dB, drawn against the picture's energy and the target. */
  loudness?: number[];
  findings: Finding[];
}

/** Scene bars, text on screen against reading time, voice, music, sound effects, cuts and the energy curve. */
export function timelineHtml(input: TimelineInput): {
  html: string;
  width: number;
  height: number;
} {
  const { motion } = input;
  const width = 1600;
  const left = 190;
  const right = 24;
  const plotW = width - left - right;
  const D = Math.max(0.1, motion.duration);
  const x = (t: number) => left + (t / D) * plotW;
  const parts: string[] = [];
  let y = 58;
  parts.push(
    `<text x="20" y="28" font-size="22" font-weight="700" fill="${TEXT}">${esc(motion.film)} timeline (${n(motion.duration, 1)} s, ${esc(motion.aspect)})</text>`,
  );
  parts.push(
    `<text x="20" y="46" font-size="12" fill="${MUTED}">Text rows: grey is time on screen, green is the time it needs to be read twice, red where it gets less. Orange diamonds are findings.</text>`,
  );

  const tickEvery = D > 40 ? 5 : D > 15 ? 2 : 1;
  const axis = (yy: number) => {
    for (let t = 0; t <= D + 1e-6; t += tickEvery) {
      parts.push(
        `<line x1="${n(x(t))}" x2="${n(x(t))}" y1="${yy}" y2="${yy + 8}" stroke="${MUTED}"/>`,
      );
      parts.push(
        `<text x="${n(x(t))}" y="${yy + 20}" font-size="10" fill="${MUTED}" text-anchor="middle">${t} s</text>`,
      );
    }
  };
  axis(y);
  y += 30;

  // scenes
  parts.push(
    `<text x="20" y="${y + 17}" font-size="12" font-weight="600" fill="${TEXT}">Scenes</text>`,
  );
  motion.scenes.forEach((s, i) => {
    parts.push(
      `<rect x="${n(x(s.start))}" y="${y}" width="${n(Math.max(2, x(s.end) - x(s.start)) - 1)}" height="26" rx="3" fill="${i % 2 ? "#243447" : "#2c3f55"}" stroke="#3a526d"/>`,
    );
    parts.push(
      `<text x="${n(x(s.start) + 6)}" y="${y + 17}" font-size="11" fill="${TEXT}">${esc(s.id)} ${n(s.duration, 1)}s</text>`,
    );
  });
  y += 32;
  parts.push(
    `<text x="20" y="${y + 12}" font-size="12" font-weight="600" fill="${TEXT}">Cuts</text>`,
  );
  for (const t of motion.transitions) {
    parts.push(
      `<rect x="${n(x(t.start))}" y="${y}" width="${n(Math.max(3, x(t.end) - x(t.start)))}" height="16" fill="#8a5fd1" opacity="0.8"/>`,
    );
    parts.push(
      `<text x="${n(x(t.start))}" y="${y + 28}" font-size="9" fill="#c8b0f0">${esc(t.type)}</text>`,
    );
  }
  for (const c of motion.cuts.filter((c) => c.kind === "cut")) {
    parts.push(
      `<line x1="${n(x(c.time))}" x2="${n(x(c.time))}" y1="${y - 2}" y2="${y + 18}" stroke="#ff6b9d" stroke-width="2"/>`,
    );
  }
  y += 40;

  // text blocks
  parts.push(
    `<text x="20" y="${y + 6}" font-size="12" font-weight="600" fill="${TEXT}">Text on screen</text>`,
  );
  y += 12;
  for (const r of input.readings) {
    parts.push(
      `<text x="${left - 8}" y="${y + 10}" font-size="10" fill="${MUTED}" text-anchor="end">${esc(r.layer)} (${r.words}w)</text>`,
    );
    parts.push(
      `<rect x="${n(x(r.from))}" y="${y}" width="${n(Math.max(2, x(r.to) - x(r.from)))}" height="13" rx="2" fill="#3b4148"/>`,
    );
    const hold = r.to - r.arrive;
    const readEnd = r.arrive + r.need;
    const bad = hold < r.need - 0.1;
    parts.push(
      `<rect x="${n(x(r.arrive))}" y="${y + 3}" width="${n(Math.max(2, x(Math.min(readEnd, Math.max(r.to, r.arrive + 0.05))) - x(r.arrive)))}" height="7" rx="2" fill="${bad ? "#e8503c" : "#2fbf8f"}"/>`,
    );
    y += 17;
  }
  y += 10;

  // voice
  const words = motion.markers.words;
  parts.push(
    `<text x="20" y="${y + 14}" font-size="12" font-weight="600" fill="${TEXT}">Voice</text>`,
  );
  words.forEach((w, i) => {
    const a = x(w.start);
    const b = x(w.end);
    parts.push(
      `<rect x="${n(a)}" y="${y + (i % 2) * 15}" width="${n(Math.max(2, b - a))}" height="13" rx="2" fill="#1f3a2e" stroke="#2fbf8f" stroke-width="0.6"/>`,
    );
    if (b - a > 22)
      parts.push(
        `<text x="${n(a + 2)}" y="${y + 10 + (i % 2) * 15}" font-size="8.5" fill="#9be3c6">${esc(w.text)}</text>`,
      );
  });
  y += 38;

  // music
  parts.push(
    `<text x="20" y="${y + 12}" font-size="12" font-weight="600" fill="${TEXT}">Music</text>`,
  );
  motion.markers.sections.forEach((s, i) => {
    parts.push(
      `<rect x="${n(x(s.start))}" y="${y}" width="${n(Math.max(2, x(s.end) - x(s.start)) - 1)}" height="18" fill="${["#3a3320", "#3a2c20", "#2a3a20", "#20343a"][i % 4]}" stroke="#555"/>`,
    );
    parts.push(
      `<text x="${n(x(s.start) + 4)}" y="${y + 13}" font-size="10" fill="#e8d9a8">${esc(s.name)}</text>`,
    );
  });
  for (const b of motion.markers.beats) {
    parts.push(
      `<line x1="${n(x(b))}" x2="${n(x(b))}" y1="${y + 20}" y2="${y + 28}" stroke="#e8a838" stroke-width="1"/>`,
    );
  }
  y += 40;

  // sound effects
  parts.push(
    `<text x="20" y="${y + 12}" font-size="12" font-weight="600" fill="${TEXT}">Sound effects</text>`,
  );
  const kinds = [...new Set(input.sfx.map((s) => s.kind))];
  for (const hit of input.sfx) {
    const row = kinds.indexOf(hit.kind);
    parts.push(
      `<circle cx="${n(x(hit.t))}" cy="${y + 6 + row * 10}" r="2.6" fill="${COLORS[row % COLORS.length]}"/>`,
    );
  }
  kinds.forEach((k, row) => {
    parts.push(
      `<text x="${left - 8}" y="${y + 9 + row * 10}" font-size="8.5" fill="${MUTED}" text-anchor="end">${esc(k)}</text>`,
    );
  });
  y += Math.max(30, kinds.length * 10 + 14);

  // energy
  parts.push(
    `<text x="20" y="${y + 12}" font-size="12" font-weight="600" fill="${TEXT}">Energy</text>`,
  );
  const fit = energyFit(motion, input.energyTarget);
  const eh = 70;
  const curves = pacingCurves(motion, input.energyTarget, input.loudness ?? []);
  parts.push(
    `<rect x="${left}" y="${y}" width="${plotW}" height="${eh}" fill="${PANEL}" stroke="${GRID}"/>`,
  );
  const measured = fit?.measured ?? [];
  if (fit && measured.length > 0) {
    const bin = D / fit.bins;
    const line = (values: number[], color: string, dash = "") =>
      `<path d="${values.map((v, i) => `${i === 0 ? "M" : "L"}${n(x((i + 0.5) * bin))},${n(y + eh - 6 - v * (eh - 12))}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
    parts.push(line(fit.target, "#e8a838", "6 4"));
    parts.push(line(measured, "#56b4e9"));
    const loud = curves?.loudness ?? [];
    if (loud.length > 0) parts.push(line(loud, "#7bd88f"));
    const feltDistance = curves ? ` (picture and sound ${curves.distance.toFixed(2)})` : "";
    parts.push(
      `<text x="${left + plotW - 4}" y="${y + 12}" font-size="10" fill="${MUTED}" text-anchor="end">blue: picture energy${loud.length > 0 ? "   green: loudness" : ""}   amber: genre target   distance ${fit.distance.toFixed(2)}${loud.length > 0 ? feltDistance : ""}</text>`,
    );
  } else if (measured.length === 0) {
    parts.push(
      `<text x="${left + 8}" y="${y + 20}" font-size="10" fill="${MUTED}">no target energy curve</text>`,
    );
  }
  y += eh + 16;

  // findings
  const marks = input.findings.filter((f) => f.timeSec !== undefined);
  if (marks.length > 0) {
    parts.push(
      `<text x="20" y="${y + 12}" font-size="12" font-weight="600" fill="${TEXT}">Findings</text>`,
    );
    marks.forEach((f, i) => {
      const cx = x(f.timeSec as number);
      const color =
        f.severity === "error" ? "#ff5a4d" : f.severity === "warning" ? "#ffb347" : "#7a8590";
      parts.push(`<path d="M${n(cx)},${y} l5,6 l-5,6 l-5,-6 z" fill="${color}"/>`);
      parts.push(
        `<text x="${n(cx + 8)}" y="${y + 10 + (i % 3) * 11}" font-size="9" fill="${color}">${esc(f.rule)}</text>`,
      );
    });
    y += 48;
  }
  const height = y + 12;
  return {
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`,
    width,
    height,
  };
}

import type { MotionFilm, MotionLayer, MotionScene } from "@marketingagent/compiler";
import { safeZones } from "@marketingagent/scenes";
import {
  contrastRatio,
  type FrameStack,
  frameAt,
  type Image,
  lumaOf,
  luminance,
  parseHex,
} from "./frames.js";
import { type Finding, round } from "./types.js";

/**
 * Rules that need the rendered picture: black and frozen frames, flicker, the real contrast of
 * text against the pixels behind it, clipped text, platform safe zones, gradient banding, subpixel
 * shimmer and logos that are too small. They read decoded frames and the motion data, so they are
 * plain functions that tests can feed synthetic pictures.
 */

export const PIXEL_RULES = [
  "black-frame",
  "frozen-frame",
  "flicker",
  "low-contrast",
  "clipped-text",
  "unsafe-zone",
  "banding",
  "shimmer",
  "logo-too-small",
] as const;

export const PIXEL_LIMITS = {
  /** Mean luma under which a flat frame is black. */
  blackLuma: 0.025,
  flatStd: 0.006,
  blackSec: 0.4,
  /** Mean absolute difference between frames under which they are the same picture. */
  frozenDiff: 0.0004,
  flickerAmplitude: 0.012,
  flickerAlternations: 5,
  flickerWindow: 8,
  contrastWarn: 4.5,
  contrastError: 2.6,
  zoneDensityWarn: 0.04,
  zoneDensityError: 0.1,
  bandingScore: 0.25,
  shimmerPx: 0.15,
  logoShare: 0.09,
  logoErrorShare: 0.05,
} as const;

// ---- over time -------------------------------------------------------------------------------

export interface TemporalSeries {
  /** Frame rate of the decoded video. */
  fps: number;
  mean: number[];
  std: number[];
  /** Mean absolute change from the frame before, 0 to 1 (0 for the first frame). */
  diff: number[];
}

export function temporalSeries(stack: FrameStack, fps: number): TemporalSeries {
  const size = stack.width * stack.height;
  const mean: number[] = [];
  const std: number[] = [];
  const diff: number[] = [];
  for (let f = 0; f < stack.count; f += 1) {
    const base = f * size;
    let sum = 0;
    let sq = 0;
    let change = 0;
    for (let i = 0; i < size; i += 1) {
      const v = (stack.data[base + i] as number) / 255;
      sum += v;
      sq += v * v;
      if (f > 0) change += Math.abs(v - (stack.data[base - size + i] as number) / 255);
    }
    const m = sum / size;
    mean.push(m);
    std.push(Math.sqrt(Math.max(0, sq / size - m * m)));
    diff.push(f > 0 ? change / size : 0);
  }
  return { fps, mean, std, diff };
}

export interface TemporalContext {
  motion: MotionFilm;
  /** Longest stillness the genre allows, seconds. */
  deadAirSeconds: number;
}

const sceneAt = (motion: MotionFilm, t: number): MotionScene | undefined =>
  motion.scenes.find((s) => t >= s.start && t < s.end) ?? motion.scenes[motion.scenes.length - 1];

const filmFrame = (motion: MotionFilm, t: number) => Math.round(t * motion.masterFps);

function runsOf(flags: boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  flags.forEach((on, i) => {
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  });
  if (start >= 0) runs.push([start, flags.length]);
  return runs;
}

export function lintTemporal(series: TemporalSeries, ctx: TemporalContext): Finding[] {
  const out: Finding[] = [];
  const L = PIXEL_LIMITS;
  const { motion } = ctx;
  const sec = (i: number) => i / series.fps;
  const where = (t: number) => ({
    scene: sceneAt(motion, t)?.id,
    frame: filmFrame(motion, t),
    timeSec: round(t),
  });

  // black frames: a flat, dark picture that lasts. The very first and last moments may be black.
  const black = series.mean.map((m, i) => m < L.blackLuma && (series.std[i] as number) < L.flatStd);
  for (const [a, b] of runsOf(black)) {
    const from = sec(a);
    const to = sec(b);
    const length = to - from;
    const edge = (from < 0.25 && length < 0.6) || (to > motion.duration - 0.05 && length < 0.6);
    if (length < L.blackSec || edge) continue;
    const w = where(from);
    out.push({
      rule: "black-frame",
      source: "pixel",
      severity: length > 1 ? "error" : "warning",
      ...w,
      message: `The picture is black from ${from.toFixed(2)} s to ${to.toFixed(2)} s (${length.toFixed(1)} s, scene "${w.scene}"). A viewer reads that as a broken video.`,
      fix: 'Put the scene\'s first element on screen from its first frame (an earlier "in.at"), check that no background layer is hidden, and remove empty scenes.',
    });
  }

  // frozen frames: the same picture for longer than the genre's stillness allowance.
  const allowed = Math.max(3, ctx.deadAirSeconds + 1);
  const frozen = series.diff.map((d, i) => i > 0 && d < L.frozenDiff);
  for (const [a, b] of runsOf(frozen)) {
    const from = sec(a - 1);
    const to = sec(b);
    const length = to - from;
    if (length <= allowed) continue;
    const w = where(from);
    const scene = sceneAt(motion, from);
    if (scene?.hold) continue;
    out.push({
      rule: "frozen-frame",
      source: "pixel",
      severity: length > allowed * 1.6 ? "error" : "warning",
      ...w,
      message: `The picture does not change at all from ${from.toFixed(2)} s to ${to.toFixed(2)} s (${length.toFixed(1)} s, scene "${w.scene}"). It looks frozen.`,
      fix: 'Add motion or a new element in the stillness, shorten the scene, add a slow camera push ("camera"), or mark it as a deliberate beat with "hold": true.',
    });
  }

  // flicker: the whole picture getting lighter and darker again and again.
  const d = series.mean.map((m, i) => (i === 0 ? 0 : m - (series.mean[i - 1] as number)));
  const win = L.flickerWindow;
  const flicker = new Array<boolean>(series.mean.length).fill(false);
  for (let i = 1; i + win <= d.length; i += 1) {
    let alternations = 0;
    for (let k = i + 1; k < i + win; k += 1) {
      const a = d[k - 1] as number;
      const b = d[k] as number;
      if (Math.abs(a) > L.flickerAmplitude && Math.abs(b) > L.flickerAmplitude && a * b < 0) {
        alternations += 1;
      }
    }
    if (alternations >= L.flickerAlternations)
      for (let k = i; k < i + win; k += 1) flicker[k] = true;
  }
  for (const [a, b] of runsOf(flicker)) {
    const w = where(sec(a));
    const swing = Math.max(...series.mean.slice(a, b)) - Math.min(...series.mean.slice(a, b));
    out.push({
      rule: "flicker",
      source: "pixel",
      severity: swing > 0.15 ? "error" : "warning",
      ...w,
      message: `The brightness of the whole picture oscillates between ${sec(a).toFixed(2)} s and ${sec(b).toFixed(2)} s in scene "${w.scene}" (swing ${Math.round(swing * 100)} percent of the range). Flashing like this is uncomfortable and can be unsafe.`,
      fix: "Remove the rapid on and off opacity or color animation, or slow it below three changes a second. Use one smooth ease instead of repeated tweens.",
    });
  }
  return out;
}

// ---- stills ----------------------------------------------------------------------------------

export interface StillSample {
  scene: MotionScene;
  /** Scene-local time of the frame. */
  at: number;
  image: Image;
}

/** When a layer is fully in and not yet leaving, scene-local seconds. */
export function settledWindow(layer: MotionLayer): [number, number] {
  const ins = layer.animations.filter((a) => a.slot === "in");
  const outs = layer.animations.filter((a) => a.slot === "out");
  const from = Math.max(layer.from, ...ins.map((a) => a.finish), 0);
  const to = Math.min(layer.to, ...outs.map((a) => a.at));
  return [from, to];
}

const isText = (l: MotionLayer) => l.text !== undefined && !l.background;

/**
 * Picks the moments to photograph: for each scene, the times at which the most text layers are
 * settled, covering every text layer with at most three frames.
 */
export function stillTimes(scene: MotionScene): number[] {
  const texts = scene.layers.filter(isText);
  const uncovered = new Set(texts.map((l) => l.id));
  const times: number[] = [];
  for (let round_ = 0; round_ < 3 && uncovered.size > 0; round_ += 1) {
    let best: { t: number; covers: string[] } | undefined;
    for (const layer of texts) {
      if (!uncovered.has(layer.id)) continue;
      const [from, to] = settledWindow(layer);
      if (to - from < 0.1) continue;
      const t = Math.min(to - 0.05, from + 0.05 + Math.min(0.4, (to - from) / 2));
      const covers = texts
        .filter((o) => {
          const [a, b] = settledWindow(o);
          return uncovered.has(o.id) && a <= t && t < b;
        })
        .map((o) => o.id);
      if (!best || covers.length > best.covers.length) best = { t, covers };
    }
    if (!best) break;
    times.push(Number(best.t.toFixed(3)));
    for (const id of best.covers) uncovered.delete(id);
  }
  if (times.length === 0) {
    const settle = Math.max(0.1, scene.duration * 0.6);
    times.push(Number(Math.min(scene.duration - 0.05, settle).toFixed(3)));
  }
  return times;
}

export interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function regionOf(
  rect: { x: number; y: number; w: number; h: number },
  image: Image,
  motion: MotionFilm,
  margin: number,
): Region {
  const s = image.width / motion.canvas.width;
  return {
    x0: Math.max(0, Math.floor((rect.x - margin) * s)),
    y0: Math.max(0, Math.floor((rect.y - margin) * s)),
    x1: Math.min(image.width, Math.ceil((rect.x + rect.w + margin) * s)),
    y1: Math.min(image.height, Math.ceil((rect.y + rect.h + margin) * s)),
  };
}

function pixel(image: Image, x: number, y: number): [number, number, number] {
  const i = (y * image.width + x) * 3;
  return [image.data[i] as number, image.data[i + 1] as number, image.data[i + 2] as number];
}

export interface ContrastResult {
  ratio: number;
  /** Share of the region that looks like the text color. 0 means the text is not there. */
  glyphShare: number;
  backgroundLuminance: number;
}

/**
 * The contrast of text against the pixels actually behind it. The text color is known, so pixels
 * near it are the glyphs and the rest are the background; the worst case is taken over the lighter
 * and darker ends of that background, so a busy picture cannot hide behind its average.
 */
export function textContrast(
  image: Image,
  region: Region,
  color: [number, number, number],
): ContrastResult {
  const fgLum = luminance(...color);
  const near = (x: number, y: number) => {
    const [r, g, b] = pixel(image, x, y);
    return Math.hypot(r - color[0], g - color[1], b - color[2]) < 40;
  };
  const step = Math.max(
    1,
    Math.floor(Math.sqrt(((region.x1 - region.x0) * (region.y1 - region.y0)) / 40000)),
  );
  const glyphs: [number, number][] = [];
  let total = 0;
  for (let y = region.y0; y < region.y1; y += step) {
    for (let x = region.x0; x < region.x1; x += step) {
      total += 1;
      if (near(x, y)) glyphs.push([x, y]);
    }
  }
  if (total === 0) return { ratio: 21, glyphShare: 0, backgroundLuminance: 0 };
  const share = glyphs.length / total;
  // Most of the region looks like the text itself: the words are lost in a background of their own color.
  if (share > 0.6) return { ratio: 1.2, glyphShare: share, backgroundLuminance: fgLum };
  // What is directly around the letters: from a glyph pixel look outward along four rays and keep,
  // on each, the pixel farthest from the text color. That is the surface the words are set on (the
  // pill, the card, the gradient), not the neighbouring stroke or the antialiased edge, and it does
  // not matter how much of the layer's box is something else.
  const back: number[] = [];
  const stride = Math.max(1, Math.floor(glyphs.length / 1500));
  const reach = Math.max(10, Math.round(image.width / 60));
  for (let g = 0; g < glyphs.length; g += stride) {
    const [gx, gy] = glyphs[g] as [number, number];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      let best = -1;
      let bestLum = 0;
      for (let d = 2; d <= reach; d += 1) {
        const x = gx + dx * d;
        const y = gy + dy * d;
        if (x < 0 || y < 0 || x >= image.width || y >= image.height) break;
        const [r, gg, b] = pixel(image, x, y);
        const dist = Math.hypot(r - color[0], gg - color[1], b - color[2]);
        if (dist > best) {
          best = dist;
          bestLum = luminance(r, gg, b);
        }
      }
      if (best > 40) back.push(bestLum);
    }
  }
  if (back.length < 8) {
    // No letters were found to look out from: the text is not in this region (a camera moved it).
    return { ratio: 21, glyphShare: share, backgroundLuminance: 0 };
  }
  back.sort((a, b) => a - b);
  const q = (p: number) => back[Math.min(back.length - 1, Math.floor(p * back.length))] ?? 0;
  // The 25th and 75th percentile: a busy picture cannot hide behind its average, and one underline
  // or strike through the words does not decide the result.
  const ratio = Math.min(contrastRatio(fgLum, q(0.25)), contrastRatio(fgLum, q(0.75)));
  return { ratio, glyphShare: share, backgroundLuminance: q(0.5) };
}

export interface StillContext {
  motion: MotionFilm;
  /** Platforms whose interface zones to keep clear, for 9:16. */
  platforms?: string[] | undefined;
  /** Whether the pack's finishing grain will hide banding in a master. */
  grainHidesBanding?: boolean | undefined;
}

/** The picture's overall ground: the median color of a sparse sample of the whole frame. */
function groundOf(image: Image): [number, number, number] {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const step = Math.max(1, Math.floor(Math.sqrt((image.width * image.height) / 20000)));
  for (let y = 0; y < image.height; y += step) {
    for (let x = 0; x < image.width; x += step) {
      const [pr, pg, pb] = pixel(image, x, y);
      r.push(pr);
      g.push(pg);
      b.push(pb);
    }
  }
  const mid = (v: number[]) => v.sort((p, q) => p - q)[Math.floor(v.length / 2)] as number;
  return [mid(r), mid(g), mid(b)];
}

export interface StillMeasurements {
  contrast: { scene: string; layer: string; frame: number; ratio: number }[];
}

export function lintStills(
  samples: StillSample[],
  ctx: StillContext,
): { findings: Finding[]; measurements: StillMeasurements } {
  const out: Finding[] = [];
  const measurements: StillMeasurements = { contrast: [] };
  const { motion } = ctx;
  const L = PIXEL_LIMITS;
  const shortSide = Math.min(motion.canvas.width, motion.canvas.height);
  const reported = new Set<string>();
  const once = (key: string) => {
    if (reported.has(key)) return false;
    reported.add(key);
    return true;
  };
  for (const sample of samples) {
    const { scene, at, image } = sample;
    const frame = filmFrame(motion, scene.start + at);
    const s = image.width / motion.canvas.width;
    for (const layer of scene.layers) {
      if (!isText(layer) || !layer.text) continue;
      const [from, to] = settledWindow(layer);
      if (!(from <= at && at < to)) continue;
      const rgb = parseHex(layer.text.color);
      if (!rgb) continue;

      // real contrast
      const margin = Math.max(6, motion.canvas.width * 0.03);
      const result = textContrast(image, regionOf(layer.ink, image, motion, margin), rgb);
      const large = layer.text.sizePx >= shortSide * 0.045;
      const need = large ? 3 : L.contrastWarn;
      if (result.glyphShare > 0.002) {
        measurements.contrast.push({
          scene: scene.id,
          layer: layer.id,
          frame,
          ratio: round(result.ratio, 2),
        });
      }
      if (result.ratio < need && once(`contrast:${scene.id}:${layer.id}`)) {
        out.push({
          rule: "low-contrast",
          source: "pixel",
          severity: result.ratio < L.contrastError ? "error" : "warning",
          scene: scene.id,
          layer: layer.id,
          frame,
          timeSec: round(scene.start + at),
          message: `"${layer.id}" in scene "${scene.id}" has a contrast of ${result.ratio.toFixed(1)}:1 against the pixels actually behind it (frame ${frame}); text needs ${need}:1.`,
          fix: `Make "${layer.id}" lighter or darker (use the "ink" color on the ground), or put a solid shape behind it, or move it off the busy part of the picture.`,
          details: { ratio: round(result.ratio, 2), need },
        });
      }

      // clipped text: the layer reaches past the picture, or glyph pixels touch the frame edge
      const ink = layer.ink;
      const beyond = [
        ink.x < -1 ? "left" : "",
        ink.y < -1 ? "top" : "",
        ink.x + ink.w > motion.canvas.width + 1 ? "right" : "",
        ink.y + ink.h > motion.canvas.height + 1 ? "bottom" : "",
      ].filter(Boolean);
      // Glyph colored pixels on the very edge of the frame, with more of them just inside: a stroke
      // that runs out of the picture. Camera moves can carry text there, so the whole border is read.
      let touching = 0;
      const ground = groundOf(image);
      // Only text that can reach the edge is worth reading the border for: it sits near the edge, or
      // the camera pans or zooms hard enough to carry it there. A dotted ground or a divider line
      // of the same color is not a clipped word.
      const margin15 = 0.15;
      const nearEdge =
        ink.x < motion.canvas.width * margin15 ||
        ink.y < motion.canvas.height * margin15 ||
        ink.x + ink.w > motion.canvas.width * (1 - margin15) ||
        ink.y + ink.h > motion.canvas.height * (1 - margin15);
      const start = scene.cameraStart;
      const panned =
        scene.camera.some((m) => Math.abs(m.x ?? 0) > 0.02 || Math.abs(m.y ?? 0) > 0.02) ||
        (start !== undefined &&
          (Math.abs(start.x ?? 0) > 0.02 ||
            Math.abs(start.y ?? 0) > 0.02 ||
            (start.zoom ?? 1) > 1.15)) ||
        scene.camera.some((m) => (m.zoom ?? 1) > 1.15);
      const separable =
        (nearEdge || panned) &&
        Math.hypot(rgb[0] - ground[0], rgb[1] - ground[1], rgb[2] - ground[2]) > 80;
      const edge = Math.max(1, Math.round(1.5 * s));
      const inward = Math.max(4, Math.round(5 * s));
      const near = (x: number, y: number) => {
        const [r, g, b] = pixel(image, x, y);
        return Math.hypot(r - rgb[0], g - rgb[1], b - rgb[2]) < 40;
      };
      // A stroke ends within a few dozen pixels; a panel or a ground of the same color does not.
      const stroke = Math.round(60 * s);
      const ends = (x: number, y: number, dx: number, dy: number) => {
        // Background shows somewhere along the stroke length (the next letter may start soon after).
        for (let d = inward * 2; d <= stroke; d += 4) {
          const x2 = x + dx * d;
          const y2 = y + dy * d;
          if (x2 < 0 || y2 < 0 || x2 >= image.width || y2 >= image.height) return false;
          if (!near(x2, y2)) return true;
        }
        return false;
      };
      // Without a camera move the letters stay inside their own box: a cream tick or a divider on
      // the frame edge far from the words is not a clipped word.
      const pad = 0.04 * motion.canvas.width * s;
      const xFrom = panned ? 0 : ink.x * s - pad;
      const xTo = panned ? image.width : (ink.x + ink.w) * s + pad;
      const yFrom = panned ? 0 : ink.y * s - pad;
      const yTo = panned ? image.height : (ink.y + ink.h) * s + pad;
      for (
        let y = Math.max(0, Math.floor(yFrom));
        separable && y < Math.min(image.height, yTo);
        y += 1
      ) {
        for (const x of [edge - 1, image.width - edge]) {
          const dx = x < image.width / 2 ? 1 : -1;
          if (near(x, y) && near(x + dx * inward, y) && ends(x, y, dx, 0)) touching += 1;
        }
      }
      for (
        let x = Math.max(0, Math.floor(xFrom));
        separable && x < Math.min(image.width, xTo);
        x += 1
      ) {
        for (const y of [edge - 1, image.height - edge]) {
          const dy = y < image.height / 2 ? 1 : -1;
          if (near(x, y) && near(x, y + dy * inward) && ends(x, y, 0, dy)) touching += 1;
        }
      }
      if ((beyond.length > 0 || touching >= 8) && once(`clip:${scene.id}:${layer.id}`)) {
        const sides = beyond.length > 0 ? beyond.join(" and ") : "frame edge";
        out.push({
          rule: "clipped-text",
          source: "pixel",
          severity: "error",
          scene: scene.id,
          layer: layer.id,
          frame,
          timeSec: round(scene.start + at),
          message: `"${layer.id}" in scene "${scene.id}" is cut off at the ${sides} (frame ${frame}): part of the words are outside the picture.`,
          fix: `Give "${layer.id}" fewer columns or a smaller "scale" so it fits inside the safe area, keep "layout.frame" at "action", or shorten the text.`,
          details: { sides: beyond, edgePixels: touching },
        });
      }
    }

    // platform safe zones (9:16 only): visual content under the apps' own interface
    if (motion.aspect === "9:16" && ctx.platforms && ctx.platforms.length > 0) {
      const data = safeZones();
      const luma = lumaOf(image);
      const hits: { platform: string; zone: string; density: number }[] = [];
      for (const platform of ctx.platforms) {
        for (const zone of data.platforms[platform]?.zones ?? []) {
          const sx = image.width / data.canvas.width;
          const sy = image.height / data.canvas.height;
          const x0 = Math.max(1, Math.round(zone.x * sx));
          const y0 = Math.max(1, Math.round(zone.y * sy));
          const x1 = Math.min(image.width - 1, Math.round((zone.x + zone.w) * sx));
          const y1 = Math.min(image.height - 1, Math.round((zone.y + zone.h) * sy));
          let edges = 0;
          let n = 0;
          for (let y = y0; y < y1; y += 2) {
            for (let x = x0; x < x1; x += 2) {
              const i = y * image.width + x;
              const g =
                Math.abs((luma[i + 1] as number) - (luma[i - 1] as number)) +
                Math.abs((luma[i + image.width] as number) - (luma[i - image.width] as number));
              n += 1;
              if (g > 0.25) edges += 1;
            }
          }
          const density = n > 0 ? edges / n : 0;
          if (density > L.zoneDensityWarn) {
            hits.push({
              platform: data.platforms[platform]?.name ?? platform,
              zone: zone.label,
              density,
            });
          }
        }
      }
      if (hits.length > 0 && once(`zone:${scene.id}`)) {
        const worst = Math.max(...hits.map((h) => h.density));
        const culprit = scene.layers
          .filter((l) => !l.background && !l.fixed)
          .find((l) => {
            const k = data.canvas.width / motion.canvas.width;
            return ctx.platforms?.some((p) =>
              data.platforms[p]?.zones.some(
                (zn) =>
                  l.ink.x * k < zn.x + zn.w &&
                  (l.ink.x + l.ink.w) * k > zn.x &&
                  l.ink.y * k < zn.y + zn.h &&
                  (l.ink.y + l.ink.h) * k > zn.y,
              ),
            );
          });
        const names = [...new Set(hits.map((h) => `${h.platform} ${h.zone}`))];
        out.push({
          rule: "unsafe-zone",
          source: "pixel",
          severity: worst > L.zoneDensityError ? "error" : "warning",
          scene: scene.id,
          layer: culprit?.id,
          frame,
          timeSec: round(scene.start + at),
          message: `Content sits under ${names.slice(0, 3).join("; ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""} in scene "${scene.id}" (frame ${frame}, up to ${Math.round(worst * 100)} percent of an area has detail).`,
          fix: 'Keep text and the focal element inside the social frame: "layout": { "frame": "social" } for 9:16, away from the right edge and the bottom caption area.',
        });
      }
    }

    // banding: long runs of one pixel value stepping by one level
    const band = bandingScore(image);
    if (band.score >= L.bandingScore && band.meanLuma < 0.5 && once(`band:${scene.id}`)) {
      out.push({
        rule: "banding",
        source: "pixel",
        severity: ctx.grainHidesBanding ? "info" : "warning",
        scene: scene.id,
        frame,
        timeSec: round(scene.start + at),
        message: `A smooth gradient in scene "${scene.id}" shows visible bands (${Math.round(band.score * 100)} percent of sampled lines, frame ${frame}).${ctx.grainHidesBanding ? " The master finishing pass adds grain, which hides this." : ""}`,
        fix: "Add film grain (style.overrides.finish.grain, 0.03 or more), shorten the gradient's range, or let the master finishing pass run (it adds grain).",
        details: { score: round(band.score, 2) },
      });
    }
  }
  return { findings: out, measurements };
}

/**
 * How banded a picture is: the share of sampled lines that contain a staircase of at least six
 * long runs of one value that each differ from the last by exactly one level, the signature of a
 * smooth gradient quantized to 8 bits.
 */
export function bandingScore(image: Image): { score: number; meanLuma: number } {
  const luma = lumaOf(image);
  const y8 = new Uint8Array(luma.length);
  let sum = 0;
  for (let i = 0; i < luma.length; i += 1) {
    y8[i] = Math.round((luma[i] as number) * 255);
    sum += luma[i] as number;
  }
  const minRun = Math.max(8, Math.round(image.width / 80));
  const stairs = (read: (k: number) => number, length: number): boolean => {
    let steps = 0;
    let direction = 0;
    let runValue = read(0);
    let runLength = 1;
    let previous: { value: number; ok: boolean } | undefined;
    const close = () => {
      const ok = runLength >= minRun;
      if (previous && ok && previous.ok) {
        const delta = runValue - previous.value;
        if (Math.abs(delta) === 1 && (direction === 0 || delta === direction)) {
          direction = delta;
          steps += 1;
        } else if (Math.abs(delta) !== 1) {
          steps = 0;
          direction = 0;
        }
      } else if (!ok) {
        steps = 0;
        direction = 0;
      }
      previous = { value: runValue, ok };
    };
    for (let k = 1; k < length; k += 1) {
      const v = read(k);
      if (v === runValue) runLength += 1;
      else {
        close();
        runValue = v;
        runLength = 1;
      }
      if (steps >= 6) return true;
    }
    close();
    return steps >= 6;
  };
  let banded = 0;
  let sampled = 0;
  const rowStep = Math.max(4, Math.round(image.height / 60));
  for (let y = 0; y < image.height; y += rowStep) {
    sampled += 1;
    if (stairs((x) => y8[y * image.width + x] as number, image.width)) banded += 1;
  }
  let bandedCols = 0;
  let sampledCols = 0;
  const colStep = Math.max(4, Math.round(image.width / 60));
  for (let x = 0; x < image.width; x += colStep) {
    sampledCols += 1;
    if (stairs((y) => y8[y * image.width + x] as number, image.height)) bandedCols += 1;
  }
  return {
    score: Math.max(banded / Math.max(1, sampled), bandedCols / Math.max(1, sampledCols)),
    meanLuma: sum / luma.length,
  };
}

// ---- shimmer ---------------------------------------------------------------------------------

/**
 * Subpixel shimmer: text that drifts slowly should move smoothly, but when each frame snaps the
 * glyphs to whole pixels the picture crawls. The centroid of the ink in a region is followed
 * across consecutive frames; what is left after fitting a smooth curve is the shimmer, in pixels.
 */
export function shimmerResidual(
  stack: FrameStack,
  indices: number[],
  region: Region,
  color?: [number, number, number],
): { rms: number; drift: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const index of indices) {
    const image = frameAt(stack, index);
    const luma = lumaOf(image);
    const values: number[] = [];
    for (let y = region.y0; y < region.y1; y += 1) {
      for (let x = region.x0; x < region.x1; x += 1)
        values.push(luma[y * image.width + x] as number);
    }
    const sorted = [...values].sort((a, b) => a - b);
    const bg = sorted[Math.floor(sorted.length / 2)] ?? 0;
    let w = 0;
    let cx = 0;
    let cy = 0;
    for (let y = region.y0; y < region.y1; y += 1) {
      for (let x = region.x0; x < region.x1; x += 1) {
        let v: number;
        if (color && image.channels === 3) {
          // Follow the letters, not the ground behind them: weight by closeness to the text color.
          const i = (y * image.width + x) * 3;
          const dist = Math.hypot(
            (image.data[i] as number) - color[0],
            (image.data[i + 1] as number) - color[1],
            (image.data[i + 2] as number) - color[2],
          );
          v = Math.max(0, 1 - dist / 90);
        } else {
          v = Math.abs((luma[y * image.width + x] as number) - bg);
        }
        if (v < 0.08) continue;
        w += v;
        cx += v * x;
        cy += v * y;
      }
    }
    if (w < 1) return { rms: 0, drift: 0 };
    xs.push(cx / w);
    ys.push(cy / w);
  }
  const fit = (series: number[]) => {
    // least squares quadratic, solved by the normal equations
    const n = series.length;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let t0 = 0;
    let t1 = 0;
    let t2 = 0;
    series.forEach((v, i) => {
      const x = i - (n - 1) / 2;
      s0 += 1;
      s1 += x;
      s2 += x * x;
      s3 += x ** 3;
      s4 += x ** 4;
      t0 += v;
      t1 += x * v;
      t2 += x * x * v;
    });
    const m = [
      [s0, s1, s2, t0],
      [s1, s2, s3, t1],
      [s2, s3, s4, t2],
    ] as number[][];
    for (let c = 0; c < 3; c += 1) {
      const pivot = (m[c] as number[])[c] as number;
      if (Math.abs(pivot) < 1e-12) return { residual: 0, span: 0 };
      for (let r = 0; r < 3; r += 1) {
        if (r === c) continue;
        const factor = ((m[r] as number[])[c] as number) / pivot;
        for (let k = c; k < 4; k += 1) {
          (m[r] as number[])[k] =
            ((m[r] as number[])[k] as number) - factor * ((m[c] as number[])[k] as number);
        }
      }
    }
    const a = ((m[0] as number[])[3] as number) / ((m[0] as number[])[0] as number);
    const b = ((m[1] as number[])[3] as number) / ((m[1] as number[])[1] as number);
    const c2 = ((m[2] as number[])[3] as number) / ((m[2] as number[])[2] as number);
    let sq = 0;
    series.forEach((v, i) => {
      const x = i - (n - 1) / 2;
      sq += (v - (a + b * x + c2 * x * x)) ** 2;
    });
    return { residual: Math.sqrt(sq / n), span: Math.abs(b) * n };
  };
  const fx = fit(xs);
  const fy = fit(ys);
  return { rms: Math.max(fx.residual, fy.residual), drift: Math.max(fx.span, fy.span) };
}

export function shimmerFinding(
  scene: MotionScene,
  layer: MotionLayer,
  at: number,
  motion: MotionFilm,
  rms: number,
  drift: number,
  imageWidth = 960,
): Finding | undefined {
  // The limit is in pixels of a 960 wide picture, so a smaller preview judges the same way.
  const scale = imageWidth / 960;
  const limit = PIXEL_LIMITS.shimmerPx * scale;
  if (rms < limit || drift > 12 * scale) return undefined;
  const frame = filmFrame(motion, scene.start + at);
  return {
    rule: "shimmer",
    source: "pixel",
    // A crawl of about a pixel is plain to see; a fraction of one is a note to fix when you can.
    severity: rms > 1.0 * scale ? "error" : "warning",
    scene: scene.id,
    layer: layer.id,
    frame,
    timeSec: round(scene.start + at),
    message: `"${layer.id}" in scene "${scene.id}" shimmers while it drifts slowly (frame ${frame}): its edges jitter by ${(rms / scale).toFixed(2)} px around a smooth path.`,
    fix: 'Hold it still, or move it faster with an ease. A slow scale or drift of text crawls on whole pixels; if the camera push is the cause, lower style.overrides.motion.camera.pushIn or use a scene "camera" move that pans instead of zooming.',
    details: { rmsPx: round(rms / scale, 3) },
  };
}

// ---- logos -----------------------------------------------------------------------------------

export function lintLogos(motion: MotionFilm): Finding[] {
  const out: Finding[] = [];
  const shortSide = Math.min(motion.canvas.width, motion.canvas.height);
  for (const scene of motion.scenes) {
    for (const layer of scene.layers) {
      if (layer.component !== "logo") continue;
      const size = Math.sqrt(layer.ink.w * layer.ink.h) / shortSide;
      if (size >= PIXEL_LIMITS.logoShare) continue;
      const at = Math.min(scene.duration - 0.05, Math.max(layer.from, 0) + 0.8);
      out.push({
        rule: "logo-too-small",
        source: "pixel",
        severity: size < PIXEL_LIMITS.logoErrorShare ? "error" : "warning",
        scene: scene.id,
        layer: layer.id,
        frame: filmFrame(motion, scene.start + at),
        timeSec: round(scene.start + at),
        message: `The logo "${layer.id}" in scene "${scene.id}" is ${Math.round(layer.ink.w)} x ${Math.round(layer.ink.h)} px, ${Math.round(size * 100)} percent of the short side. It will not read on a phone.`,
        fix: `Give "${layer.id}" more grid cells with "layout.box" (at least ${Math.ceil(PIXEL_LIMITS.logoShare * 100)} percent of the short side) or a larger "scale".`,
      });
    }
  }
  return out;
}

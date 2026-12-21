import type { PlanAnimation, PlanLayer } from "@marketingagent/motion";
import { parseRuns, tokenize } from "@marketingagent/scenes";
import type { Layer, Scene, StylePack } from "@marketingagent/schema";
import { finishTime } from "./defaults.js";
import type { LayerInfo } from "./types.js";

/**
 * Two techniques a senior motion designer applies without being asked, set per pack in
 * `motion.json` under `techniques` (R1). The third, text protection, is drawn by the text
 * component itself.
 *
 *  - Lead and follow. When two hero elements (a headline and a badge, a device and its title)
 *    start their entrances together, the eye follows neither. The smaller one waits `follow`
 *    seconds after the bigger one starts. It moves authored times, so a scene can turn it off
 *    with `"choreography": { "follow": false }`.
 *  - Emphasis beat. Once a line has landed, its **accent** words swell to `accentBeat` and settle,
 *    a beat after the line settles, so the eye lands on the word the line is about.
 */

export interface TechniqueHint {
  /** Lead and follow: the new start of the entrance, and the layer it follows. */
  follow?: { at: number; leader: string } | undefined;
  /** Emphasis beat: when the accent words swell, which words, and how far. */
  accent?: { at: number; duration: number; only: number[]; scale: number } | undefined;
  /** Breath: when the lead element swells while the scene would otherwise hold still. */
  breath?: { at: number[]; duration: number; scale: number } | undefined;
}

export interface TechniqueInput {
  scene: Scene;
  authored: readonly Layer[];
  infos: readonly LayerInfo[];
  plans: readonly PlanLayer[];
  /** Scene-local seconds. */
  duration: number;
  style: StylePack;
  canvas: { width: number; height: number };
}

/** Entrances that are a quiet reveal rather than a big move: they never fight for the eye. */
const QUIET: ReadonlySet<string> = new Set([
  "rise",
  "fade",
  "type",
  "wipe",
  "reveal",
  "count",
  "draw",
  "highlight",
]);
const MEDIA: ReadonlySet<string> = new Set([
  "device",
  "demo",
  "image",
  "chart",
  "diagram",
  "code",
  "logo",
  "math",
]);
/** Starts closer than this are "together" (the critic's focal-conflict window). */
const TOGETHER = 0.1;
const ACCENT_DURATION = 0.45;
/** A line that stands longer than this after landing gets its accent in the middle of the wait. */
const LONG_HOLD = 3;
const LETTER = /[\p{L}\p{N}]/u;

/** The most accent words a beat may lift: more than three and nothing stands out. */
const ACCENT_MAX_WORDS = 3;
/** Breath: seconds of stillness before the first swell, between swells, kept free at the end, and the length of one. */
const BREATH_FIRST = 1.4;
const BREATH_EVERY = 2;
const BREATH_TAIL = 1.2;
const BREATH_DURATION = 0.6;

/** A hero element, by the same test the critic's focal-conflict rule uses. */
export function isHeroInfo(info: LayerInfo, canvas: { width: number; height: number }): boolean {
  if (info.background || info.fixed) return false;
  if (info.focus) return true;
  if (info.text) {
    const big = info.text.role === "display" || info.text.role === "headline";
    return big && info.text.sizePx >= 0.06 * Math.min(canvas.width, canvas.height);
  }
  const share = (info.ink.w * info.ink.h) / (canvas.width * canvas.height);
  return MEDIA.has(info.component) && share >= 0.06;
}

/** Indexes of the words a viewer reads as the accent, in the order the renderer emits words. */
export function accentWords(text: string): { only: number[]; total: number } {
  let runs: ReturnType<typeof parseRuns>;
  try {
    runs = parseRuns(text);
  } catch {
    return { only: [], total: 0 };
  }
  const words = tokenize(runs).flat();
  const only: number[] = [];
  words.forEach((word, i) => {
    // Punctuation that touches a marked word ("**week**,") does not unmark it.
    const chars = Array.from(word.text);
    const unmarked = chars.some((ch, j) => LETTER.test(ch) && !word.flags[j]);
    if (!unmarked && word.flags.some(Boolean)) only.push(i);
  });
  return { only, total: words.length };
}

export function applyTechniques(input: TechniqueInput): Map<string, TechniqueHint> {
  const out = new Map<string, TechniqueHint>();
  const t = input.style.motion.techniques;
  const setting = input.scene.choreography;
  if (setting?.order === "off") return out;
  const infoOf = new Map(input.infos.map((i) => [i.id, i]));
  const planOf = new Map(input.plans.map((p) => [p.id, p]));
  const hint = (id: string): TechniqueHint => {
    const found = out.get(id) ?? {};
    out.set(id, found);
    return found;
  };
  const finish = (id: string, anim: PlanAnimation) =>
    finishTime(anim, anim.unit === "block" ? 1 : (infoOf.get(id)?.counts[anim.unit] ?? 1));

  // ---- lead and follow -------------------------------------------------------------------------
  if (t.follow > 0 && setting?.follow !== false) {
    const heroes = input.authored
      .filter((layer) => !layer.hidden && !layer.parent)
      .map((layer) => {
        const info = infoOf.get(layer.id);
        const entry = planOf.get(layer.id)?.in;
        if (!info || !entry || QUIET.has(entry.preset)) return undefined;
        if (!isHeroInfo(info, input.canvas)) return undefined;
        return {
          id: layer.id,
          at: entry.at,
          end: finish(layer.id, entry),
          area: info.ink.w * info.ink.h,
        };
      })
      .filter((h): h is NonNullable<typeof h> => h !== undefined)
      // The leader is the one that starts first, and of two that start together, the bigger one.
      .sort((a, b) => a.at - b.at || b.area - a.area || a.id.localeCompare(b.id));
    let leader = heroes[0];
    for (const h of heroes.slice(1)) {
      if (!leader) break;
      if (Math.abs(h.at - leader.at) <= TOGETHER) {
        const at = Math.round((leader.at + t.follow) * 1000) / 1000;
        const length = h.end - h.at;
        // Never push an entrance past the point where it could no longer be read.
        if (at + length <= input.duration - 0.5) {
          hint(h.id).follow = { at, leader: leader.id };
          leader = { ...h, at, end: at + length };
          continue;
        }
      }
      leader = h;
    }
  }

  // ---- emphasis beat ---------------------------------------------------------------------------
  if (t.accentBeat > 1) {
    for (const layer of input.authored) {
      if (layer.hidden || (layer.component !== "title" && layer.component !== "text")) continue;
      if ((layer.during ?? []).some((a) => a.preset === "highlight")) continue;
      const info = infoOf.get(layer.id);
      const plan = planOf.get(layer.id);
      // The authored text: the layer info holds it with the markup already taken out.
      const value = (layer.props as { text?: unknown }).text;
      if (!info?.text || !plan?.in || typeof value !== "string" || value.includes("{n}")) continue;
      const { only, total } = accentWords(value);
      if (only.length === 0 || only.length > ACCENT_MAX_WORDS || only.length >= total) continue;
      const followed = out.get(layer.id)?.follow;
      const shift = followed ? followed.at - plan.in.at : 0;
      const landed = finish(layer.id, plan.in) + shift;
      const until = plan.out ? plan.out.at : input.duration;
      // A short hold takes the accent as soon as the line lands. A long one saves it, so it arrives
      // as a second beat while the line would otherwise just sit there.
      const wait =
        until - landed > LONG_HOLD
          ? (until - landed) * 0.4
          : Math.min(0.25, input.style.motion.hold.beat * 0.5);
      const at = Math.round((landed + wait) * 1000) / 1000;
      if (at + ACCENT_DURATION + 0.3 > until) continue;
      hint(layer.id).accent = { at, duration: ACCENT_DURATION, only, scale: t.accentBeat };
    }
  }
  // ---- breath ----------------------------------------------------------------------------------
  const breath = input.style.motion.craft.breath;
  if (breath > 1 && setting?.breath !== false) {
    let busyUntil = 0;
    for (const plan of input.plans) {
      const info = infoOf.get(plan.id);
      if (!info || info.background || info.fixed) continue;
      if (plan.in) busyUntil = Math.max(busyUntil, finish(plan.id, plan.in));
      for (const a of plan.during ?? []) {
        if (a.preset === "idle" || a.preset === "shader" || a.preset === "scene3d") continue;
        busyUntil = Math.max(busyUntil, a.at + a.duration);
      }
    }
    // The lead: the biggest line of text that is still on screen when the stillness starts.
    const lead = input.authored
      .filter((layer) => !layer.hidden && !layer.parent)
      .map((layer) => ({ layer, info: infoOf.get(layer.id), plan: planOf.get(layer.id) }))
      .filter(
        (c) =>
          c.info?.text &&
          c.plan?.in &&
          (c.layer.component === "title" || c.layer.component === "text") &&
          !(c.layer.during ?? []).length &&
          (!c.plan.out || c.plan.out.at > busyUntil + BREATH_FIRST),
      )
      .sort((a, b) => (b.info?.text?.sizePx ?? 0) - (a.info?.text?.sizePx ?? 0))[0];
    if (lead) {
      const until = (lead.plan?.out ? lead.plan.out.at : input.duration) - BREATH_TAIL;
      const at: number[] = [];
      for (let t = busyUntil + BREATH_FIRST; t <= until; t += BREATH_EVERY) {
        at.push(Math.round(t * 1000) / 1000);
      }
      // A scene that does not hold still for a full beat needs no help.
      if (at.length > 0 && busyUntil + BREATH_EVERY < input.duration - BREATH_TAIL) {
        hint(lead.layer.id).breath = { at, duration: BREATH_DURATION, scale: breath };
      }
    }
  }
  return out;
}

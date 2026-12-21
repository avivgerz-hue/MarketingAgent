import type { CompiledFilm, MotionFilm, MotionLayer } from "@marketingagent/compiler";
import { accentWords } from "@marketingagent/compiler";
import { type Finding, round } from "./types.js";

/**
 * Rules about what a film says and how it is put together, read from the compiled film: how many
 * words are on screen, whether there is a hook and a call to action, how many fonts and colors it
 * uses, orphan words, transitions that disagree, scenes that are too short, scene content that
 * collides with the captions, and the same line shown again in scene after scene to fill time.
 */

export interface StructureOptions {
  /** The genre's hook window in seconds. */
  hookWindowSeconds?: number | undefined;
  /** Whether this genre needs a call to action (product launch, app demo, vertical short). */
  needsCta?: boolean | undefined;
  /** Whether this film is in a genre that has no spoken or written hook (a logo sting). */
  hookOptional?: boolean | undefined;
  /**
   * The shortest scene the genre's own beats allow, when that is under the usual minimum: a
   * comedy beat of silence before the punchline is half a second by design.
   */
  minSceneSeconds?: number | undefined;
  /** A genre watched in a feed, where the first picture decides whether anyone stays. */
  feedHook?: boolean | undefined;
}

export const STRUCTURE_RULES = [
  "wall-of-text",
  "scene-too-short",
  "missing-cta",
  "no-hook",
  "too-many-fonts",
  "too-many-colors",
  "orphan-word",
  "transition-speed-mismatch",
  "caption-collision",
  "repeated-copy",
  "accent-overload",
  "text-over-media",
  "opens-on-words",
] as const;

export const STRUCTURE_LIMITS = {
  /** Words visible at once above which a scene is a wall of text. */
  wallWarn: 22,
  wallError: 30,
  /** One text layer above which it is a paragraph. */
  paragraphWords: 20,
  minSceneSec: 1.2,
  /** Display, text and one accent face. A fourth is an error, a third is worth a look. */
  maxFonts: 2,
  /** Hex colors written into layers that are not part of the pack's palette. */
  looseColorsWarn: 3,
  looseColorsError: 5,
  transitionRatioWarn: 2,
  transitionRatioError: 3,
  hookStartSec: 0.4,
  /** A line in this many scenes is padding, not emphasis. */
  repeatError: 3,
  /** Lines shorter than this many words (a number, a label) may repeat. */
  repeatMinWords: 3,
  /** Accent words in one line before the accent stops pointing at anything. */
  accentMaxWords: 3,
  /** Share of a text block that may overlap a picture before it needs protection. */
  overMediaShare: 0.15,
} as const;

/** Text as a viewer reads it: no markup, no punctuation, one case. */
export function normalizeCopy(text: string): string {
  return text
    .replace(/\*\*|__|[*_`]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CTA_WORDS =
  /\b(get|try|start|download|join|sign\s?up|signup|visit|learn|watch|subscribe|install|buy|book|order|shop|follow|scan|tap|click|register|claim|build|make|use|see|read|explore|free)\b|(?:https?:\/\/|www\.)|\.(?:com|io|app|dev|ai|co|org|net)\b|@\w+/i;

const fmt = (t: number) => `${t.toFixed(2)} s`;

function visibleWordsAt(layers: MotionLayer[], t: number): { words: number; ids: string[] } {
  let words = 0;
  const ids: string[] = [];
  for (const layer of layers) {
    if (layer.background || layer.fixed || layer.readWords === 0) continue;
    if (layer.from <= t && t < layer.to) {
      words += layer.readWords;
      ids.push(layer.id);
    }
  }
  return { words, ids };
}

export function lintStructure(
  film: CompiledFilm,
  motion: MotionFilm,
  options: StructureOptions = {},
): Finding[] {
  const out: Finding[] = [];
  const fps = motion.masterFps;
  const frame = (t: number) => Math.round(t * fps);
  const L = STRUCTURE_LIMITS;

  // opens-on-words --------------------------------------------------------------------------
  const opening = film.video.scenes[0];
  const WORDS_ONLY = new Set(["background", "text", "title", "list", "shape"]);
  if (
    options.feedHook &&
    opening?.layers?.length &&
    opening.layers.every((l) => WORDS_ONLY.has(l.component))
  ) {
    out.push({
      rule: "opens-on-words",
      source: "structure",
      severity: "info",
      scene: opening.id,
      timeSec: 0,
      message: `The film opens on words alone. In a feed, a picture that is already happening stops more thumbs than a sentence.`,
      fix: "Open on something in motion: a chat-story, notification-pile, search-hook, comment-reply or reaction-shot template, a character, a demo or footage.",
    });
  }

  // wall-of-text ----------------------------------------------------------------------------
  for (const scene of motion.scenes) {
    const points = new Set<number>([0.05, scene.duration - 0.05]);
    for (const layer of scene.layers) {
      points.add(layer.from + 0.05);
      for (const a of layer.animations) points.add(a.finish + 0.01);
    }
    let worst = { words: 0, ids: [] as string[], t: 0 };
    for (const t of points) {
      if (t < 0 || t >= scene.duration) continue;
      const v = visibleWordsAt(scene.layers, t);
      if (v.words > worst.words) worst = { ...v, t };
    }
    const big = scene.layers.find((l) => l.readWords > L.paragraphWords);
    if (worst.words > L.wallWarn || big) {
      const words = Math.max(worst.words, big?.readWords ?? 0);
      out.push({
        rule: "wall-of-text",
        source: "structure",
        severity: words > L.wallError ? "error" : "warning",
        scene: scene.id,
        layer: big?.id ?? worst.ids[0],
        frame: frame(scene.start + worst.t),
        timeSec: round(scene.start + worst.t),
        message: `Scene "${scene.id}" shows ${words} words at once${big ? ` ("${big.id}" alone has ${big.readWords})` : ""}. A video is not a slide: nobody reads a paragraph in ${fmt(scene.duration)}.`,
        fix: "Cut to one idea per scene and at most 12 words on screen. Move the rest into the voice, or split the scene in two.",
        details: { words },
      });
    }
  }

  // scene-too-short -------------------------------------------------------------------------
  const minScene = Math.min(L.minSceneSec, options.minSceneSeconds ?? L.minSceneSec);
  const short = motion.scenes.map((s) => s.duration < minScene - 1e-6);
  motion.scenes.forEach((scene, i) => {
    if (!short[i]) return;
    // A deliberate rapid-cut run: three or more short scenes in a row.
    let run = 1;
    for (let k = i - 1; k >= 0 && short[k]; k -= 1) run += 1;
    for (let k = i + 1; k < short.length && short[k]; k += 1) run += 1;
    if (run >= 3) return;
    out.push({
      rule: "scene-too-short",
      source: "structure",
      severity: scene.duration < 0.7 ? "error" : "warning",
      scene: scene.id,
      frame: frame(scene.start),
      timeSec: round(scene.start),
      message: `Scene "${scene.id}" lasts ${fmt(scene.duration)}, under the ${minScene} s minimum. The viewer has no time to take it in.`,
      fix: "Lengthen it to 1.2 s or more, merge it into the scene before, or make a run of at least three short scenes with one consistent rhythm.",
    });
  });

  // missing-cta -----------------------------------------------------------------------------
  const lastTwo = motion.scenes.filter(
    (sc, i, all) => i >= all.length - 2 || sc.end > motion.duration * 0.75,
  );
  const cardWords = lastTwo.flatMap((s) =>
    (film.video.scenes.find((v) => v.id === s.id)?.layers ?? []).flatMap((l) =>
      l.component === "card"
        ? [l.props.headline, l.props.button, l.props.url, l.props.text].filter(
            (w): w is string => typeof w === "string",
          )
        : [],
    ),
  );
  const words = [
    ...lastTwo.flatMap((s) => s.layers.filter((l) => l.text).map((l) => l.text?.value ?? "")),
    ...cardWords,
  ];
  const template = film.video.scenes[film.video.scenes.length - 1]?.template ?? "";
  const hasCta =
    /cta|follow|outro|end-card|closing/.test(template) || words.some((w) => CTA_WORDS.test(w));
  const wantsCta = options.needsCta ?? false;
  if (!hasCta && wantsCta) {
    const last = motion.scenes[motion.scenes.length - 1];
    out.push({
      rule: "missing-cta",
      source: "structure",
      severity: "error",
      scene: last?.id,
      frame: frame(motion.duration - 0.5),
      timeSec: round(motion.duration - 0.5),
      message: `The film ends on scene "${last?.id}" without a call to action. The last scenes say: ${words.length > 0 ? words.map((w) => `"${w}"`).join(", ") : "nothing"}.`,
      fix: 'End with one clear thing to do and where: use the "cta-end-card" template (or "follow-card" for a vertical short), with a verb and a URL or handle.',
    });
  }

  // no-hook ---------------------------------------------------------------------------------
  const first = motion.scenes[0];
  if (first && !options.hookOptional) {
    const window = options.hookWindowSeconds ?? 2.5;
    const firstText = first.layers.find((l) => l.readWords > 0 && !l.fixed && !l.background);
    // A 3D scene is redrawn from the clock (camera moves, shake), so it is motion from frame 0
    // even though it fills the frame like a background.
    const moves = first.layers
      .filter((l) => l.component === "scene3d" || (!l.background && !l.fixed))
      .flatMap((l) => l.animations.filter((a) => !a.ambient).flatMap((a) => a.starts));
    const firstMove = moves.length > 0 ? Math.min(...moves) : Number.POSITIVE_INFINITY;
    const textLands = first.layers
      .filter((l) => l.readWords > 0 && !l.fixed)
      .map((l) =>
        Math.max(l.from, ...l.animations.filter((a) => a.slot === "in").map((a) => a.finish)),
      );
    // A film that opens on a character has its hook in the performance, not in words on screen:
    // the character is the hook the moment it is on screen.
    const performers = first.layers.filter((l) => l.component === "character").map((l) => l.from);
    const lands = [...textLands, ...performers];
    const hookAt = lands.length > 0 ? Math.min(...lands) : Number.POSITIVE_INFINITY;
    if (firstMove > L.hookStartSec + 1e-6) {
      out.push({
        rule: "no-hook",
        source: "structure",
        severity: firstMove > 1 ? "error" : "warning",
        scene: first.id,
        layer: firstText?.id,
        frame: 0,
        timeSec: 0,
        message: `Nothing moves in the opening scene "${first.id}" until ${Number.isFinite(firstMove) ? fmt(firstMove) : "the end"}. Motion has to begin within ${L.hookStartSec} s of the first frame.`,
        fix: 'Start the first entrance at 0 to 0.3 s ("in.at"), and cut any intro silence or empty frame before it.',
      });
    } else if (hookAt > window) {
      out.push({
        rule: "no-hook",
        source: "structure",
        severity: hookAt > window * 1.6 ? "error" : "warning",
        scene: first.id,
        layer: firstText?.id,
        frame: frame(hookAt),
        timeSec: round(hookAt),
        message: `The hook is not complete until ${Number.isFinite(hookAt) ? fmt(hookAt) : "never"} in scene "${first.id}". This genre needs it within ${window} s.`,
        fix: "Open on the promise or the problem in six words or fewer, arriving in the first second. Move everything else after it.",
      });
    }
  }

  // too-many-fonts --------------------------------------------------------------------------
  const families = new Map<string, string>();
  let layerOfFont: string | undefined;
  for (const scene of film.scenes) {
    for (const font of scene.fonts) {
      if (/mono|code|katex/i.test(font.family)) continue;
      if (!families.has(font.family)) {
        families.set(font.family, scene.id);
        if (families.size === L.maxFonts + 1) {
          layerOfFont = scene.layers.find((l) => l.text && l.text.sizePx > 0)?.id;
        }
      }
    }
  }
  if (families.size > L.maxFonts) {
    const names = [...families.keys()];
    out.push({
      rule: "too-many-fonts",
      source: "structure",
      // A pack has three font slots by design (display, text, accent): three is a note, four an error.
      severity: families.size > 3 ? "error" : "info",
      scene: [...families.values()][L.maxFonts],
      layer: layerOfFont,
      frame: 0,
      message: `The film uses ${families.size} typefaces (${names.join(", ")}); the ${names[L.maxFonts]} appears first in scene "${[...families.values()][L.maxFonts]}". A film has one display and one text face; the rest is weight, size and case.`,
      fix: 'Remove "font" overrides until two families remain, or switch the pack\'s type with the style "mix".',
      details: { families: names },
    });
  }

  // too-many-colors -------------------------------------------------------------------------
  const palette = new Set(Object.values(film.style.colors).map((c) => String(c).toLowerCase()));
  const loose = new Map<string, string>();
  const looseLayer = new Map<string, string>();
  let currentLayer = "";
  const scan = (value: unknown, where: string, key = "") => {
    if (typeof value === "string") {
      if (/^#[0-9a-f]{6}$/i.test(value) && /color|fill|stroke|emphasis|tone|bg/i.test(key)) {
        const hex = value.toLowerCase();
        if (!palette.has(hex) && !loose.has(hex)) {
          loose.set(hex, where);
          looseLayer.set(hex, currentLayer);
        }
      }
    } else if (Array.isArray(value)) {
      for (const v of value) scan(v, where, key);
    } else if (typeof value === "object" && value) {
      for (const [k, v] of Object.entries(value)) scan(v, where, k);
    }
  };
  for (const scene of film.video.scenes) {
    for (const layer of scene.layers ?? []) {
      currentLayer = layer.id;
      scan(layer.props, scene.id);
    }
  }
  if (loose.size > L.looseColorsWarn) {
    out.push({
      rule: "too-many-colors",
      source: "structure",
      severity: loose.size > L.looseColorsError ? "error" : "warning",
      scene: [...loose.values()][L.looseColorsWarn],
      layer: looseLayer.get([...loose.keys()][L.looseColorsWarn] as string),
      frame: 0,
      message: `${loose.size} hex colors outside the ${film.style.name} palette are written into layers (${[...loose.keys()].slice(0, 6).join(", ")}); the ${L.looseColorsWarn + 1}th is in scene "${[...loose.values()][L.looseColorsWarn]}". A film has a ground, an ink, a muted tone and one accent.`,
      fix: 'Use the pack\'s color tokens ("ink", "muted", "accent") instead of hex values, or change the palette once in style.overrides.',
      details: { colors: [...loose.keys()] },
    });
  }

  // orphan-word -----------------------------------------------------------------------------
  for (const scene of motion.scenes) {
    for (const layer of scene.layers) {
      const lines = layer.text?.lines ?? [];
      if (lines.length < 2) continue;
      const last = lines[lines.length - 1];
      const widest = Math.max(...lines.map((l) => l.width));
      const lastWords = last?.text.trim().split(/\s+/).length;
      if (!last || lastWords !== 1) continue;
      const share = last.width / widest;
      if (share >= 0.3) continue;
      out.push({
        rule: "orphan-word",
        source: "structure",
        severity: share < 0.2 ? "error" : "warning",
        scene: scene.id,
        layer: layer.id,
        frame: frame(scene.start + layer.from),
        message: `"${layer.id}" in scene "${scene.id}" ends with the single word "${last.text}" alone on the last line (${Math.round(share * 100)} percent of the widest line).`,
        fix: 'Set "balance": true on the layer, widen its grid cells with "layout.at", or reword so the last line carries two or more words.',
      });
    }
  }

  // transition-speed-mismatch ---------------------------------------------------------------
  const spans = motion.transitions.map((t) => ({ ...t, seconds: t.end - t.start }));
  if (spans.length >= 2) {
    const slow = spans.reduce((a, b) => (b.seconds > a.seconds ? b : a));
    const fast = spans.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    const ratio = slow.seconds / Math.max(0.05, fast.seconds);
    if (ratio >= L.transitionRatioWarn) {
      out.push({
        rule: "transition-speed-mismatch",
        source: "structure",
        severity: ratio >= L.transitionRatioError ? "error" : "warning",
        scene: slow.to,
        frame: frame(slow.start),
        timeSec: round(slow.start),
        message: `Transitions run at very different speeds: ${fmt(fast.seconds)} into "${fast.to}" but ${fmt(slow.seconds)} into "${slow.to}" (${ratio.toFixed(1)} times). The film loses its rhythm.`,
        fix: `Give every transition the pack's length (${film.style.motion.transitionSec} s) or the same few lengths: set "duration" on "${slow.to}" to ${fmt(fast.seconds)} or lengthen the quick one.`,
      });
    }
  }

  // caption-collision -----------------------------------------------------------------------
  const captionLayers = film.captions?.layers ?? [];
  if (captionLayers.length > 0) {
    const unit = film.canvas.unit;
    let reported = 0;
    for (const scene of motion.scenes) {
      for (const layer of scene.layers) {
        if (layer.background || layer.fixed || layer.overlap) continue;
        for (const cap of captionLayers) {
          const from = Math.max(scene.start + layer.from, cap.from);
          const to = Math.min(scene.start + layer.to, cap.to);
          if (to - from < 0.2) continue;
          const w =
            Math.min(layer.ink.x + layer.ink.w, cap.ink.x + cap.ink.w) -
            Math.max(layer.ink.x, cap.ink.x);
          const h =
            Math.min(layer.ink.y + layer.ink.h, cap.ink.y + cap.ink.h) -
            Math.max(layer.ink.y, cap.ink.y);
          if (w <= 0 || h <= 0 || w * h < 4 * unit * unit) continue;
          if (reported >= 3) break;
          reported += 1;
          out.push({
            rule: "caption-collision",
            source: "structure",
            severity: "error",
            scene: scene.id,
            layer: layer.id,
            frame: frame(from),
            timeSec: round(from),
            message: `"${layer.id}" in scene "${scene.id}" sits in the caption band (overlap ${Math.round(w)} x ${Math.round(h)} px at ${fmt(from)}). The burned in captions will land on top of it.`,
            fix: 'Keep scene content out of rows 10 to 12 (rows 8 to 12 in 9:16): move "layout.box" up, or set captions.position to "upper".',
          });
          break;
        }
      }
    }
  }

  // repeated-copy ---------------------------------------------------------------------------
  // The same line in scene after scene is a film padded to length. A line that opens and closes
  // the film (a bookend, the loop of a vertical short) is a choice, so the first and last scenes
  // may echo each other once.
  const seen = new Map<
    string,
    { scenes: string[]; indexes: number[]; layer: string; text: string }
  >();
  motion.scenes.forEach((scene, index) => {
    const inScene = new Set<string>();
    for (const layer of scene.layers) {
      const value = layer.text?.value;
      if (!value || layer.background || layer.fixed) continue;
      // Small print (a source, a label, a caption) repeats by nature: the same source under two
      // charts is a credit, not padding.
      if (layer.text?.role === "label" || layer.text?.role === "caption") continue;
      const key = normalizeCopy(value);
      if (key.split(" ").length < L.repeatMinWords || inScene.has(key)) continue;
      inScene.add(key);
      const entry = seen.get(key) ?? { scenes: [], indexes: [], layer: layer.id, text: value };
      entry.scenes.push(scene.id);
      entry.indexes.push(index);
      seen.set(key, entry);
    }
  });
  const last = motion.scenes.length - 1;
  for (const entry of seen.values()) {
    const count = entry.scenes.length;
    if (count < 2) continue;
    const bookend = count === 2 && entry.indexes[0] === 0 && entry.indexes[1] === last;
    if (bookend) continue;
    const second = motion.scenes[entry.indexes[1] as number];
    out.push({
      rule: "repeated-copy",
      source: "structure",
      severity: count >= L.repeatError ? "error" : "warning",
      scene: entry.scenes[1],
      layer: entry.layer,
      frame: second ? frame(second.start) : 0,
      ...(second ? { timeSec: round(second.start) } : {}),
      message: `"${normalizeCopy(entry.text)}" is on screen in ${count} scenes (${entry.scenes.slice(0, 5).join(", ")}${count > 5 ? ", ..." : ""}). Repeating a line to fill time reads as padding, and the viewer stops reading.`,
      fix: "Give every scene its own line. If the content runs out, the film is shorter: plan it with the real number of points (`marketingagent genres plan <genre> <seconds> --items <beat>=<n>`).",
      details: { count, scenes: entry.scenes },
    });
  }

  // accent-overload ---------------------------------------------------------------------------
  // The accent color (and the emphasis beat that lifts it) points at the one word a line is about.
  // On more than three words, or on three or more that are half the line, it points at nothing.
  for (const scene of motion.scenes) {
    const authored = film.video.scenes.find((v) => v.id === scene.id)?.layers ?? [];
    for (const layer of scene.layers) {
      // The authored text, with its ** markers: the motion data holds it without them.
      const value = (authored.find((l) => l.id === layer.id)?.props as { text?: unknown })?.text;
      if (typeof value !== "string" || !layer.text || layer.background || layer.fixed) continue;
      const { only, total } = accentWords(value);
      if (only.length === 0 || total < 2) continue;
      const tooMany = only.length > L.accentMaxWords;
      // Two words of a four word line ("Find it. **Fix it.**") is a choice; three of six is not.
      const tooMuch = only.length >= 3 && only.length >= total / 2;
      if (!tooMany && !tooMuch) continue;
      out.push({
        rule: "accent-overload",
        source: "structure",
        severity: "warning",
        scene: scene.id,
        layer: layer.id,
        frame: frame(scene.start + layer.from),
        timeSec: round(scene.start + layer.from),
        message: `"${layer.id}" in scene "${scene.id}" puts the accent on ${only.length} of its ${total} words. An accent on everything is an accent on nothing.`,
        fix: "Mark the one to three words the line is about with **double asterisks**, and no more.",
        details: { accent: only.length, words: total },
      });
    }
  }

  // text-over-media -----------------------------------------------------------------------------
  // Text laid over a picture (a screenshot, a photo, a 3D scene) is readable only on the frames
  // where the picture happens to be calm, unless something protects it: a plate between them, or
  // the pack's text protection glow.
  // A 3D world is the setting the type is composed for, not a picture it competes with.
  const MEDIA = new Set(["image", "clip", "device", "demo", "illustration"]);
  const PLATES = new Set(["shape", "card", "callout"]);
  const protection = film.style.motion.techniques.protection;
  if (protection <= 0) {
    const area = (r: { w: number; h: number }) => Math.max(0, r.w) * Math.max(0, r.h);
    const meet = (a: MotionLayer["ink"], b: MotionLayer["ink"]) => ({
      x: Math.max(a.x, b.x),
      y: Math.max(a.y, b.y),
      w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
      h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
    });
    for (const scene of motion.scenes) {
      scene.layers.forEach((layer, index) => {
        if (!layer.text || layer.background || layer.fixed || layer.readWords === 0) return;
        const textArea = area(layer.ink);
        if (textArea === 0) return;
        const below = scene.layers.slice(0, index);
        const media = below.find((m) => {
          if (!MEDIA.has(m.component) || m.to <= layer.from || m.from >= layer.to) return false;
          return area(meet(m.ink, layer.ink)) / textArea > L.overMediaShare;
        });
        if (!media) return;
        // A plate drawn after the picture and under the text, covering the text, protects it.
        const plated = scene.layers
          .slice(scene.layers.indexOf(media) + 1, index)
          .some(
            (p) =>
              PLATES.has(p.component) &&
              area(meet(p.ink, layer.ink)) / textArea > 0.9 &&
              p.from <= layer.from &&
              p.to >= layer.to,
          );
        if (plated) return;
        out.push({
          rule: "text-over-media",
          source: "structure",
          severity: "warning",
          scene: scene.id,
          layer: layer.id,
          frame: frame(scene.start + layer.from),
          timeSec: round(scene.start + layer.from),
          message: `"${layer.id}" sits over the ${media.component} "${media.id}" in scene "${scene.id}" with nothing between them. It is readable only where the picture happens to be calm.`,
          fix: "Move the text off the picture, put a plate (a card or a shape) under it, or use a pack with text protection (`techniques.protection` in motion.json).",
          details: { media: media.id },
        });
      });
    }
  }
  return out;
}

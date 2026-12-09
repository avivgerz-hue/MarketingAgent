import type { Layer, Scene, VideoJson } from "@marketingagent/schema";
import { clone, quoted, refuse, round } from "./helpers.js";
import { findScene, isVoiced, movedAfter, plainTiming } from "./scenes.js";
import type { EditContext, EditEntry, EditPlan, Stale } from "./types.js";

const plan = (
  video: VideoJson,
  scope: EditPlan["scope"],
  stale: Stale[] = [],
  notes: string[] = [],
): EditPlan => ({ video, scope, stale, notes });

/** The words a request carries: quoted text, or what follows "to", "with", "as" or a colon. */
function wordsOf(raw: string): string | undefined {
  const q = quoted(raw);
  if (q) return q;
  const m = raw.match(/(?::|\b(?:to|with|as|says?|reads?)\b)\s+(.+?)\s*$/i);
  return m?.[1]?.replace(/^["“‘']|["”’'.]$/g, "").trim();
}

const CTA_KEYS = ["action", "cta", "button", "buttonText", "label"];
const TITLE_KEYS = ["headline", "title", "text", "line", "heading", "name"];
const CTA_TEMPLATE = /cta|end-card|outro|close|closing|sign-?up/;

function setTemplateText(
  scene: Scene,
  keys: string[],
  text: string,
  ctx: EditContext,
): string | undefined {
  const params = (scene.params ?? {}) as Record<string, unknown>;
  const templateId = scene.template as string;
  const present = keys.filter((k) => k in params);
  for (const key of [...present, ...keys.filter((k) => !(k in params))]) {
    const next = { ...params, [key]: text };
    if (ctx.templateAccepts(templateId, next)) {
      scene.params = next;
      return `params.${key}`;
    }
  }
  return undefined;
}

function textLayer(layers: Layer[] | undefined, pick: (l: Layer) => boolean): Layer | undefined {
  return layers?.find((l) => (l.component === "text" || l.component === "title") && pick(l));
}

function setCta(scene: Scene, text: string, ctx: EditContext): string | undefined {
  if (scene.template) return setTemplateText(scene, CTA_KEYS, text, ctx);
  const card = scene.layers?.find((l) => l.component === "card" && l.props.kind === "cta");
  if (card && card.component === "card") {
    card.props = { ...card.props, button: text };
    return `layer ${card.id} button`;
  }
  const named = textLayer(scene.layers, (l) => /cta|button|action/i.test(l.id));
  if (named && (named.component === "text" || named.component === "title")) {
    named.props = { ...named.props, text };
    return `layer ${named.id}`;
  }
  return undefined;
}

function ctaScene(video: VideoJson): Scene {
  for (let i = video.scenes.length - 1; i >= 0; i--) {
    const s = video.scenes[i] as Scene;
    if (s.template && CTA_TEMPLATE.test(s.template)) return s;
    if (s.layers?.some((l) => l.component === "card" && l.props.kind === "cta")) return s;
  }
  return video.scenes[video.scenes.length - 1] as Scene;
}

const DENY_KEYS = new Set([
  "id",
  "template",
  "component",
  "ref",
  "preset",
  "ease",
  "kind",
  "type",
  "pack",
  "src",
  "d",
  "scene",
  "layer",
  "key",
  "mood",
  "voice",
  "material",
  "style",
  "position",
  "role",
  "tone",
  "aspect",
  "provider",
  "font",
  "family",
  "icon",
  "sound",
  "target",
]);

/** Replaces text inside every string that is copy (not an id or a setting). Returns the count. */
function replaceDeep(
  node: unknown,
  from: string,
  to: string,
  key = "",
): { value: unknown; count: number } {
  if (typeof node === "string") {
    if (DENY_KEYS.has(key) || !node.includes(from)) return { value: node, count: 0 };
    return { value: node.split(from).join(to), count: node.split(from).length - 1 };
  }
  if (Array.isArray(node)) {
    let count = 0;
    const value = node.map((n) => {
      const r = replaceDeep(n, from, to, key);
      count += r.count;
      return r.value;
    });
    return { value, count };
  }
  if (node && typeof node === "object") {
    let count = 0;
    const value: Record<string, unknown> = {};
    for (const [k, n] of Object.entries(node)) {
      const r = replaceDeep(n, from, to, k);
      count += r.count;
      value[k] = r.value;
    }
    return { value, count };
  }
  return { value: node, count: 0 };
}

const REPLACE =
  /(?:replace|rename|change)\s+["“‘']?(.+?)["”’']?\s+(?:with|to|into)\s+["“‘']?(.+?)["”’']?\s*$/i;

const OPTIONAL_TEXT = [
  "sub",
  "subtitle",
  "subhead",
  "body",
  "eyebrow",
  "caption",
  "detail",
  "details",
  "note",
  "kicker",
  "tagline",
  "description",
  "support",
  "footnote",
];

export const COPY_ENTRIES: EditEntry[] = [
  {
    id: "cta",
    title: "New call to action",
    category: "copy",
    does: "Rewrites the button or action line of the closing scene (a cta template's action, a cta card's button, or a layer named cta).",
    examples: [
      "new CTA: Try it free",
      'change the call to action to "Start your trial"',
      "make the CTA say Get early access",
    ],
    patterns: [/\b(cta|call to action|call-to-action)\b/],
    accepts: (a) => wordsOf(a.raw) !== undefined,
    plan(video, args, ctx) {
      const text = wordsOf(args.raw) ?? refuse('Give the words: new CTA "Try it free".');
      const v = clone(video);
      const scene = ctaScene(v);
      const where = setCta(scene, text, ctx);
      if (!where)
        return refuse(
          `Scene ${scene.id} has no call to action I can find.`,
          "Use a cta-end-card template, a card with kind cta, or a layer whose id contains cta.",
        );
      return plan(v, [scene.id], isVoiced(v) ? [] : [], [`${scene.id} ${where} is now "${text}".`]);
    },
  },
  {
    id: "title-text",
    title: "Change the title",
    category: "copy",
    does: "Rewrites the headline of the first scene.",
    examples: [
      'change the title to "Meet Orbit"',
      "new headline: Plan less, do more",
      "make the title say Hello",
    ],
    patterns: [/\b(title|headline|heading|opening line)\b/],
    accepts: (a) =>
      wordsOf(a.raw) !== undefined &&
      !/\b(size|font|bigger|smaller|bolder|lighter|weight|bold)\b/.test(a.text),
    plan(video, args, ctx) {
      const text = wordsOf(args.raw) ?? refuse('Give the words: change the title to "Meet Orbit".');
      const v = clone(video);
      const scene = v.scenes[0] as Scene;
      let where: string | undefined;
      if (scene.template) where = setTemplateText(scene, TITLE_KEYS, text, ctx);
      else {
        const layer =
          textLayer(scene.layers, (l) => l.component === "title") ??
          textLayer(scene.layers, () => true);
        if (layer && (layer.component === "title" || layer.component === "text")) {
          layer.props = { ...layer.props, text };
          where = `layer ${layer.id}`;
        }
      }
      if (!where) return refuse(`Scene ${scene.id} has no title I can change.`);
      return plan(v, [scene.id], [], [`${scene.id} ${where} is now "${text}".`]);
    },
  },
  {
    id: "replace-text",
    title: "Replace words everywhere",
    category: "copy",
    does: 'Replaces one piece of copy with another across every scene, the voice lines and the title (not ids or settings). Say it in quotes: replace "Orbit" with "Nova".',
    examples: ['replace "Orbit" with "Nova"', "rename Orbit to Nova"],
    tryOn: ['replace "Streakly" with "Nova"', "rename Streakly to Nova"],
    patterns: [/\b(replace|rename)\b/, /\bchange\b.*["“‘'].+["”’'].*\bto\b/],
    accepts: (a) => REPLACE.test(a.raw),
    plan(video, args) {
      const m = args.raw.match(REPLACE);
      if (!m?.[1] || m[2] === undefined)
        return refuse('Say it as: replace "old words" with "new words".');
      const [, from, to] = m as unknown as [string, string, string];
      const v = clone(video);
      const touched: string[] = [];
      v.scenes = v.scenes.map((scene) => {
        const r = replaceDeep(scene, from, to);
        if (r.count > 0) touched.push(scene.id);
        return r.value as Scene;
      });
      const voiceHit = v.audio?.voice ? replaceDeep(v.audio.voice, from, to) : undefined;
      if (voiceHit && voiceHit.count > 0 && v.audio)
        v.audio.voice = voiceHit.value as NonNullable<VideoJson["audio"]>["voice"];
      if (v.meta.title?.includes(from)) v.meta.title = v.meta.title.split(from).join(to);
      const voiced = (voiceHit?.count ?? 0) > 0;
      if (touched.length === 0 && !voiced && !v.meta.title?.includes(to))
        return refuse(
          `"${from}" is not in this film's copy.`,
          "Check the spelling and the case: the match is exact.",
        );
      return plan(v, touched, voiced ? ["voice", "music", "sfx", "captions", "mix"] : [], [
        `"${from}" became "${to}" in ${touched.length} scene${touched.length === 1 ? "" : "s"}${voiced ? " and the voice lines: run voice and retime" : ""}.`,
      ]);
    },
  },
  {
    id: "less-text",
    title: "Less text",
    category: "copy",
    does: "Drops the optional supporting lines (sub, body, eyebrow, caption, tagline and the like) from template scenes where the template still validates, and small supporting text layers from hand built scenes. Headlines stay.",
    examples: ["less text", "use fewer words on screen", "cut the small print", "reduce the copy"],
    patterns: [
      /\b(less|fewer|reduce|cut|trim|drop|remove)\b.*\b(text|words|copy|writing|small print|supporting (lines|text)|subtitles? lines?|clutter)\b/,
    ],
    accepts: (a) => !/\b(second|seconds|sec|secs|music|voice|captions?|sound)\b/.test(a.text),
    plan(video, _a, ctx) {
      const v = clone(video);
      const changed: string[] = [];
      const removed: string[] = [];
      for (const scene of v.scenes) {
        if (scene.template) {
          let params = { ...((scene.params ?? {}) as Record<string, unknown>) };
          for (const key of OPTIONAL_TEXT) {
            if (!(key in params)) continue;
            const { [key]: _gone, ...rest } = params;
            if (ctx.templateAccepts(scene.template, rest)) {
              params = rest;
              removed.push(`${scene.id}.${key}`);
            }
          }
          if (Object.keys(params).length !== Object.keys(scene.params ?? {}).length) {
            scene.params = params;
            changed.push(scene.id);
          }
        } else if (scene.layers) {
          const small = (l: Layer) =>
            (l.component === "text" || l.component === "list") &&
            ((l.component === "text" &&
              ["body", "caption", "label", "subhead"].includes(String(l.props.role))) ||
              /sub|body|caption|eyebrow|kicker|footnote|note/i.test(l.id));
          const keepsHeadline = scene.layers.some(
            (l) => (l.component === "title" || l.component === "text") && !small(l),
          );
          if (keepsHeadline) {
            const before = scene.layers.length;
            const gone = scene.layers.filter(small);
            scene.layers = scene.layers.filter((l) => !small(l));
            if (scene.layers.length < before) {
              changed.push(scene.id);
              removed.push(...gone.map((l) => `${scene.id}/${l.id}`));
            }
          }
        }
      }
      if (changed.length === 0)
        return refuse(
          "There is no optional supporting text to cut: every scene is already just its headline.",
          "Rewrite the copy by hand, or say which scene to simplify.",
        );
      return plan(
        v,
        changed,
        [],
        [`Removed ${removed.join(", ")}. Run check: the hierarchy has fewer levels now.`],
      );
    },
  },
  {
    id: "remove-scene",
    title: "Remove a scene",
    category: "structure",
    does: "Removes one scene (named by id, or first or last) and closes the gap by moving later fixed start times up. It refuses when another scene's timing points at it, and when it would leave one scene.",
    examples: ["cut the intro", "remove the last scene", "delete scene 2", "drop the opener"],
    patterns: [
      /\b(cut|remove|delete|drop|skip|get rid of)\b.*\b(scene|intro|opener|opening|outro|ending|last|first|slide)\b/,
    ],
    accepts: (a) => !/\b(second|seconds|sec|secs)\b/.test(a.text),
    plan(video, args, ctx) {
      const v = clone(video);
      if (v.scenes.length < 2)
        return refuse("The film has one scene: there is nothing to cut it down to.");
      const scene = findScene(v, args.text);
      const index = v.scenes.findIndex((s) => s.id === scene.id);
      const refers = v.scenes.some(
        (s) =>
          s.id !== scene.id &&
          JSON.stringify([s.start, s.end, s.duration]).includes(`"scene":"${scene.id}"`),
      );
      if (refers)
        return refuse(
          `Another scene's timing refers to ${scene.id}.`,
          "Give that scene a plain start time first.",
        );
      const line = ctx.timeline(v);
      const at = line[index];
      const after = line[index + 1];
      // the next scene takes the place where this one started, so overlaps and transitions still fit
      const gap = at && after ? after.start - at.start : 0;
      v.scenes.splice(index, 1);
      for (const later of v.scenes.slice(index)) {
        if (typeof later.start === "number") later.start = round(Math.max(0, later.start - gap), 3);
        if (typeof later.end === "number" && plainTiming(later))
          later.end = round(Math.max(0, later.end - gap), 3);
      }
      // the scenes either side change how they enter and leave, and every later fixed start moves up
      const neighbours = [v.scenes[index - 1]?.id, v.scenes[index]?.id].filter((id): id is string =>
        Boolean(id),
      );
      return plan(
        v,
        [...neighbours, ...movedAfter(v, index - 1)],
        isVoiced(v) ? ["voice", "music", "sfx", "captions", "mix"] : ["music", "sfx", "mix"],
        [
          `Removed ${scene.id}${at ? ` (${round(at.duration, 1)} s)` : ""}. The film is shorter: run music and mix again (and voice and retime if it speaks).`,
        ],
      );
    },
  },
  {
    id: "poster",
    title: "Poster frame",
    category: "structure",
    does: "Sets the time of the poster and thumbnail frame.",
    examples: ["set the poster frame to 4 seconds", "use the frame at 6.5s as the thumbnail"],
    patterns: [/\b(poster|thumbnail|cover frame|still frame)\b/],
    accepts: (a) => /\d/.test(a.text),
    plan(video, args) {
      const n = Number(args.text.match(/(\d+(?:\.\d+)?)/)?.[1]);
      const v = clone(video);
      v.meta.poster = n;
      return plan(v, "none", []);
    },
  },
];

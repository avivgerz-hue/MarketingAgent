import { MIX_PARTS, type MixPart, type VideoJson } from "@marketingagent/schema";
import { clone, overrides, refuse, round } from "./helpers.js";
import type { EditContext, EditEntry, EditPlan, Stale } from "./types.js";

const plan = (
  video: VideoJson,
  scope: EditPlan["scope"],
  stale: Stale[] = [],
  notes: string[] = [],
): EditPlan => ({ video, scope, stale, notes });

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The pack a request names: an id, a name, or the words of one. */
export function resolvePack(
  text: string,
  ctx: EditContext,
): { id: string; name: string } | undefined {
  const words = norm(text);
  const padded = ` ${words} `;
  const scored = ctx.packs
    .map((p) => {
      const name = norm(p.name);
      const id = norm(p.id);
      let score = 0;
      if (padded.includes(` ${name} `) || padded.includes(` ${id} `)) score = 100 + name.length;
      else {
        const parts = new Set([...name.split(" "), ...id.split(" ")].filter((w) => w.length > 3));
        for (const w of parts) if (padded.includes(` ${w} `)) score += w.length;
      }
      return { pack: p, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return undefined;
  const [best, second] = scored as [(typeof scored)[number], (typeof scored)[number] | undefined];
  if (second && second.score === best.score) return undefined;
  return best.pack;
}

const PART_WORDS: Record<MixPart, RegExp> = {
  type: /\b(type|fonts?|typography|typeface|lettering)\b/,
  color: /\b(colou?rs?|palette)\b/,
  motion: /\b(motion|animation|movement)\b/,
  shape: /\b(shapes?|corners?|geometry)\b/,
  finish: /\b(finish|grade|grading|look)\b/,
  audio: /\b(sound|audio|music)\b/,
  caption: /\b(captions?|subtitles?)\b/,
};

function partIn(text: string): MixPart | undefined {
  return MIX_PARTS.find((p) => PART_WORDS[p].test(text));
}

const ASPECT_OF = { vertical: "9:16", square: "1:1", horizontal: "16:9" } as const;
const SIZE_OF = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 },
} as const;

function setAspects(video: VideoJson, aspects: (keyof typeof SIZE_OF)[]): void {
  video.meta.aspects = aspects;
  video.meta.size = { ...SIZE_OF[aspects[0] as keyof typeof SIZE_OF] };
}

export const STYLE_ENTRIES: EditEntry[] = [
  {
    id: "reset-style",
    title: "Undo my styling",
    category: "style",
    does: "Removes every style override and mix, so the film wears its pack exactly as designed.",
    examples: ["reset the style", "undo my styling", "back to the pack's own look"],
    patterns: [
      /\b(reset|clear|remove|undo)\b.*\b(style|styling|overrides|tweaks|look)\b|\bback to (the )?(pack|pack's|default|original|its own)\b.*\b(look|style)\b/,
    ],
    plan(video) {
      const v = clone(video);
      delete v.style.overrides;
      delete v.style.mix;
      return plan(v, "all", []);
    },
  },
  {
    id: "mix-part",
    title: "Take one part of another pack",
    category: "style",
    does: "Takes one part of the look (type, color, motion, shape, finish, audio, captions) from another pack and leaves the rest.",
    examples: [
      "use the type of editorial serif",
      "take the colors from retro synthwave",
      "motion from swiss minimal",
      "use the sound of terminal code",
    ],
    patterns: [
      /\b(use|take|borrow|steal|mix in|get)\b.*\b(type|fonts?|typography|colou?rs?|palette|motion|animation|shapes?|finish|grade|sound|audio|music|captions?)\b.*\b(of|from)\b/,
      /\b(type|fonts?|colou?rs?|palette|motion|shapes?|finish|audio|captions?)\b.*\bfrom\b/,
    ],
    accepts: (a, ctx) =>
      partIn(a.text) !== undefined &&
      resolvePack(a.text.replace(/^.*\b(?:of|from)\b/, ""), ctx) !== undefined,
    plan(video, args, ctx) {
      const part = partIn(args.text.replace(/\b(?:of|from)\b.*$/, "")) ?? partIn(args.text);
      const pack = resolvePack(args.text.replace(/^.*\b(?:of|from)\b/, ""), ctx);
      if (!part || !pack)
        return refuse("Say which part and which pack: use the type of editorial serif.");
      const v = clone(video);
      v.style.mix = { ...v.style.mix, [part]: pack.id };
      const stale: Stale[] = part === "audio" ? ["music", "sfx", "mix"] : [];
      return plan(
        v,
        part === "audio" || part === "caption" || part === "finish" ? "none" : "all",
        stale,
        [`${part} now comes from ${pack.name}.`],
      );
    },
  },
  {
    id: "switch-pack",
    title: "Switch to another style pack",
    category: "style",
    does: "Changes the pack. Pack specific overrides and mixes are dropped; a faster or bigger feel you asked for earlier carries over as a ratio. Sound settings that were the old pack's defaults follow the new pack.",
    examples: [
      "switch to Retro Synthwave",
      "change the style to swiss minimal",
      "restyle it as playful cartoon",
      "make it look like terminal code",
    ],
    patterns: [
      /\b(switch|change|swap|move|go|restyle|re-style|convert|turn)\b.*\b(to|into|as)\b/,
      /\b(use|try|apply)\b.*\b(style|pack|look|theme)\b/,
      /\b(make it|give it)\b.*\b(look|feel|style)\b.*\b(like|of)\b/,
      /\bin the style of\b/,
      /\b(style|pack|look|theme)\b/,
    ],
    accepts: (a, ctx) => resolvePack(a.text, ctx) !== undefined,
    plan(video, args, ctx) {
      const pack =
        resolvePack(args.text, ctx) ??
        refuse(
          `No style pack matches that. The packs are ${ctx.packs.map((p) => p.id).join(", ")}.`,
        );
      if (pack.id === video.style.pack && !video.style.mix && !video.style.overrides)
        return refuse(`The film already uses ${pack.name}.`);
      const v = clone(video);
      const oldBase = ctx.styleOf({ ...v, style: { pack: v.style.pack } });
      const old = ctx.style;
      const keepRatio = {
        duration: v.style.overrides?.motion?.duration?.base
          ? v.style.overrides.motion.duration.base / oldBase.motion.duration.base
          : undefined,
        stagger: v.style.overrides?.motion?.stagger?.items
          ? v.style.overrides.motion.stagger.items / oldBase.motion.stagger.items
          : undefined,
        type: v.style.overrides?.type?.headline?.size
          ? v.style.overrides.type.headline.size / oldBase.type.headline.size
          : undefined,
      };
      v.style = { pack: pack.id };
      const fresh = ctx.styleOf(v);
      const o = overrides(v);
      const notes = [`The film now wears ${pack.name}.`];
      if (keepRatio.duration || keepRatio.stagger) {
        o.motion = {};
        if (keepRatio.duration)
          o.motion.duration = {
            fast: round(fresh.motion.duration.fast * keepRatio.duration),
            base: round(fresh.motion.duration.base * keepRatio.duration),
            slow: round(fresh.motion.duration.slow * keepRatio.duration),
          };
        if (keepRatio.stagger) {
          const s = fresh.motion.stagger;
          o.motion.stagger = {
            chars: round(s.chars * keepRatio.stagger, 4),
            words: round(s.words * keepRatio.stagger, 4),
            lines: round(s.lines * keepRatio.stagger, 4),
            items: round(s.items * keepRatio.stagger, 4),
          };
        }
        notes.push(
          "The pace you asked for earlier carries over as a ratio of the new pack's motion.",
        );
      }
      if (keepRatio.type) {
        o.type = {};
        for (const role of ["display", "headline", "subhead", "body", "label", "caption"] as const)
          o.type[role] = { size: round(fresh.type[role].size * (keepRatio.type as number), 1) };
        notes.push("The text size you asked for earlier carries over as a ratio.");
      }
      if (Object.keys(o).length === 0) delete v.style.overrides;
      const stale: Stale[] = [];
      const audio = v.audio;
      if (audio?.music) {
        if (audio.music.mood === old.audio.mood) delete audio.music.mood;
        if (audio.music.bpm === old.audio.bpm) delete audio.music.bpm;
        if (audio.music.energy === old.audio.energy) delete audio.music.energy;
        stale.push("music", "sfx", "mix");
      }
      if (audio?.voice?.voice === old.audio.voice) {
        delete audio.voice.voice;
        stale.push("voice", "music", "sfx", "captions", "mix");
      }
      if (audio?.sfx?.density === old.audio.sfx.density) delete audio.sfx.density;
      if (audio?.sfx?.material === old.audio.sfx.material) delete audio.sfx.material;
      if (!audio?.music) stale.push("music", "sfx", "mix");
      notes.push(
        "Sound that matched the old pack's defaults follows the new pack: rerun music, sfx and mix.",
      );
      return plan(v, "all", [...new Set(stale)], notes);
    },
  },
  {
    id: "vertical",
    title: "Make it vertical",
    category: "format",
    does: "Delivers 9:16 (1080 by 1920) instead of the current shapes. The scenes are not edited: the layout solver re-flows them.",
    examples: [
      "make it vertical",
      "turn it into a 9:16",
      "for TikTok and Reels",
      "portrait please",
    ],
    patterns: [/\b(vertical|9:16|9x16|portrait|tiktok|reels|shorts|stories)\b/],
    plan(video) {
      const v = clone(video);
      setAspects(v, ["9:16"]);
      return plan(
        v,
        "none",
        ["captions"],
        [
          "The same scenes now lay out for 9:16. Run check: tall frames wrap text and keep the caption band clear.",
        ],
      );
    },
  },
  {
    id: "square",
    title: "Make it square",
    category: "format",
    does: "Delivers 1:1 (1080 by 1080).",
    examples: ["make it square", "1:1 please", "square for Instagram"],
    patterns: [/\b(square|1:1|1x1)\b/],
    plan(video) {
      const v = clone(video);
      setAspects(v, ["1:1"]);
      return plan(v, "none", ["captions"], ["Run check: square frames have less width than 16:9."]);
    },
  },
  {
    id: "horizontal",
    title: "Make it widescreen",
    category: "format",
    does: "Delivers 16:9 (1920 by 1080).",
    examples: ["make it horizontal", "back to widescreen", "16:9 please", "landscape"],
    patterns: [/\b(horizontal|landscape|widescreen|16:9|16x9)\b/],
    plan(video) {
      const v = clone(video);
      setAspects(v, ["16:9"]);
      return plan(v, "none", ["captions"], ["Run check on the 16:9 layout."]);
    },
  },
  {
    id: "also-aspect",
    title: "Also deliver another shape",
    category: "format",
    does: "Adds a shape to what the film is delivered in, keeping the ones it has.",
    examples: ["also make a vertical version", "add a square version too", "also deliver square"],
    patterns: [
      /\b(also|too|as well|additionally|and a)\b.*\b(vertical|9:16|square|1:1|horizontal|widescreen|16:9|landscape|portrait)\b|\b(add|include)\b.*\b(vertical|square|horizontal|widescreen)\b.*\b(version|cut|format)\b/,
    ],
    plan(video, args) {
      const v = clone(video);
      const word =
        Object.keys(ASPECT_OF).find((w) => args.text.includes(w)) ??
        (args.text.includes("9:16") || args.text.includes("portrait")
          ? "vertical"
          : args.text.includes("1:1")
            ? "square"
            : "horizontal");
      const aspect = ASPECT_OF[word as keyof typeof ASPECT_OF];
      if (v.meta.aspects.includes(aspect))
        return refuse(`The film is already delivered in ${aspect}.`);
      v.meta.aspects = [...v.meta.aspects, aspect];
      return plan(v, "none", ["captions"], [`${aspect} added. Run check --aspect ${aspect}.`]);
    },
  },
  {
    id: "social",
    title: "Social cut",
    category: "format",
    does: "Vertical 9:16 with a progress bar in the social safe area and captions on, for short feeds.",
    examples: ["make it a social cut", "optimise for social media", "make it a short for socials"],
    patterns: [
      /\b(social cut|for social|social media|socials|social short|optimi[sz]e for social)\b/,
    ],
    plan(video) {
      const v = clone(video);
      setAspects(v, ["9:16"]);
      v.progress = { enabled: true, position: "safe" };
      v.captions = { ...v.captions, enabled: true };
      return plan(
        v,
        "none",
        ["captions"],
        ["Vertical, with a progress bar and captions. Run check and look at the sheet."],
      );
    },
  },
  {
    id: "progress-bar",
    title: "Progress bar",
    category: "format",
    does: "Turns the thin progress bar across the film on or off.",
    examples: ["add a progress bar", "remove the progress bar", "no progress bar"],
    patterns: [/\bprogress (bar|line)\b/],
    plan(video, args) {
      const v = clone(video);
      const off = /\b(no|remove|without|hide|drop|turn off|get rid of)\b/.test(args.text);
      if (off) delete v.progress;
      else v.progress = { ...v.progress, enabled: true };
      return plan(v, "none", []);
    },
  },
];

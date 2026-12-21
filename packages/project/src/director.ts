/**
 * The director's desk: everything decided before the first frame. A brief becomes an intake (at most
 * three questions, each with a default), three creative directions with real structure from the
 * genre playbook, and a `video.json` for the one that is picked. The tool supplies structure and
 * validation; the words are the agent's, and `checkConcepts` refuses a scaffold that is still empty.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { type CompiledFilm, compileFilm } from "@marketingagent/compiler";
import {
  COPY_LIMITS,
  copyOfParams,
  copyScenes,
  type Finding,
  hookPattern,
  lintCopy,
  plain,
  wordCount,
} from "@marketingagent/critique";
import {
  getTemplate,
  listGenres,
  listStylePacks,
  loadGenre,
  planGenre,
  resolveStyle,
} from "@marketingagent/scenes";
import type { VideoJson } from "@marketingagent/schema";
import { avoidedWords, type MarketingContext } from "./marketing-context.js";
import { ProjectError } from "./project.js";

function template(id: string) {
  const t = getTemplate(id);
  if (!t) throw new ProjectError("usage", `There is no scene template "${id}".`);
  return t;
}

// ---- the brief ----------------------------------------------------------------------------------

export interface BriefAnalysis {
  brief: string;
  subject: { name: string; category: string };
  genre: string;
  duration: number;
  platform: string;
  aspects: string[];
  tone: string;
  pack: string;
  voice: string;
  mood: string;
  audience: string;
  /** Which of these the brief said itself, and which were decided here. */
  stated: string[];
  /** From marketing-context.json, when there is one: what the copy must serve and never say. */
  context?: { promise: string; cta: string; proof: string[]; avoid: string[] };
}

export interface IntakeQuestion {
  id: "audience" | "platform" | "tone";
  question: string;
  default: string;
  options: string[];
}

export interface Intake {
  analysis: BriefAnalysis;
  /** At most three. Empty when the brief already answers everything. */
  questions: IntakeQuestion[];
  /** The one line to say when the user asked for "just make it". */
  justMakeIt: string;
}

const GENRE_WORDS: [string, RegExp][] = [
  ["vertical-short", /\b(tiktok|reels?|shorts?|vertical|instagram story|stories)\b/i],
  ["logo-sting", /\b(logo|sting|ident|intro|outro|bumper)\b/i],
  ["code-walkthrough", /\b(code|coding|repo|function|snippet|api tutorial|terminal tutorial)\b/i],
  ["data-story", /\b(data|chart|charts|statistics|stats|numbers|report|growth story|survey)\b/i],
  ["kinetic-type", /\b(kinetic|typography|lyric|quote|poem)\b/i],
  ["app-demo", /\b(demo|walk ?through|walkthrough|tour|how it works in the app)\b/i],
  ["explainer", /\b(explain|explainer|how .* works|what is|why does|lesson)\b/i],
  [
    "product-launch",
    /\b(launch|announce|announcement|product|app|saas|startup|teaser|promo|ad)\b/i,
  ],
];

const TONE_WORDS: [string, RegExp][] = [
  ["playful", /\b(playful|fun|funny|friendly|quirky|cheeky|cartoon)\b/i],
  ["premium", /\b(premium|luxury|cinematic|elegant|high-end|dark)\b/i],
  ["serious", /\b(serious|enterprise|corporate|professional|b2b|trust)\b/i],
  ["bold", /\b(bold|punchy|loud|edgy|energetic|hype)\b/i],
  ["calm", /\b(calm|gentle|warm|cozy|soft|wellness)\b/i],
];

const PLATFORM_WORDS: [string, RegExp, string[]][] = [
  ["tiktok", /\btiktok\b/i, ["9:16"]],
  ["reels", /\b(reels?|instagram)\b/i, ["9:16", "1:1"]],
  ["shorts", /\b(youtube shorts|shorts)\b/i, ["9:16"]],
  ["youtube", /\byoutube\b/i, ["16:9"]],
  ["linkedin", /\blinkedin\b/i, ["1:1", "16:9"]],
  ["twitter", /\b(twitter|x\.com|tweet)\b/i, ["16:9", "1:1"]],
  ["landing page", /\b(landing page|website|homepage|hero video)\b/i, ["16:9"]],
];

const TONE_PACKS: Record<string, string[]> = {
  playful: ["playful-cartoon", "soft-gradient-saas", "flat-explainer"],
  premium: ["cinematic-dark", "editorial-serif", "swiss-minimal"],
  serious: ["swiss-minimal", "soft-gradient-saas", "editorial-serif"],
  bold: ["neo-brutalist", "retro-synthwave", "y2k-chrome"],
  calm: ["soft-gradient-saas", "editorial-serif", "paper-cutout"],
  neutral: ["soft-gradient-saas", "swiss-minimal", "editorial-serif"],
};

const TONE_VOICE: Record<string, string> = {
  playful: "af_bella",
  premium: "am_michael",
  serious: "am_michael",
  bold: "am_adam",
  calm: "af_heart",
  neutral: "af_heart",
};

/** Reads a one line brief: what it says, and for what it does not, the choice a director would make. */
export function analyzeBrief(brief: string): BriefAnalysis {
  const text = brief.trim();
  if (text.length < 3)
    throw new ProjectError("usage", "The brief is empty. Say what the film is for.");
  const stated: string[] = [];
  let genre = "product-launch";
  for (const [id, re] of GENRE_WORDS) {
    if (re.test(text)) {
      genre = id;
      stated.push("genre");
      break;
    }
  }
  const playbook = loadGenre(genre);
  let duration = playbook.durations.default;
  const sec = text.match(/\b(\d{1,3})\s*[- ]?\s*(?:s|sec|secs|second|seconds)\b/i);
  const min = text.match(/\b(\d{1,2})\s*[- ]?\s*(?:min|mins|minute|minutes)\b/i);
  if (sec) {
    duration = Number(sec[1]);
    stated.push("duration");
  } else if (min) {
    duration = Number(min[1]) * 60;
    stated.push("duration");
  } else if (/\ba minute\b/i.test(text)) {
    duration = 60;
    stated.push("duration");
  }
  let platform = "web and social";
  let aspects = genre === "vertical-short" ? ["9:16"] : ["16:9", "9:16"];
  for (const [name, re, a] of PLATFORM_WORDS) {
    if (re.test(text)) {
      platform = name;
      aspects = a;
      stated.push("platform");
      break;
    }
  }
  let tone = "neutral";
  for (const [name, re] of TONE_WORDS) {
    if (re.test(text)) {
      tone = name;
      stated.push("tone");
      break;
    }
  }
  const named =
    text.match(
      /\b(?:for|called|named|about)\s+(?:the\s+)?([A-Z][A-Za-z0-9.]*(?:\s+[A-Z][A-Za-z0-9.]*)?)/,
    ) ?? text.match(/\b([A-Z][a-z]+[A-Za-z0-9]*)\b(?=\s*[,:-])/);
  const name = named?.[1]?.trim() ?? "Your product";
  if (named) stated.push("name");
  const cat =
    text.match(
      new RegExp(
        `${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*,?\\s*(?:a|an|the)\\s+([^.,;]+)`,
        "i",
      ),
    ) ??
    text.match(
      /\b(?:a|an)\s+([a-z][a-z -]+?(?:app|tool|platform|service|product|device|course|brand|site|game|newsletter))\b/i,
    );
  const category = cat?.[1]?.trim() ?? "product";
  const audienceMatch = text.match(
    /\b(?:aimed at|targeting|made for|designed for|for)\s+((?:busy |young |small |new )?(?:people|founders|teams|developers|students|parents|designers|marketers|creators|managers)[^.,;]*)/i,
  );
  const audience = audienceMatch?.[1]?.trim() ?? "";
  if (audience) stated.push("audience");
  const packs = TONE_PACKS[tone] ?? TONE_PACKS.neutral ?? [];
  const recommended = playbook.styles.recommended.filter((p) => listStylePacks().includes(p));
  const pack = packs.find((p) => recommended.includes(p)) ?? recommended[0] ?? "soft-gradient-saas";
  const pickedPack = tone === "neutral" ? (recommended[0] ?? pack) : pack;
  const audioPack = resolveStyle(pickedPack).audio;
  return {
    brief: text,
    subject: { name, category },
    genre,
    // the length the brief asked for, as asked; the playbook's own length only when it said none
    duration: Math.max(5, Math.min(300, duration)),
    platform,
    aspects,
    tone,
    pack: pickedPack,
    voice: TONE_VOICE[tone] ?? audioPack.voice,
    mood: audioPack.mood,
    audience: audience || `people who would use ${name === "Your product" ? "it" : name}`,
    stated,
  };
}

/**
 * What the product context already answers is not asked again: the audience, the platform and the
 * tone move from "decided here" to "stated", and the name wins over a guess from the brief.
 */
export function applyContext(a: BriefAnalysis, ctx: MarketingContext): BriefAnalysis {
  const out: BriefAnalysis = { ...a, stated: [...a.stated] };
  const say = (k: string) => {
    if (!out.stated.includes(k)) out.stated.push(k);
  };
  if (ctx.product.name && !a.stated.includes("name")) {
    out.subject = { name: ctx.product.name, category: ctx.product.category || a.subject.category };
    say("name");
  } else if (ctx.product.category && a.subject.category === "product") {
    out.subject = { ...a.subject, category: ctx.product.category };
  }
  if (ctx.audience.who && !a.stated.includes("audience")) {
    out.audience = ctx.audience.who;
    say("audience");
  }
  if (!a.stated.includes("platform")) {
    for (const p of ctx.platforms) {
      const hit = PLATFORM_WORDS.find(([, re]) => re.test(p));
      if (hit) {
        out.platform = hit[0];
        out.aspects = hit[2];
        say("platform");
        break;
      }
    }
  }
  if (ctx.tone && !a.stated.includes("tone")) {
    const packs = TONE_PACKS[ctx.tone] ?? [];
    const recommended = loadGenre(a.genre).styles.recommended.filter((p) =>
      listStylePacks().includes(p),
    );
    const pack = packs.find((p) => recommended.includes(p)) ?? recommended[0] ?? a.pack;
    const audio = resolveStyle(pack).audio;
    out.tone = ctx.tone;
    out.pack = pack;
    out.voice = TONE_VOICE[ctx.tone] ?? audio.voice;
    out.mood = audio.mood;
    say("tone");
  }
  out.context = { promise: ctx.promise, cta: ctx.cta, proof: ctx.proof, avoid: ctx.avoid };
  return out;
}

/** Three questions at most, only about what the brief did not say, each with the answer used if the user says nothing. */
export function intake(brief: string, ctx?: MarketingContext): Intake {
  const a = ctx ? applyContext(analyzeBrief(brief), ctx) : analyzeBrief(brief);
  const questions: IntakeQuestion[] = [];
  if (!a.stated.includes("audience")) {
    questions.push({
      id: "audience",
      question: `Who is ${a.subject.name} for, and what do they want most?`,
      default: a.audience,
      options: [a.audience, "teams at work", "everyone"],
    });
  }
  if (!a.stated.includes("platform")) {
    questions.push({
      id: "platform",
      question: "Where will it play?",
      default: `${a.aspects.join(" and ")} for the web and social`,
      options: ["landing page (16:9)", "TikTok, Reels, Shorts (9:16)", "LinkedIn (1:1 and 16:9)"],
    });
  }
  if (!a.stated.includes("tone")) {
    questions.push({
      id: "tone",
      question: "What should it feel like?",
      default: `${a.tone === "neutral" ? "confident and warm" : a.tone} (${a.pack})`,
      options: ["confident and warm", "playful", "premium and calm", "bold and loud"],
    });
  }
  const justMakeIt = `Making a ${a.duration} s ${a.genre} film for ${a.subject.name} (${a.subject.category}) in ${a.aspects.join(" and ")}, ${a.pack}, voice ${a.voice}, ${a.mood} music. I chose the angle from three concepts.`;
  return { analysis: a, questions: questions.slice(0, 3), justMakeIt };
}

// ---- concepts -----------------------------------------------------------------------------------

export interface ConceptScene {
  id: string;
  beat: string;
  template: string;
  seconds: number;
  /** What the voice says in this scene. Empty means a silent scene. */
  line: string;
  params: Record<string, unknown>;
  /** What to replace in `params` and how to find the valid values. Written by the scaffold. */
  write?: { keys: string[]; help: string };
}

export interface Concept {
  id: string;
  angle: string;
  title: string;
  logline: string;
  hook: { pattern: string; text: string; seconds: number };
  metaphor: string;
  pack: string;
  mood: string;
  energy: [number, number][];
  structure: string;
  scenes: ConceptScene[];
  /** What this scaffold offers: the playbook's hook patterns to pick from. */
  hookOptions: { id: string; name: string; example: string; why: string }[];
}

export interface ConceptsDoc {
  schema: 1;
  brief: string;
  analysis: BriefAnalysis;
  /** Where the agent chose; written by `concepts pick`. */
  chosen?: string;
  concepts: Concept[];
}

interface Angle {
  id: string;
  title: string;
  describe: string;
  hookIds: string[];
  /** The template the hook scene prefers, in order. */
  hookTemplates: string[];
  /** Energy level per beat id; `*` for any other. */
  energy: Record<string, number>;
  packOffset: number;
  moodShift?: string;
  /** Structure edits. */
  transform?: (scenes: ConceptScene[], genre: string) => ConceptScene[];
}

/** Genres watched in a feed, where the first second decides. They also get the scroll stopper. */
const FEED_GENRES: ReadonlySet<string> = new Set(["vertical-short", "product-launch"]);

/** Puts another template into a planned scene, with its example params to be rewritten. */
function swapTemplate(scene: ConceptScene, id: string, drop: string[] = []): void {
  const params = structuredClone(template(id).example) as Record<string, unknown>;
  for (const key of drop) delete params[key];
  scene.template = id;
  scene.params = params;
  const hint = writeHint(id);
  scene.write = { ...hint, keys: hint.keys.filter((k) => !drop.includes(k)) };
}

const SCROLL_STOPPER: Angle = {
  id: "scroll-stopper",
  title: "Scroll stopper",
  describe:
    "Open on something already happening (a chat, a search, a pile of alerts), then turn it with the reveal.",
  hookIds: ["sting", "question", "pov"],
  hookTemplates: [],
  energy: {
    hook: 0.75,
    problem: 0.55,
    reveal: 0.95,
    features: 0.7,
    proof: 0.8,
    cta: 0.65,
    "*": 0.65,
  },
  packOffset: 0,
  transform(scenes, genre) {
    const hook = scenes.find((s) => s.beat === "hook");
    if (hook) {
      // A hook is short: the pieces alone, no turning line after them.
      if (genre === "product-launch") swapTemplate(hook, "chat-story", ["headline"]);
      else swapTemplate(hook, "search-hook", ["suggestions"]);
    }
    const problem = scenes.find((s) => s.beat === "problem");
    if (problem) swapTemplate(problem, "notification-pile", ["headline"]);
    // Halfway through a short, a doubt from the comments breaks the rhythm of the points.
    const points = scenes.filter((s) => s.beat === "points");
    const middle = points[Math.floor(points.length / 2)];
    if (middle) swapTemplate(middle, "comment-reply", ["author"]);
    return scenes;
  },
};

const ANGLES: Angle[] = [
  {
    id: "problem-first",
    title: "Problem first",
    describe: "Open on the pain the viewer feels today, then turn it with the reveal.",
    hookIds: ["sting", "question"],
    hookTemplates: ["problem-statement", "hero-title", "hook-card"],
    energy: {
      hook: 0.4,
      problem: 0.3,
      reveal: 0.92,
      features: 0.7,
      proof: 0.78,
      cta: 0.62,
      "*": 0.55,
    },
    packOffset: 0,
  },
  {
    id: "transformation",
    title: "Transformation",
    describe: "Show a before and an after: the same person, the same week, changed.",
    hookIds: ["promise", "before-after"],
    hookTemplates: ["hero-title", "word-swap", "hook-card"],
    energy: {
      hook: 0.5,
      problem: 0.4,
      reveal: 0.82,
      features: 0.7,
      proof: 0.85,
      cta: 0.7,
      "*": 0.6,
    },
    packOffset: 1,
    transform(scenes, genre) {
      const problem = scenes.find((s) => s.beat === "problem");
      if (problem && genre === "product-launch") {
        const t = template("comparison");
        problem.template = "comparison";
        problem.params = structuredClone(t.example) as Record<string, unknown>;
        problem.write = writeHint("comparison");
      }
      return scenes;
    },
  },
  {
    id: "bold-claim",
    title: "Bold claim",
    describe: "Open on one number or one big claim, prove it fast, spend the time on the result.",
    hookIds: ["number", "claim", "promise"],
    hookTemplates: ["hero-title", "hook-card", "scale-punch"],
    energy: {
      hook: 0.8,
      problem: 0.5,
      reveal: 0.88,
      features: 0.78,
      proof: 0.9,
      cta: 0.7,
      "*": 0.7,
    },
    packOffset: 2,
    transform(scenes) {
      const problem = scenes.findIndex((s) => s.beat === "problem");
      if (problem >= 0 && scenes.length > 5) {
        const gone = scenes.splice(problem, 1)[0];
        const share = (gone?.seconds ?? 0) / Math.max(1, scenes.length - 2);
        for (const s of scenes)
          if (s.beat !== "hook" && s.beat !== "cta")
            s.seconds = Math.round((s.seconds + share) * 10) / 10;
      }
      return scenes;
    },
  },
  {
    id: "story",
    title: "A small story",
    describe: "One person, one moment, one small win, told in three beats.",
    hookIds: ["question", "story"],
    hookTemplates: ["hero-title", "problem-statement"],
    energy: { hook: 0.35, "*": 0.55, reveal: 0.8, cta: 0.55 },
    packOffset: 3,
  },
];

/** The params that carry words, so an agent replaces every one of them and not only the headline. */
function writeHint(id: string): { keys: string[]; help: string } {
  const copy = copyOfParams(template(id).example);
  const keys = Object.keys(template(id).example as Record<string, unknown>).filter((k) => {
    const v = (template(id).example as Record<string, unknown>)[k];
    return typeof v === "string"
      ? /[A-Za-z]{3}/.test(v) && k !== "tone"
      : Array.isArray(v) || (typeof v === "object" && v !== null);
  });
  void copy;
  return {
    keys,
    help: `Replace every one of these with this film's own words. \`marketingagent templates show ${id}\` lists each param, its limits and the valid icon names; keep a hook title to about 4 words and a body to about 8.`,
  };
}

const FILL_ORDER = ["hook", "reveal", "cta"];

function levelFor(angle: Angle, beat: string): number {
  return angle.energy[beat] ?? angle.energy["*"] ?? 0.55;
}

function energyCurve(angle: Angle, scenes: ConceptScene[]): [number, number][] {
  const points: [number, number][] = [];
  let t = 0;
  for (const s of scenes) {
    const level = levelFor(angle, s.beat);
    points.push([Math.round((t + 0.2) * 10) / 10, level]);
    points.push([Math.round((t + s.seconds * 0.8) * 10) / 10, level]);
    t += s.seconds;
  }
  const last = points[points.length - 1];
  if (last) points.push([Math.round(t * 10) / 10, 0.3]);
  // a curve needs strictly rising times
  return points.filter((p, i) => i === 0 || p[0] > (points[i - 1] as [number, number])[0]);
}

export function scaffoldConcepts(brief: string, n = 3, ctx?: MarketingContext): ConceptsDoc {
  const analysis = ctx ? applyContext(analyzeBrief(brief), ctx) : analyzeBrief(brief);
  const angles = FEED_GENRES.has(analysis.genre)
    ? [ANGLES[0] as Angle, SCROLL_STOPPER, ...ANGLES.slice(1)]
    : ANGLES;
  if (!Number.isInteger(n) || n < 2 || n > angles.length) {
    throw new ProjectError("usage", `--n must be a whole number from 2 to ${angles.length}.`);
  }
  const playbook = loadGenre(analysis.genre);
  const plan = planGenre(analysis.genre, analysis.duration);
  const recommended = playbook.styles.recommended.filter((p) => listStylePacks().includes(p));
  const moods = [
    analysis.mood,
    "warm-acoustic",
    "cinematic-tension",
    "lo-fi",
    "playful",
    "minimal-tech",
  ];
  const concepts: Concept[] = angles.slice(0, n).map((angle, i) => {
    const pack =
      recommended.length > 0
        ? i === 0
          ? analysis.pack
          : (recommended.filter((p) => p !== analysis.pack)[
              (angle.packOffset - 1 + recommended.length) % Math.max(1, recommended.length - 1)
            ] ?? analysis.pack)
        : analysis.pack;
    const used = new Set<string>();
    let scenes: ConceptScene[] = plan.scenes.map((p) => {
      const first =
        p.beat === "hook"
          ? (angle.hookTemplates.find((t) => p.templates.includes(t)) ?? p.templates[0])
          : p.templates[0];
      const tpl = first ?? "hero-title";
      let id = p.beat;
      for (let k = 2; used.has(id); k += 1) id = `${p.beat}-${k}`;
      used.add(id);
      return {
        id,
        beat: p.beat,
        template: tpl,
        seconds: p.seconds,
        line: "",
        params: structuredClone(template(tpl).example) as Record<string, unknown>,
        write: writeHint(tpl),
      };
    });
    if (angle.transform) scenes = angle.transform(scenes, analysis.genre);
    const total = scenes.reduce((s, x) => s + x.seconds, 0);
    if (Math.abs(total - analysis.duration) > 0.2 && scenes.length > 0) {
      const gap = analysis.duration - total;
      const target =
        scenes.find((s) => s.beat === "reveal") ??
        (scenes[Math.floor(scenes.length / 2)] as ConceptScene);
      target.seconds = Math.round((target.seconds + gap) * 10) / 10;
    }
    const hookOptions = playbook.hooks
      .filter((h) => angle.hookIds.includes(h.id) || angle.hookIds.length === 0)
      .concat(playbook.hooks.filter((h) => !angle.hookIds.includes(h.id)))
      .slice(0, 3)
      .map((h) => ({ id: h.id, name: h.name, example: h.example, why: h.why }));
    return {
      id: angle.id,
      angle: angle.describe,
      title: "",
      logline: "",
      hook: {
        pattern: hookOptions[0]?.id ?? "promise",
        text: "",
        seconds: COPY_LIMITS.hookSeconds,
      },
      metaphor: "",
      pack,
      mood: moods[i % moods.length] ?? analysis.mood,
      energy: energyCurve(angle, scenes),
      structure: scenes.map((s) => `${s.beat} ${s.seconds}s`).join(" > "),
      scenes,
      hookOptions,
    };
  });
  void FILL_ORDER;
  return { schema: 1, brief, analysis, concepts };
}

const similarity = (a: string, b: string): number => {
  const set = (t: string) =>
    new Set(
      plain(t)
        .toLowerCase()
        .match(/[a-z0-9]+/g) ?? [],
    );
  const x = set(a);
  const y = set(b);
  if (x.size === 0 || y.size === 0) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / (x.size + y.size - both);
};

export interface ConceptProblem {
  concept: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
  fix: string;
}

/** What a scaffold still lacks and where three concepts are not three directions. */
export function checkConcepts(doc: ConceptsDoc): ConceptProblem[] {
  const out: ConceptProblem[] = [];
  const add = (
    concept: string,
    severity: "error" | "warning",
    rule: string,
    message: string,
    fix: string,
  ) => out.push({ concept, severity, rule, message, fix });
  const playbook = loadGenre(doc.analysis.genre);
  for (const c of doc.concepts) {
    if (c.title.trim().length < 3)
      add(
        c.id,
        "error",
        "concept-title",
        "The concept has no title.",
        "Give it a working title of two to five words.",
      );
    if (wordCount(c.logline) < 6 || wordCount(c.logline) > 30)
      add(
        c.id,
        "error",
        "concept-logline",
        `The logline has ${wordCount(c.logline)} words.`,
        "Write one sentence of 6 to 30 words: who, what changes, why it matters.",
      );
    if (c.metaphor.trim().length < 6)
      add(
        c.id,
        "error",
        "concept-metaphor",
        "There is no visual metaphor.",
        "Name the one image the film is built around (a chain of lit links, a week as a puzzle).",
      );
    const hookWords = wordCount(c.hook.text);
    if (hookWords === 0)
      add(
        c.id,
        "error",
        "concept-hook",
        "The hook is empty.",
        "Write the words of the first 1.5 seconds.",
      );
    else if (hookWords > COPY_LIMITS.hookWords)
      add(
        c.id,
        "error",
        "concept-hook",
        `The hook is ${hookWords} words; 1.5 seconds carries about ${COPY_LIMITS.hookWords}.`,
        "Cut it to the noun and the verb.",
      );
    else if (hookPattern(c.hook.text) === "introduction")
      add(
        c.id,
        "warning",
        "concept-hook",
        `The hook "${c.hook.text}" is an introduction, not a reason to watch.`,
        "Open on the problem, the result or a number. Save the name for the reveal.",
      );
    const first = c.scenes[0];
    if (first) {
      const copy = copyOfParams(first.params);
      const onScreen = [...copy.headline, ...copy.support].map(plain).join(" ").toLowerCase();
      const hook = plain(c.hook.text).toLowerCase();
      if (hook && !onScreen.includes(hook) && !plain(first.line).toLowerCase().startsWith(hook))
        add(
          c.id,
          "error",
          "concept-hook-scene",
          `The first scene does not show or say the hook "${c.hook.text}".`,
          "Put the hook text in the first scene's headline, or start its line with it.",
        );
    }
    let spokenWords = 0;
    for (const s of c.scenes) {
      const parsed = template(s.template).params.safeParse(s.params);
      if (!parsed.success) {
        const why = parsed.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join(".") || "params"}: ${i.message}`)
          .join("; ");
        add(
          c.id,
          "error",
          "concept-params",
          `The params of scene "${s.id}" (${s.template}) are not valid: ${why}.`,
          `Run \`templates show ${s.template}\` for the params; leave optional text out instead of empty.`,
        );
      }
      const example = copyOfParams(template(s.template).example);
      const mine = copyOfParams(s.params);
      const left = [...mine.headline, ...mine.support, ...mine.cta].filter((t) =>
        [...example.headline, ...example.support, ...example.cta].includes(t),
      );
      if (left.length > 0)
        add(
          c.id,
          "error",
          "concept-example-copy",
          `Scene "${s.id}" still has the template's example copy ("${plain(left[0] ?? "")}").`,
          "Write this scene's own words in its params.",
        );
      spokenWords += wordCount(s.line);
      const budget = Math.ceil(Math.max(1, s.seconds - 0.5) * playbook.pacing.wordsPerSecond);
      if (wordCount(s.line) > budget * 1.15)
        add(
          c.id,
          "warning",
          "concept-word-budget",
          `Scene "${s.id}" has ${wordCount(s.line)} spoken words for ${s.seconds} s (budget ${budget}).`,
          "Cut adjectives, then the second clause, or lengthen the scene.",
        );
    }
    if (spokenWords === 0)
      add(
        c.id,
        "warning",
        "concept-no-voice",
        "No scene has a spoken line, so the film will be silent.",
        "Write each scene's `line` for a voiced film, or leave them empty on purpose.",
      );
    const copyScenesList = c.scenes.map((s, i) => {
      const w = copyOfParams(s.params);
      return {
        id: s.id,
        index: i,
        start: c.scenes.slice(0, i).reduce((n, x) => n + x.seconds, 0),
        duration: s.seconds,
        headline: w.headline,
        support: w.support,
        cta: w.cta,
        ...(s.line ? { spoken: s.line } : {}),
      };
    });
    for (const f of lintCopy({
      genre: doc.analysis.genre,
      brand: doc.analysis.subject.name,
      scenes: copyScenesList,
      wordsPerSecond: playbook.pacing.wordsPerSecond,
      hookWindow: playbook.hookWindowSeconds,
    })) {
      if (f.severity === "error") add(c.id, "error", f.rule, f.message, f.fix);
    }
    const never = doc.analysis.context?.avoid ?? [];
    if (never.length > 0) {
      const said = [
        c.hook.text,
        c.logline,
        ...c.scenes.flatMap((s) => {
          const w = copyOfParams(s.params);
          return [s.line, ...w.headline, ...w.support, ...w.cta];
        }),
      ].join(" . ");
      for (const w of avoidedWords({ avoid: never }, plain(said)))
        add(
          c.id,
          "error",
          "context-avoid",
          `The film says "${w}", which marketing-context.json says never to say.`,
          "Say it another way, or take the word off the avoid list on purpose.",
        );
    }
  }
  for (let i = 0; i < doc.concepts.length; i += 1) {
    for (let j = i + 1; j < doc.concepts.length; j += 1) {
      const a = doc.concepts[i] as Concept;
      const b = doc.concepts[j] as Concept;
      if (similarity(a.hook.text, b.hook.text) > 0.5 && a.hook.text.trim())
        add(
          `${a.id}+${b.id}`,
          "error",
          "concepts-alike",
          `The hooks of "${a.id}" and "${b.id}" are almost the same.`,
          "Three concepts need three different openings: one pain, one promise, one number.",
        );
      if (similarity(a.logline, b.logline) > 0.6 && a.logline.trim())
        add(
          `${a.id}+${b.id}`,
          "error",
          "concepts-alike",
          `The loglines of "${a.id}" and "${b.id}" say the same thing.`,
          "Change the angle, not the adjectives: a different story, a different first image.",
        );
      if (a.pack === b.pack)
        add(
          `${a.id}+${b.id}`,
          "warning",
          "concepts-same-pack",
          `"${a.id}" and "${b.id}" use the same style pack (${a.pack}).`,
          "Give each concept its own pack so the board shows different looks.",
        );
      if (similarity(a.metaphor, b.metaphor) > 0.6 && a.metaphor.trim())
        add(
          `${a.id}+${b.id}`,
          "warning",
          "concepts-same-metaphor",
          "Two concepts share one visual metaphor.",
          "A different metaphor is the cheapest way to a different film.",
        );
    }
  }
  return out;
}

/**
 * Builds every concept as a film and reports what the compiler refuses: text that does not fit,
 * a made up icon, a layer that overlaps. Better to hear it from `concepts --check` than from the
 * storyboard.
 */
export function checkConceptsCompile(doc: ConceptsDoc): ConceptProblem[] {
  const out: ConceptProblem[] = [];
  for (const concept of doc.concepts) {
    try {
      const video = conceptToVideo(doc, concept, `check-${concept.id}`);
      const aspect = video.meta.aspects[0] ?? "16:9";
      const film = compileFilm({
        video,
        aspect,
        shortSide: 540,
        fps: video.meta.fps,
        readAsset: (path: string) => {
          throw new Error(`no such file: ${path}`);
        },
      });
      for (const d of film.diagnostics.filter((x) => x.severity === "error")) {
        out.push({
          concept: concept.id,
          severity: "error",
          rule: `concept-compile`,
          message: `${d.scene ? `Scene "${d.scene}": ` : ""}${d.message}`,
          fix: d.fix ?? "Shorten the copy or fix the param the message names.",
        });
      }
    } catch (error) {
      out.push({
        concept: concept.id,
        severity: "error",
        rule: "concept-compile",
        message:
          error instanceof Error
            ? (error.message.split("\n")[0] ?? "does not compile")
            : "does not compile",
        fix: "Run `templates show <id>` for the scene's params, and keep titles short.",
      });
    }
  }
  return out;
}

/** The `video.json` for one concept: scenes laid end to end with a short overlap, voice lines and music from the concept. */
export function conceptToVideo(
  doc: ConceptsDoc,
  concept: Concept,
  projectName?: string,
): VideoJson {
  const a = doc.analysis;
  const overlap = 0.5;
  let cursor = 0;
  const scenes = concept.scenes.map((s, i) => {
    const start = Math.max(0, Math.round(cursor * 1000) / 1000);
    const last = i === concept.scenes.length - 1;
    const duration = Math.round((s.seconds + (last ? 0 : overlap)) * 1000) / 1000;
    cursor = start + s.seconds;
    return {
      id: s.id,
      template: s.template,
      params: s.params,
      start,
      duration,
      ...(last ? {} : { transitionOut: { type: "auto" as const, duration: overlap } }),
    };
  });
  const lines = concept.scenes
    .filter((s) => s.line.trim().length > 0)
    .map((s) => ({ id: s.id, text: s.line.trim(), pauseAfter: 0.4 }));
  const id =
    (projectName ?? a.subject.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "film";
  return {
    schema: 1,
    meta: {
      id,
      title: `${a.subject.name}: ${concept.title || concept.id}`,
      fps: 30,
      aspects: a.aspects,
      seed: 7,
      genre: a.genre,
    },
    style: { pack: concept.pack },
    ...(lines.length > 0
      ? {
          audio: {
            voice: { voice: a.voice, speed: 1, leadIn: 0.25, gap: 0.4, lines },
            music: { mood: concept.mood, energy: concept.energy, level: 0 },
            sfx: { density: "normal" },
            master: { target: "social" },
          },
        }
      : {}),
    scenes,
  } as unknown as VideoJson;
}

export async function writeConcepts(file: string, doc: ConceptsDoc): Promise<void> {
  await mkdir(dirname(resolve(file)), { recursive: true });
  await writeFile(file, `${JSON.stringify(doc, null, 2)}\n`);
}

export async function readConcepts(file: string): Promise<ConceptsDoc> {
  if (!existsSync(file))
    throw new ProjectError("no-concepts", `There is no ${file}. Run \`concepts "<brief>"\` first.`);
  const raw = JSON.parse(await readFile(file, "utf8")) as ConceptsDoc;
  if (raw.schema !== 1 || !Array.isArray(raw.concepts))
    throw new ProjectError("invalid-concepts", `${file} is not a concepts file.`);
  return raw;
}

export function findConcept(doc: ConceptsDoc, id: string): Concept {
  const c = doc.concepts.find((x) => x.id === id) ?? doc.concepts[Number(id) - 1];
  if (!c)
    throw new ProjectError(
      "usage",
      `There is no concept "${id}". Concepts: ${doc.concepts.map((x) => x.id).join(", ")}.`,
    );
  return c;
}

// ---- copy and pacing on a built film -------------------------------------------------------------

/** The copy lint of a compiled film: its text, its voice lines and when the first words show. */
export function lintFilmCopy(
  video: VideoJson,
  film: CompiledFilm,
  firstTextAt?: number,
): Finding[] {
  const genre = video.meta.genre;
  let wordsPerSecond = 2.4;
  let hookWindow = 3;
  if (genre && listGenres().includes(genre)) {
    const p = loadGenre(genre);
    wordsPerSecond = p.pacing.wordsPerSecond;
    hookWindow = p.hookWindowSeconds;
  }
  const scenes = copyScenes(
    video,
    film.scenes.map((s) => ({ id: s.id, start: s.timing.start, duration: s.timing.duration })),
  );
  const firstWordAt = video.markers?.words?.[0]?.start;
  return lintCopy({
    genre,
    brand: (video.meta.title ?? video.meta.id).split(/[:\-–]/)[0] ?? video.meta.id,
    scenes,
    wordsPerSecond,
    hookWindow,
    firstTextAt,
    firstWordAt,
  });
}

// ---- retiming to the voice ---------------------------------------------------------------------

export interface RetimeMove {
  scene: string;
  before: { start: number; duration: number };
  after: { start: number; duration: number };
}

export interface VoiceLineTimes {
  id: string;
  start: number;
  end: number;
}

/**
 * Sets every scene that has a voice line (same id) to start a moment before its line, and end
 * when the next scene's line begins plus the overlap, so the picture follows the spoken script.
 * The last scene holds for `hold` seconds after its line.
 */
export function retimeToVoice(
  video: VideoJson,
  lines: VoiceLineTimes[],
  options: { lead?: number; overlap?: number; hold?: number } = {},
): { scenes: { id: string; start: number; duration: number }[]; moves: RetimeMove[] } {
  const lead = options.lead ?? 0.3;
  const overlap = options.overlap ?? 0.5;
  const hold = options.hold ?? 2.6;
  const byId = new Map(lines.map((l) => [l.id, l]));
  const scenes = video.scenes;
  const starts: number[] = [];
  let prev = 0;
  scenes.forEach((scene, i) => {
    const line = byId.get(scene.id);
    let start =
      i === 0
        ? 0
        : line
          ? Math.max(prev + 1.6, line.start - lead)
          : prev + (Number(scene.duration) || 3);
    if (!Number.isFinite(start)) start = prev + 3;
    starts.push(start);
    prev = start;
  });
  const result: { id: string; start: number; duration: number }[] = [];
  const moves: RetimeMove[] = [];
  scenes.forEach((scene, i) => {
    const start = starts[i] as number;
    const nextStart = starts[i + 1];
    const line = byId.get(scene.id);
    const last = i === scenes.length - 1;
    const end = last
      ? Math.max(start + 3, (line?.end ?? start + 3) + hold)
      : (nextStart as number) + overlap;
    const duration = Math.round((end - start) * 1000) / 1000;
    const rounded = Math.round(start * 1000) / 1000;
    result.push({ id: scene.id, start: rounded, duration });
    moves.push({
      scene: scene.id,
      before: {
        start: Number((scene as { start?: number }).start ?? 0),
        duration: Number(scene.duration ?? 0),
      },
      after: { start: rounded, duration },
    });
  });
  return { scenes: result, moves };
}

export function packForConcept(doc: ConceptsDoc, concept: Concept): string {
  return concept.pack || doc.analysis.pack;
}

export { join };

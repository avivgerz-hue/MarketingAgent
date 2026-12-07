/**
 * Copy craft as rules. A film's words are checked the way an editor would check a script: how many
 * there are for the time, whether each scene has one idea, whether they are concrete, whether the
 * hook is fast and the call to action is a real one. Every finding carries a rewrite rule, not just
 * a complaint. The linter is pure: it reads text and numbers, never pixels.
 */

import type { Finding } from "./types.js";

export interface CopyScene {
  id: string;
  index: number;
  /** Film seconds. */
  start: number;
  duration: number;
  /** The big text on screen: titles, headlines, statements, hooks. */
  headline: string[];
  /** Smaller text: bodies, labels, points, captions. */
  support: string[];
  /** What the call to action says, when the scene has one (an action, a url). */
  cta: string[];
  /** What the voice says during this scene, when there is a voice. */
  spoken?: string | undefined;
}

export interface CopyInput {
  genre?: string | undefined;
  /** The film's name, product or brand: allowed to repeat. */
  brand?: string | undefined;
  scenes: CopyScene[];
  /** Spoken words per second the genre can carry. */
  wordsPerSecond: number;
  /** The first seconds in which the hook must land. */
  hookWindow: number;
  /** When the first words appear on screen, from the motion data. */
  firstTextAt?: number | undefined;
  /** When the first spoken word starts. */
  firstWordAt?: number | undefined;
}

/** Every rule the copy linter can report, for the docs test and the museum. */
export const COPY_RULES = [
  "copy-filler",
  "copy-jargon",
  "copy-passive",
  "copy-empty-adjective",
  "copy-abstract-noun",
  "copy-long-sentence",
  "copy-one-idea",
  "copy-word-budget",
  "copy-line-break",
  "copy-repeated-word",
  "copy-hook-long",
  "copy-hook-intro",
  "copy-hook-slow",
  "copy-cta-missing",
  "copy-cta-weak",
  "copy-cta-no-place",
  "copy-no-number",
] as const;

export const COPY_LIMITS = {
  hookWords: 7,
  hookSeconds: 1.5,
  sentenceWords: 15,
  headlineWords: 9,
  sentencesPerScene: 2,
  budgetWarn: 1.15,
  budgetError: 1.45,
  repeatCount: 3,
} as const;

/** Genres whose last scene must tell the viewer what to do. */
export const CTA_GENRES = new Set(["product-launch", "app-demo", "vertical-short"]);

const FILLER = [
  "very",
  "really",
  "just",
  "actually",
  "basically",
  "simply",
  "literally",
  "quite",
  "totally",
  "absolutely",
  "definitely",
  "essentially",
  "honestly",
  "kind of",
  "sort of",
  "a lot of",
  "in order to",
  "at the end of the day",
  "needless to say",
  "it goes without saying",
];

const EMPTY_ADJECTIVES = [
  "amazing",
  "awesome",
  "incredible",
  "powerful",
  "seamless",
  "seamlessly",
  "robust",
  "innovative",
  "revolutionary",
  "game-changing",
  "game changing",
  "cutting-edge",
  "cutting edge",
  "next-level",
  "next level",
  "world-class",
  "best-in-class",
  "state-of-the-art",
  "stunning",
  "beautiful",
  "easy",
  "simple",
  "fast",
  "smart",
  "great",
  "better",
  "best",
  "modern",
  "intuitive",
  "effortless",
  "unique",
];

const JARGON = [
  "synergy",
  "leverage",
  "paradigm",
  "holistic",
  "ecosystem",
  "end-to-end",
  "scalable",
  "turnkey",
  "empower",
  "empowers",
  "streamline",
  "streamlines",
  "utilize",
  "utilise",
  "mission-critical",
  "bandwidth",
  "pain points",
  "value proposition",
  "ideate",
  "disrupt",
  "disruptive",
  "frictionless",
  "enablement",
  "deliverables",
  "stakeholders",
  "solution",
  "solutions",
  "platform",
  "workflow",
  "workflows",
];

const ABSTRACT_NOUNS = [
  "productivity",
  "efficiency",
  "experience",
  "journey",
  "success",
  "innovation",
  "performance",
  "optimization",
  "transformation",
  "excellence",
];

const WEAK_CTA = [
  "learn more",
  "click here",
  "check it out",
  "find out more",
  "contact us",
  "read more",
  "get in touch",
  "see more",
];

const CTA_VERBS = new Set([
  "try",
  "get",
  "start",
  "download",
  "join",
  "sign",
  "visit",
  "learn",
  "build",
  "make",
  "see",
  "watch",
  "book",
  "buy",
  "shop",
  "follow",
  "subscribe",
  "install",
  "plan",
  "create",
  "claim",
  "grab",
  "order",
  "save",
  "use",
  "stop",
  "meet",
  "open",
  "ask",
  "send",
  "share",
  "like",
  "comment",
  "tap",
  "swipe",
  "save",
  "go",
  "begin",
  "explore",
  "play",
  "read",
  "register",
  "reserve",
  "support",
]);

const WEAK_LINE_END = new Set([
  "a",
  "an",
  "the",
  "of",
  "to",
  "in",
  "on",
  "for",
  "and",
  "or",
  "but",
  "with",
  "your",
  "my",
  "our",
  "is",
  "at",
  "by",
  "from",
  "as",
  "that",
  "than",
  "so",
]);

const STOP = new Set(
  "the a an and or but of to in on for with at by from as is are was were be been it its this that these those you your we our they their i me my not no yes do does did have has had will would can could should may might more most less than then so if when while what which who how why all any each every into over under out up down off about just".split(
    " ",
  ),
);

const IRREGULAR_PARTICIPLES =
  "built made done seen kept known given taken found written shown run set put sold told held left lost paid sent spent thrown driven chosen broken forgotten hidden hit cut read";
const PARTICIPLE_EXCEPTIONS = new Set([
  "started",
  "excited",
  "ready",
  "used",
  "tired",
  "bored",
  "need",
  "needed",
  "going",
  "got",
]);

/** Emphasis markers (`**word**`) and hard line breaks are text styling, not words. */
export function plain(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
}

export function words(text: string): string[] {
  return plain(text).match(/[A-Za-z0-9$%€£][A-Za-z0-9'’$%€£.,-]*/g) ?? [];
}

export function wordCount(text: string): number {
  return words(text).length;
}

function sentences(text: string): string[] {
  return plain(text)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z0-9]/.test(s));
}

function has(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z-])${escaped}([^A-Za-z-]|$)`, "i").test(text);
}

function find(text: string, list: readonly string[]): string[] {
  const t = plain(text).toLowerCase();
  return list.filter((term) => has(t, term));
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function rewrite(rule: string): string {
  return rule;
}

type Place = { scene: CopyScene; text: string };

function allText(scene: CopyScene): Place[] {
  return [...scene.headline, ...scene.support].map((text) => ({ scene, text }));
}

function finding(
  rule: string,
  severity: Finding["severity"],
  scene: CopyScene | undefined,
  message: string,
  fix: string,
  details?: Record<string, unknown>,
): Finding {
  return {
    rule,
    source: "copy",
    severity,
    ...(scene ? { scene: scene.id, timeSec: round(scene.start) } : {}),
    message,
    fix,
    ...(details ? { details } : {}),
  };
}

/** The passive voice, found by "to be" plus a participle: "is built by", "was made", "are loved". */
export function passiveMatches(text: string): string[] {
  const t = plain(text);
  const out: string[] = [];
  const re = new RegExp(
    `\\b(?:is|are|was|were|be|been|being|get|gets|got)\\s+((?:\\w+ed)|(?:${IRREGULAR_PARTICIPLES.split(" ").join("|")}))\\b(?:\\s+by\\b)?`,
    "gi",
  );
  for (const m of t.matchAll(re)) {
    const participle = (m[1] ?? "").toLowerCase();
    if (PARTICIPLE_EXCEPTIONS.has(participle)) continue;
    out.push(m[0]);
  }
  return out;
}

/** A hard break in a line that ends on a weak word, leaves one tiny word or an orphaned last line. */
export function badBreaks(raw: string): string[] {
  const lines = raw
    .split(/\\n|\n/)
    .map((l) => plain(l))
    .filter(Boolean);
  if (lines.length < 2) return [];
  const problems: string[] = [];
  lines.forEach((line, i) => {
    const w = words(line);
    const last = (w[w.length - 1] ?? "").toLowerCase().replace(/[^a-z]/g, "");
    if (i < lines.length - 1 && WEAK_LINE_END.has(last)) {
      problems.push(`line ${i + 1} ends on "${last}"`);
    }
    if (w.length === 1 && (w[0] ?? "").length <= 3 && i > 0) {
      problems.push(`line ${i + 1} is the single short word "${w[0]}"`);
    }
  });
  const longest = Math.max(...lines.map((l) => l.length));
  const lastLine = lines[lines.length - 1] ?? "";
  if (lines.length >= 2 && lastLine.length < longest * 0.22 && lastLine.length <= 8) {
    problems.push(`the last line "${lastLine}" is far shorter than the rest (a ragged edge)`);
  }
  return problems;
}

export function startsWithVerb(text: string): boolean {
  const first = (words(text)[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return CTA_VERBS.has(first);
}

/** Which kind of hook a line is, so a film can see what it opens with. */
export function hookPattern(text: string): string {
  const t = plain(text);
  if (/\?\s*$/.test(t)) return "question";
  if (/\d/.test(t)) return "number";
  if (/^(stop|never|don'?t|quit|no more|forget)\b/i.test(t)) return "stop";
  if (/\b(you|your|you'?re)\b/i.test(t)) return "you";
  if (/^(meet|introducing|welcome|hi|hello|say hello)\b/i.test(t)) return "introduction";
  return "statement";
}

export function lintCopy(input: CopyInput): Finding[] {
  const out: Finding[] = [];
  const { scenes } = input;
  const brandWords = new Set(words(input.brand ?? "").map((w) => w.toLowerCase()));
  const first = scenes[0];
  const last = scenes[scenes.length - 1];

  for (const scene of scenes) {
    const places = allText(scene);
    const spokenPlace: Place[] = scene.spoken ? [{ scene, text: scene.spoken }] : [];

    // ---- filler, empty adjectives, jargon, passive voice: word level, per scene ------------------
    for (const { text } of [...places, ...spokenPlace]) {
      const filler = find(text, FILLER);
      if (filler.length > 0) {
        out.push(
          finding(
            "copy-filler",
            "warning",
            scene,
            `"${plain(text)}" uses filler: ${filler.map((f) => `"${f}"`).join(", ")}.`,
            rewrite(
              `Delete ${filler.map((f) => `"${f}"`).join(" and ")}. If the sentence still says the same thing, keep it deleted; if it does not, the sentence needs a number or an object instead.`,
            ),
            { words: filler },
          ),
        );
      }
      const jargon = find(text, JARGON);
      if (jargon.length > 0) {
        out.push(
          finding(
            "copy-jargon",
            "warning",
            scene,
            `"${plain(text)}" uses jargon: ${jargon.map((f) => `"${f}"`).join(", ")}.`,
            rewrite(
              `Say what it does in the words a customer would use. "${jargon[0]}" becomes the plain verb or the thing itself (for example "streamline" becomes "cut from ten steps to two").`,
            ),
            { words: jargon },
          ),
        );
      }
      const passive = passiveMatches(text);
      if (passive.length > 0) {
        out.push(
          finding(
            "copy-passive",
            "warning",
            scene,
            `"${plain(text)}" is passive ("${passive[0]}").`,
            rewrite(
              'Put the actor first and use an active verb: who does what. "Reports are generated by Streakly" becomes "Streakly writes your report".',
            ),
            { phrases: passive },
          ),
        );
      }
    }
    // Empty adjectives only count in the big text and the voice, where there is no room for them.
    for (const { text } of [...scene.headline.map((t) => ({ text: t })), ...spokenPlace]) {
      const adj = find(text, EMPTY_ADJECTIVES);
      const concrete = /\d/.test(text);
      if (adj.length >= 2 || (adj.length === 1 && !concrete && wordCount(text) <= 4)) {
        out.push(
          finding(
            "copy-empty-adjective",
            "warning",
            scene,
            `"${plain(text)}" leans on adjectives (${adj.map((a) => `"${a}"`).join(", ")}) instead of something concrete.`,
            rewrite(
              `Replace the adjective with the number, the object or the result it stands for: not "${adj[0]} planning" but "plan a week in 90 seconds".`,
            ),
            { words: adj },
          ),
        );
      }
      const abstract = find(text, ABSTRACT_NOUNS);
      if (abstract.length > 0 && !/\d/.test(text)) {
        out.push(
          finding(
            "copy-abstract-noun",
            "info",
            scene,
            `"${plain(text)}" is built on an abstract noun (${abstract.map((a) => `"${a}"`).join(", ")}).`,
            rewrite(
              'Name the thing a person can see or count. Not "more productivity" but "two extra hours a day".',
            ),
            { words: abstract },
          ),
        );
      }
    }

    // ---- sentence length ---------------------------------------------------------------------
    for (const { text } of [...places, ...spokenPlace]) {
      for (const s of sentences(text)) {
        if (wordCount(s) > COPY_LIMITS.sentenceWords) {
          out.push(
            finding(
              "copy-long-sentence",
              "warning",
              scene,
              `A ${wordCount(s)} word sentence: "${s}".`,
              rewrite(
                `Split it at the first "and", "which" or comma. A spoken sentence carries at most ${COPY_LIMITS.sentenceWords} words, one idea each.`,
              ),
              { words: wordCount(s) },
            ),
          );
        }
      }
    }

    // ---- one idea per scene --------------------------------------------------------------------
    const sentenceCount = Math.max(
      scene.headline.flatMap(sentences).length,
      scene.spoken ? sentences(scene.spoken).length : 0,
    );
    const headlineWords = scene.headline.reduce((n, h) => n + wordCount(h), 0);
    if (
      sentenceCount > COPY_LIMITS.sentencesPerScene ||
      headlineWords > COPY_LIMITS.headlineWords * 2
    ) {
      out.push(
        finding(
          "copy-one-idea",
          "warning",
          scene,
          `Scene "${scene.id}" carries ${sentenceCount} sentences and ${headlineWords} headline words: more than one idea.`,
          rewrite(
            "Pick the idea the viewer must keep and give the others their own scene, or cut them. One scene, one sentence of big text.",
          ),
          { sentences: sentenceCount, headlineWords },
        ),
      );
    }

    // ---- the word budget: spoken words per second -------------------------------------------
    if (scene.spoken) {
      const n = wordCount(scene.spoken);
      const seconds = Math.max(0.5, scene.duration - 0.5);
      const rate = n / seconds;
      const ratio = rate / input.wordsPerSecond;
      if (ratio > COPY_LIMITS.budgetWarn) {
        out.push(
          finding(
            "copy-word-budget",
            ratio > COPY_LIMITS.budgetError ? "error" : "warning",
            scene,
            `Scene "${scene.id}" speaks ${n} words in ${seconds.toFixed(1)} s (${rate.toFixed(1)} per second); this genre carries ${input.wordsPerSecond}.`,
            rewrite(
              `Cut to ${Math.floor(seconds * input.wordsPerSecond)} words or lengthen the scene to ${(n / input.wordsPerSecond + 0.5).toFixed(1)} s. Cut adjectives first, then the second clause.`,
            ),
            { words: n, seconds: round(seconds), wordsPerSecond: round(rate) },
          ),
        );
      }
    }

    // ---- line breaks --------------------------------------------------------------------------
    for (const raw of scene.headline) {
      const problems = badBreaks(raw);
      if (problems.length > 0) {
        out.push(
          finding(
            "copy-line-break",
            "warning",
            scene,
            `The line breaks in "${plain(raw)}" are awkward: ${problems.join("; ")}.`,
            rewrite(
              "Break at a phrase, never after a short function word (a, the, of, to, and). Keep lines within 30 percent of each other in length. Or remove the hard break and let the type engine balance it.",
            ),
            { problems },
          ),
        );
      }
    }
  }

  // ---- repeated words across the film ------------------------------------------------------
  const counts = new Map<string, { n: number; scenes: Set<string> }>();
  for (const scene of scenes) {
    for (const text of scene.headline) {
      const seen = new Set<string>();
      for (const w of words(text)) {
        const k = w.toLowerCase().replace(/[^a-z]/g, "");
        if (k.length < 4 || STOP.has(k) || brandWords.has(k)) continue;
        if (seen.has(k)) continue;
        seen.add(k);
        const e = counts.get(k) ?? { n: 0, scenes: new Set<string>() };
        e.n += 1;
        e.scenes.add(scene.id);
        counts.set(k, e);
      }
    }
  }
  for (const [word, e] of counts) {
    if (e.n >= COPY_LIMITS.repeatCount) {
      out.push(
        finding(
          "copy-repeated-word",
          "warning",
          undefined,
          `The word "${word}" is in the big text of ${e.n} scenes (${[...e.scenes].join(", ")}).`,
          rewrite(
            `Say it once, where it matters most, and use a different, more specific word in the others. A word repeated three times stops being a message and starts being a tic.`,
          ),
          { word, scenes: [...e.scenes] },
        ),
      );
    }
  }
  for (const scene of scenes) {
    for (const text of [...scene.headline, ...(scene.spoken ? [scene.spoken] : [])]) {
      const m = plain(text).match(/\b([A-Za-z']{2,})\s+\1\b/i);
      if (m) {
        out.push(
          finding(
            "copy-repeated-word",
            "warning",
            scene,
            `"${m[0]}" repeats a word in a row.`,
            rewrite("Delete the second one."),
          ),
        );
      }
    }
  }

  // ---- the hook ------------------------------------------------------------------------------
  if (first) {
    const hookText = first.headline[0] ?? first.spoken ?? "";
    if (hookText) {
      const n = wordCount(hookText);
      const pattern = hookPattern(hookText);
      if (n > COPY_LIMITS.hookWords) {
        out.push(
          finding(
            "copy-hook-long",
            "warning",
            first,
            `The hook "${plain(hookText)}" is ${n} words. A hook is read in 1.5 seconds, which is about ${COPY_LIMITS.hookWords}.`,
            rewrite(
              "Keep the noun and the verb, drop the rest. A hook is a promise, a sting or a number, never a sentence with a clause.",
            ),
            { words: n },
          ),
        );
      }
      if (pattern === "introduction" || brandWords.has(plain(hookText).toLowerCase())) {
        out.push(
          finding(
            "copy-hook-intro",
            "warning",
            first,
            `The film opens with an introduction ("${plain(hookText)}"), not a reason to watch.`,
            rewrite(
              'Open on the problem, the result or a number, and bring the name in at the reveal. "Meet Streakly" belongs to scene three.',
            ),
            { pattern },
          ),
        );
      }
    }
    const budget = Math.max(COPY_LIMITS.hookSeconds, 0);
    if (input.firstTextAt !== undefined && input.firstTextAt > budget) {
      out.push(
        finding(
          "copy-hook-slow",
          input.firstTextAt > input.hookWindow ? "error" : "warning",
          first,
          `The first words appear at ${input.firstTextAt.toFixed(2)} s. The hook has ${budget} s to be on screen and ${input.hookWindow} s to land.`,
          rewrite(
            `Start the first headline at 0 to 0.4 s: drop the lead in, shorten the entrance to 0.4 s, or start with the text already visible.`,
          ),
          { firstTextAt: round(input.firstTextAt) },
        ),
      );
    } else if (input.firstWordAt !== undefined && input.firstWordAt > 1.0) {
      out.push(
        finding(
          "copy-hook-slow",
          input.firstWordAt > input.hookWindow ? "error" : "warning",
          first,
          `The voice starts at ${input.firstWordAt.toFixed(2)} s, so the viewer hears nothing for the first ${input.firstWordAt.toFixed(1)} s.`,
          rewrite(
            "Set audio.voice.leadIn to 0.3 or less, so the first word lands inside the first second.",
          ),
          { firstWordAt: round(input.firstWordAt) },
        ),
      );
    }
  }

  // ---- the call to action -----------------------------------------------------------------------
  if (last && input.genre && CTA_GENRES.has(input.genre)) {
    const lastText = [...last.cta, ...last.headline, ...last.support];
    const ctaText = last.cta.length > 0 ? last.cta : last.headline;
    const verbless =
      !ctaText.some(startsWithVerb) &&
      !lastText.some((t) => /\b(try|get|start|join|follow|download|visit)\b/i.test(t));
    if (last.cta.length === 0 && verbless) {
      out.push(
        finding(
          "copy-cta-missing",
          "error",
          last,
          `The last scene ("${last.id}") never tells the viewer what to do.`,
          rewrite(
            'End on a verb and a place: "Try Streakly free" with the address under it. One action, held for at least 3 seconds.',
          ),
        ),
      );
    } else {
      const weak = lastText.flatMap((t) => find(t, WEAK_CTA));
      if (weak.length > 0) {
        out.push(
          finding(
            "copy-cta-weak",
            "warning",
            last,
            `The call to action "${weak[0]}" is vague.`,
            rewrite(
              'Name the action and the reward: "Start your streak free" beats "Learn more". Use the verb the viewer will do next.',
            ),
            { words: weak },
          ),
        );
      }
      const hasPlace =
        lastText.some((t) => /\.[a-z]{2,}\b|@\w+|\bapp store\b|\bgoogle play\b/i.test(t)) ||
        last.cta.length > 1;
      if (!hasPlace && input.genre !== "vertical-short") {
        out.push(
          finding(
            "copy-cta-no-place",
            "info",
            last,
            "The call to action has no destination (a web address, a store, a handle).",
            rewrite("Add where to go under the action: the shortest address that works."),
          ),
        );
      }
    }
  }

  // ---- numbers: proof is concrete ---------------------------------------------------------------
  if (input.genre === "product-launch" && scenes.length >= 5) {
    const anyNumber = scenes.some((s) => [...s.headline, ...s.support].some((t) => /\d/.test(t)));
    if (!anyNumber) {
      out.push(
        finding(
          "copy-no-number",
          "info",
          undefined,
          "No scene has a number in it.",
          rewrite(
            'Put one real number in the film: a count, a time saved, a percent. "Three taps" beats "easy".',
          ),
        ),
      );
    }
  }

  // ---- the whole film's word budget ---------------------------------------------------------
  const spokenTotal = scenes.reduce((n, s) => n + (s.spoken ? wordCount(s.spoken) : 0), 0);
  const totalSeconds = scenes.reduce((m, s) => Math.max(m, s.start + s.duration), 0);
  if (spokenTotal > 0 && totalSeconds > 0) {
    const rate = spokenTotal / totalSeconds;
    if (rate > input.wordsPerSecond * 1.1) {
      out.push(
        finding(
          "copy-word-budget",
          "warning",
          undefined,
          `The film speaks ${spokenTotal} words in ${totalSeconds.toFixed(1)} s (${rate.toFixed(2)} per second); this genre carries ${input.wordsPerSecond}.`,
          rewrite(
            `Cut to about ${Math.floor(totalSeconds * input.wordsPerSecond)} words, or the film gets no room to breathe.`,
          ),
          { words: spokenTotal, wordsPerSecond: round(rate) },
        ),
      );
    }
  }
  return out;
}

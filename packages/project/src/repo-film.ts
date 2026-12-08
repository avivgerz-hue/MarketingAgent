import type { VideoJson } from "@marketingagent/schema";
import {
  analyzeBrief,
  type Concept,
  type ConceptProblem,
  type ConceptScene,
  type ConceptsDoc,
  checkConcepts,
  conceptToVideo,
  scaffoldConcepts,
} from "./director.js";
import type { RepoFacts, RepoImage } from "./repo-scan.js";

// ---- words ---------------------------------------------------------------------------------------

const ENDS_BADLY =
  /\b(a|an|the|of|to|your|and|or|with|for|in|on|at|by|is|are|was|be|that|every|each|from|as|it|its)$/i;

/** Cuts text to `max` characters at a word, never ending on a word that wants another after it. */
export function cut(text: string, max: number): string {
  let out = text.replace(/\s+/g, " ").trim();
  if (out.length <= max) return out;
  out = out.slice(0, max);
  const at = out.lastIndexOf(" ");
  if (at > max * 0.5) out = out.slice(0, at);
  out = out.replace(/[,;:\s\-\u2013\u2014(]+$/, "");
  while (ENDS_BADLY.test(out) && out.includes(" ")) out = out.replace(/\s+\S+$/, "");
  return out;
}

/**
 * The first clause of a line, at most `max` words, ending on a word that can end a line. Copy the
 * film shows must be read twice in the hold, so what the repository wrote is cut down, never padded.
 */
export function brief(text: string, max: number, whole = false): string {
  const flat = text.replace(/\s+/g, " ").trim();
  // The first clause, unless it is too short to mean anything ("A simple, fast tool" is one thought).
  const parts = flat.split(/;|:| \u2013 | \u2014 | - | \(| that | which /);
  let clause = parts[0] ?? "";
  const commas = clause.split(",");
  let first = commas[0] ?? "";
  for (let k = 1; first.split(" ").length < 3 && k < commas.length; k++)
    first = `${first},${commas[k]}`;
  clause = first.replace(/,/g, "").replace(/\b(very|really|just|simply|extremely|quite)\s+/gi, "");
  const all = clause.split(" ").filter(Boolean);
  // `whole`: a line that does not fit is dropped, not cut in the middle of a thought.
  if (whole && all.length > max) return "";
  let words = all.slice(0, max);
  while (words.length > 1 && ENDS_BADLY.test(words.join(" "))) words = words.slice(0, -1);
  return words.join(" ").replace(/[.,;:!?\s-]+$/, "");
}

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** The line that opens the film: short enough to be said in the first second and a half. */
export function spokenHook(title: string, tagline: string): string {
  const claim = brief(tagline.replace(/^(an?|the)\s+/i, ""), 7);
  const both = `${title}. ${sentence(tagline)}`;
  if (wordCount(both) <= 7) return both;
  const words = claim.trim().split(/\s+/);
  const short = cut(words.slice(0, 7).join(" "), 60);
  const withTitle = `${title}. ${sentence(short)}`;
  const first = wordCount(withTitle) <= 7 ? withTitle : sentence(short);
  return first.replace(/^./, (c) => c.toUpperCase());
}

const sentence = (text: string): string => {
  const t = text.trim().replace(/[.!?]+$/, "");
  return t ? `${t}.` : "";
};

const lower = (text: string): string =>
  /^[A-Z][a-z]/.test(text) ? text[0]?.toLowerCase() + text.slice(1) : text;

/** How a license is said aloud. */
export function spokenLicense(spdx: string | undefined): string | undefined {
  if (!spdx) return undefined;
  const map: Record<string, string> = {
    MIT: "M I T",
    "MIT-0": "M I T",
    "Apache-2.0": "Apache two point oh",
    "BSD-2-Clause": "B S D",
    "BSD-3-Clause": "B S D",
    ISC: "I S C",
    Unlicense: "public domain",
    "CC0-1.0": "public domain",
  };
  return map[spdx] ?? spdx;
}

// ---- the brief -----------------------------------------------------------------------------------

export interface RepoFilmOptions {
  /** Seconds of the main film. Default 30. */
  length?: number | undefined;
  /** Seconds of the vertical short. Default 15. */
  shortLength?: number | undefined;
  /** Add the Made with end card. Default true for repo films. */
  madeWith?: boolean | undefined;
  /** Name shown on the Made with card. */
  madeWithName?: string | undefined;
  madeWithUrl?: string | undefined;
  /** Add the voice script. Default true. */
  voice?: boolean | undefined;
  /** The pack to use instead of the concept's. */
  pack?: string | undefined;
}

export function repoBrief(facts: RepoFacts, length: number): string {
  const kind = facts.cli
    ? "command line tool"
    : facts.ui
      ? "app"
      : facts.snippets.length > 0
        ? "library"
        : "project";
  const what = facts.tagline ? ` ${sentence(facts.tagline)}` : "";
  const lic = facts.license?.spdx
    ? ` It is open source under the ${facts.license.spdx} license.`
    : "";
  return `A ${length} second code walkthrough teaser for ${facts.title}, an open source ${kind}.${what}${lic} Show its real code and real output for developers. Calm, precise and confident.`;
}

// ---- scenes --------------------------------------------------------------------------------------

export interface RepoAsset {
  /** An absolute path in the repository. */
  from: string;
  /** The path inside the film project. */
  to: string;
  /** Pixels, when known. */
  width?: number | undefined;
  height?: number | undefined;
}

export interface RepoCapture {
  /** The manifest of a capture, relative to the project. */
  manifest: string;
}

interface Pieces {
  title: string;
  tagline: string;
  hookLine: string;
  features: { title: string; body: string }[];
  snippet?: { code: string; lang: string; file: string };
  cli?: { command: string; output: string[] };
  image?: { src: string; kind: "screenshot"; device: "browser" | "phone" };
  capture?: RepoCapture;
  proof?: { value: number; label: string; source?: string };
  ctaAction: string;
  ctaUrl: string;
  ctaLine: string;
}

export function pieces(
  facts: RepoFacts,
  image: RepoAsset | undefined,
  capture: RepoCapture | undefined,
): Pieces {
  const title = cut(facts.title, 24);
  const tagline = cut(facts.tagline || facts.readme?.tagline || `${title}, open source`, 100);
  const lic = spokenLicense(facts.license?.permissive ? facts.license.spdx : undefined);
  let features = (facts.readme?.features ?? [])
    .map((f) => ({ title: brief(f.title, 4), body: brief(f.body, 6, true) }))
    .filter((f) => f.title.length >= 4)
    .slice(0, 3);
  if (features.length < 2) {
    // Facts that are certain, when the README lists no features.
    const extra: { title: string; body: string }[] = [];
    if (facts.license?.permissive)
      extra.push({
        title: "Free and open source",
        body: `${facts.license.spdx} licensed`,
      });
    if (facts.install) extra.push({ title: "One line to start", body: brief(facts.install, 5) });
    if (facts.languages[0])
      extra.push({
        title: `Written in ${facts.languages[0].name}`,
        body: `${facts.languages[0].files} source files`,
      });
    if (facts.history && !facts.history.shallow && facts.history.commits >= 30)
      extra.push({
        title: "Actively built",
        body: `${facts.history.commits} commits so far`,
      });
    features = [...features, ...extra].slice(0, 3);
  }
  const snippet = facts.snippets[0]
    ? { code: facts.snippets[0].code, lang: facts.snippets[0].lang, file: facts.snippets[0].file }
    : undefined;
  const cli = facts.cli
    ? {
        command: facts.cli.command,
        output: facts.cli.output.slice(0, 7).map((l) => l.slice(0, 88)),
      }
    : undefined;
  const h = facts.history;
  const proof =
    h && !h.shallow && h.commits >= 30
      ? {
          value: h.commits,
          label: h.contributors > 1 ? `commits by ${h.contributors} people` : "commits in the open",
          ...(h.first ? { source: `Since ${h.first.slice(0, 4)}` } : {}),
        }
      : undefined;
  const ctaUrl = facts.url ? cut(facts.url, 46) : facts.name;
  const github = /github\.com/i.test(facts.url ?? "");
  const where = github ? "on GitHub" : "online";
  const single = facts.install && !/&&|;|\|/.test(facts.install) && facts.install.length <= 30;
  const ctaAction = single
    ? (facts.install as string)
    : github
      ? "Get it on GitHub"
      : "Try it today";
  return {
    title,
    tagline,
    hookLine: spokenHook(title, tagline),
    features,
    ...(snippet ? { snippet } : {}),
    ...(cli ? { cli } : {}),
    ...(image
      ? {
          image: {
            src: image.to,
            kind: "screenshot" as const,
            device: (image.width && image.height && image.width / image.height < 0.75
              ? "phone"
              : "browser") as "phone" | "browser",
          },
        }
      : {}),
    ...(capture ? { capture } : {}),
    ...(proof ? { proof } : {}),
    ctaAction,
    ctaUrl,
    ctaLine: `${lic ? `Free, ${lic} licensed. ` : "Free and open. "}Find ${title} ${where}.`,
  };
}

const joinList = (items: string[]): string =>
  items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** Splits code into two focus steps so the walkthrough has something to say. */
function focusFor(code: string, seconds: number): Record<string, unknown>[] {
  const n = code.split("\n").length;
  if (n < 3) return [];
  const mid = Math.ceil(n / 2);
  return [
    { lines: [[1, mid]], at: Math.max(1.2, seconds * 0.22) },
    { lines: [[mid + 1, n]], at: Math.max(2.4, seconds * 0.58) },
  ];
}

type Key = "ui" | "terminal" | "code" | "proof" | "benefits";

interface Draft {
  id: string;
  beat: string;
  template: string;
  weight: number;
  line: string;
  params: Record<string, unknown>;
}

export interface RepoCut {
  /** Scenes in order, with seconds that add up to the length. */
  scenes: ConceptScene[];
  /** What was left out and why. */
  left: string[];
}

/** The scenes of one cut: the hook, what it does, the real material, and the call to action. */
export function composeScenes(
  facts: RepoFacts,
  p: Pieces,
  length: number,
  kind: "film" | "short",
  options: {
    madeWith: boolean;
    madeWithName: string;
    madeWithUrl?: string | undefined;
    voice: boolean;
  },
): RepoCut {
  const left: string[] = [];
  const drafts: Draft[] = [];
  // The display type is big: a headline longer than about 26 characters wraps past its box.
  let claim = brief(p.tagline, 4);
  while (claim.length > 26 && claim.includes(" "))
    claim = claim.replace(/\s+\S+$/, "").replace(/[,;:\s-]+$/, "");
  while (ENDS_BADLY.test(claim) && claim.includes(" ")) claim = claim.replace(/\s+\S+$/, "");
  const claimWords = claim.split(" ");
  // The claim is the headline, its last two words in the accent; the name comes in as the eyebrow.
  const claimTitle =
    claimWords.length >= 4
      ? `${claimWords.slice(0, -2).join(" ")} **${claimWords.slice(-2).join(" ")}**`
      : `**${claim}**`;
  const hero = (): Draft => ({
    id: "hook",
    beat: "hook",
    template: "hero-title",
    weight: kind === "short" ? 3.5 : 4,
    line: p.hookLine,
    params: {
      eyebrow: cut(
        facts.license?.permissive ? `${p.title} \u00b7 ${facts.license.spdx}` : p.title,
        38,
      ),
      title: claimTitle,
      tone: "ground",
    },
  });
  drafts.push(hero());

  const benefits: Draft | undefined =
    p.features.length >= 2
      ? {
          id: "does",
          beat: "reveal",
          template: "benefit-list",
          weight: 5.5,
          line: `${joinList(p.features.slice(0, 3).map((f) => lower(f.title)))}.`.replace(
            /^./,
            (c) => c.toUpperCase(),
          ),
          params: {
            title:
              `What **${p.title}** does`.length <= 70
                ? `What **${p.title}** does`
                : "What it **does**",
            items: p.features.map((f) => ({
              title: f.title,
              ...(f.body ? { body: f.body } : {}),
            })),
          },
        }
      : undefined;

  const ui: Draft | undefined = p.capture
    ? {
        id: "ui",
        beat: "demo",
        template: "demo",
        weight: 7,
        line: `Here it is running, doing the real job.`,
        params: {
          capture: p.capture.manifest,
          device: "browser",
          url: cut(p.ctaUrl, 40),
          pace: "brisk",
        },
      }
    : p.image
      ? {
          id: "ui",
          beat: "demo",
          template: "product-reveal",
          weight: 5,
          line: `Here is the real thing.`,
          params: {
            headline: cut(`See **${p.title}** at work`, 70),
            subhead: brief(p.tagline, 7),
            device: p.image.device,
            screenshot: p.image.src,
            url: cut(p.ctaUrl, 40),
          },
        }
      : undefined;

  const terminal: Draft | undefined = p.cli
    ? {
        id: "terminal",
        beat: "walkthrough",
        template: "terminal-run",
        weight: 6,
        line: "Real commands. Real output.",
        params: {
          title: "terminal",
          headline: "Run it, see **this**",
          commands: [{ cmd: p.cli.command, output: p.cli.output }],
        },
      }
    : undefined;

  const code: Draft | undefined = p.snippet
    ? {
        id: "code",
        beat: "walkthrough",
        template: "code-block",
        weight: 6.5,
        line: "A few lines of real code do the job.",
        params: {
          file: cut(p.snippet.file, 38),
          lang: p.snippet.lang,
          headline: "The **real** code",
          code: p.snippet.code,
          focus: focusFor(p.snippet.code, 6),
        },
      }
    : undefined;

  const proof: Draft | undefined = p.proof
    ? {
        id: "proof",
        beat: "proof",
        template: "stat-proof",
        weight: 4.5,
        line: `${p.proof.value} commits, built in the open.`,
        params: {
          value: p.proof.value,
          label: cut(p.proof.label, 88),
          ...(p.proof.source ? { source: p.proof.source } : {}),
          tone: "accent",
        },
      }
    : undefined;

  // Priority for the middle of the film: the real interface, the real output, the real code, the proof.
  const order: [Key, Draft | undefined][] = [
    ["ui", ui],
    ["terminal", terminal],
    ["code", code],
    ["proof", proof],
  ];
  const middleLimit = kind === "short" ? 1 : length >= 40 ? 3 : 2;
  const chosen: Draft[] = [];
  for (const [key, d] of order) {
    if (!d) {
      left.push(`${key}: nothing in the repository to show`);
      continue;
    }
    if (chosen.length < middleLimit) chosen.push(d);
    else left.push(`${key}: there is room for ${middleLimit} in a ${length} second film`);
  }
  if (kind === "film" && benefits) drafts.push(benefits);
  else if (benefits) left.push("benefits: left out of the short");
  drafts.push(...chosen);

  const cta: Draft = {
    id: "cta",
    beat: "cta",
    template: "cta-end-card",
    weight: kind === "short" ? 3.5 : 4.5,
    line: p.ctaLine,
    params: {
      headline: cut(`Try **${p.title}** today`, 68),
      action: cut(p.ctaAction, 30),
      ...(p.ctaUrl ? { url: p.ctaUrl } : {}),
      tone: "accent",
    },
  };
  drafts.push(cta);
  const mw = options.madeWith ? 2.5 : 0;
  if (options.madeWith)
    drafts.push({
      id: "made-with",
      beat: "cta",
      template: "made-with",
      weight: mw,
      line: "",
      params: {
        name: options.madeWithName,
        ...(options.madeWithUrl ? { url: options.madeWithUrl } : {}),
        tone: "ground",
      },
    });

  // Seconds: the weights, scaled to the length, rounded to the half second, the last takes the rest.
  const total = drafts.reduce((s, d) => s + d.weight, 0);
  const seconds = drafts.map((d) => Math.max(1.5, Math.round((d.weight / total) * length * 2) / 2));
  const drift = Math.round((length - seconds.reduce((s, v) => s + v, 0)) * 2) / 2;
  const grow = drafts.findIndex((d) => d.id === (chosen[0]?.id ?? "does"));
  seconds[grow >= 0 ? grow : 0] = (seconds[grow >= 0 ? grow : 0] as number) + drift;

  return {
    scenes: drafts.map((d, i) => ({
      id: d.id,
      beat: d.beat,
      template: d.template,
      seconds: seconds[i] as number,
      line: options.voice ? d.line : "",
      params: d.params,
    })),
    left,
  };
}

// ---- the plan ------------------------------------------------------------------------------------

export interface RepoPlan {
  brief: string;
  doc: ConceptsDoc;
  concept: Concept;
  /** Why this concept was picked from the three. */
  picked: string;
  problems: ConceptProblem[];
  film: VideoJson;
  short: VideoJson;
  left: { film: string[]; short: string[] };
}

/**
 * Writes the brief, scaffolds three concepts with the director tools, picks one for the repository
 * and fills its scenes with the repository's own material. The scaffold decides the pack, mood and
 * energy; the facts decide every word and every picture.
 */
export function planRepoFilm(
  facts: RepoFacts,
  image: RepoAsset | undefined,
  capture: RepoCapture | undefined,
  options: RepoFilmOptions & { madeWithName: string },
): RepoPlan {
  const length = options.length ?? 30;
  const shortLength = options.shortLength ?? 15;
  const voice = options.voice !== false;
  const brief = repoBrief(facts, length);
  const analysis = analyzeBrief(brief);
  analysis.subject = { name: facts.title, category: facts.cli ? "command line tool" : "project" };
  const doc = scaffoldConcepts(brief, 3);
  doc.analysis = { ...doc.analysis, subject: analysis.subject };
  // A real interface tells a before and after; a tool with a clear claim leads with the claim.
  const wantsTransform = Boolean(capture || image);
  const concept =
    (wantsTransform
      ? doc.concepts.find((c) => c.id.startsWith("transform"))
      : doc.concepts.find((c) => c.id.startsWith("bold"))) ?? (doc.concepts[0] as Concept);
  const picked = wantsTransform
    ? `${concept.id}: the repository has a real interface, so the film shows it before and after`
    : `${concept.id}: the repository has a clear claim and real code, so the film opens on the claim`;
  const p = pieces(facts, image, capture);
  const mw = {
    madeWith: options.madeWith !== false,
    madeWithName: options.madeWithName,
    madeWithUrl: options.madeWithUrl,
    voice,
  };
  const film = composeScenes(facts, p, length, "film", mw);
  const short = composeScenes(facts, p, shortLength, "short", mw);
  const hook = film.scenes[0] as ConceptScene;
  concept.title = `${p.title}, in its own words`;
  concept.logline = `${p.title} ${lower(p.tagline)}, shown with its own real code and output instead of mock-ups.`;
  concept.metaphor = "The real repository on screen: real code, real output, nothing staged";
  concept.hook = {
    pattern: concept.hookOptions[0]?.id ?? "claim",
    // what the viewer reads in the first scene: the claim on the screen
    text: String(hook.params.title ?? p.hookLine).replace(/\*\*/g, ""),
    seconds: hook.seconds,
  };
  concept.structure = film.scenes.map((s) => s.id).join(", ");
  concept.scenes = film.scenes;
  if (options.pack) concept.pack = options.pack;
  doc.chosen = concept.id;
  // Only this concept is judged: the others stay as the scaffold left them.
  const problems = checkConcepts({ ...doc, concepts: [concept] }).filter(
    (x) => !x.rule.startsWith("concepts-") && (voice || x.rule !== "concept-no-voice"),
  );
  const videoShort = (() => {
    const shortConcept: Concept = { ...concept, scenes: short.scenes };
    const v = conceptToVideo(doc, shortConcept, `${facts.title}-short`) as unknown as {
      meta: { aspects: string[]; genre?: string };
    };
    v.meta.aspects = ["9:16"];
    v.meta.genre = "vertical-short";
    return v as unknown as VideoJson;
  })();
  const videoFilm = conceptToVideo(doc, concept, facts.title) as unknown as {
    meta: { aspects: string[] };
  };
  videoFilm.meta.aspects = ["16:9", "9:16"];
  return {
    brief,
    doc,
    concept,
    picked,
    problems,
    film: videoFilm as unknown as VideoJson,
    short: videoShort,
    left: { film: film.left, short: short.left },
  };
}

/** The first raster image worth showing: a real screenshot, not a logo, a badge or a vector. */
export function pickImage(images: RepoImage[]): RepoImage | undefined {
  return (
    images.find((i) => i.file && i.kind === "screenshot" && /\.(png|jpe?g|webp)$/i.test(i.file)) ??
    images.find((i) => i.file && i.kind === "gif")
  );
}

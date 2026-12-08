/**
 * Turns a brief into a video.json, deterministically, with no model in the loop: the genre's
 * playbook plans the scenes (`planGenre`), each beat takes the first template this builder knows,
 * and the campaign's copy fills it. It is the stand in for an agent that follows the skill.
 */
import {
  getTemplate,
  listStylePacks,
  loadGenre,
  loadStylePack,
  planGenre,
} from "@marketingagent/scenes";
import { SUBJECTS } from "./subjects.mjs";

const spread = (list, i) => list[i % list.length];
const tone = (i) => spread(["ground", "ground", "lift"], i);
/** Puts the last word of a line in the accent color: "Your week, fitted." becomes "Your week, **fitted.**". */
const emphasise = (text) => text.replace(/(\S+)$/, "**$1**");

const example = (id) => structuredClone(getTemplate(id).example);

/** What each template needs, filled from the campaign. `n` counts uses of the template so far. */
const MAKERS = {
  "hero-title": (s, n, _brief, planned, legacy) =>
    planned?.beat === "hook" && !legacy
      ? // a hook is a promise the viewer wants kept, not an introduction (references/director.md)
        { title: emphasise(s.tagline), tone: tone(n) }
      : {
          eyebrow: n === 0 ? "Introducing" : "Meet",
          title: `Meet **${s.name}**`,
          subtitle: s.tagline,
          tone: tone(n),
        },
  "problem-statement": (s) => ({ statement: s.problem.statement }),
  "product-reveal": (s) => ({
    headline: "Everything in **one view**",
    subhead: s.tagline,
    device: s.device.kind,
    screen: s.device.screen,
  }),
  "feature-callout": (s, n) => {
    const f = spread(s.features, n);
    return {
      variant: spread(["split", "reverse", "stacked"], n),
      eyebrow: `Feature 0${(n % 3) + 1}`,
      title: f.title,
      icon: f.icon,
    };
  },
  "benefit-list": (s) => ({
    title: `Why teams **switch**`,
    items: s.features.map((f) => ({ title: f.short, icon: f.icon })),
  }),
  "stat-proof": (s) => ({ ...s.proof, tone: "accent" }),
  "cta-end-card": (s) => ({ ...s.cta, tone: "accent" }),
  comparison: (s) => ({
    title: "Before and after",
    leftLabel: "Before",
    rightLabel: `With ${s.name}`,
    left: s.compare.left,
    right: s.compare.right,
  }),
  chart: (s) => ({
    kind: s.chart.kind,
    insight: s.chart.insight,
    title: s.chart.title,
    data: s.chart.rows,
    format: s.chart.format,
    unit: s.chart.unit,
    highlight: s.chart.highlight,
    source: s.chart.source,
  }),
  "big-number": (s) => ({
    value: s.bigNumber.value,
    prefix: s.bigNumber.prefix,
    label: s.bigNumber.label,
    change: s.bigNumber.change,
    context: s.bigNumber.context,
  }),
  "insight-callout": (s) => s.insight,
  "concept-card": (s, n) => ({
    eyebrow: `Idea ${n + 1}`,
    term: s.concept.term,
    definition: s.concept.definition,
    icon: s.concept.icon,
  }),
  diagram: (s) => s.diagram,
  "icon-grid": (s) => s.grid,
  metaphor: (s) => s.metaphor,
  recap: (s) => s.recap,
  "statement-reveal": (s) => ({ text: s.kinetic.statement, stagger: 0.14 }),
  "kinetic-stack": (s) => ({
    lines: s.kinetic.lines.map((text, i) => ({ text, ...(i === 1 ? { accent: true } : {}) })),
  }),
  "scale-punch": (s) => ({
    words: s.kinetic.words.map((text, i) => ({ text, ...(i === 2 ? { accent: true } : {}) })),
  }),
  "word-swap": (s) => s.kinetic.swap,
  "split-screen": (s) => ({
    left: { text: s.kinetic.split.left, tone: "ink" },
    right: { text: s.kinetic.split.right, tone: "accent" },
    versus: s.kinetic.split.versus,
  }),
  "hook-card": (s) => ({ pattern: "claim", tag: s.short.tag, hook: s.short.hook, tone: "accent" }),
  "beat-card": (s, n) => ({ number: n + 1, headline: spread(s.short.beats, n).headline }),
  "follow-card": (s) => ({
    line: `That was **${s.name}**.`,
    handle: s.short.handle,
    action: s.short.action,
    tone: "accent",
  }),
  "loop-card": (s) => ({ text: s.short.loop, hook: s.short.hook, tone: "accent" }),
  "logo-reveal": (s, n) => ({
    style: spread(["stroke", "mask", "assemble"], n),
    text: s.logo.text,
    d: s.logo.d,
    tagline: s.logo.tagline,
    at: 1.4,
  }),
  "logo-outro": (s) => ({
    style: "stroke",
    text: s.logo.text,
    d: s.logo.d,
    url: s.logo.url,
    tone: "ground",
  }),
  "code-block": (s) => ({
    file: s.code.file,
    lang: s.code.lang,
    headline: s.code.headline,
    code: s.code.code,
    focus: s.code.focus,
  }),
  "code-diff": (s) => ({
    file: s.code.file,
    lang: s.code.lang,
    headline: "One line to **fix it**",
    diff: s.code.diff,
    at: 1.8,
  }),
  "terminal-run": (s) => ({
    title: s.code.terminal.title,
    headline: `Run **${s.name}**`,
    commands: s.code.terminal.commands,
  }),
  "file-tree": (s) => ({
    root: s.name.toLowerCase().split(" ")[0],
    headline: "What is **in the folder**",
    paths: s.code.tree,
    highlight: [s.code.tree[0]],
  }),
  // M10: the new genres. Each template's own example is a complete, valid set of params, and the
  // campaign's title and lines replace the ones that name the subject.
  "trailer-cold-open": (s, _n, _brief, planned) => ({
    atmosphere: "monolith",
    line: s.trailer.open,
    duration: planned.seconds,
  }),
  "trailer-card": (s, n) => ({ text: s.trailer.cards[n % s.trailer.cards.length], slam: true }),
  "trailer-title-3d": (s) => ({ title: s.trailer.title, tagline: s.trailer.tagline }),
  "trailer-stinger": (s) => ({ ...example("trailer-stinger"), line: s.trailer.stinger }),
  "title-name-cards": () => example("title-name-cards"),
  "credits-crawl": () => example("credits-crawl"),
  "comedy-two-shot": () => example("comedy-two-shot"),
  "comedy-single": () => example("comedy-single"),
  "comedy-reaction": () => example("comedy-reaction"),
  "comedy-title": (s) => ({ ...example("comedy-title"), title: s.comedy.title }),
  "whiteboard-board": (s) => s.board,
  "invitation-open": (s) => ({ ...example("invitation-open"), ...s.invite.open }),
  "invitation-details": (s) => ({ ...example("invitation-details"), ...s.invite.details }),
  "invitation-rsvp": (s) => ({ ...example("invitation-rsvp"), ...s.invite.rsvp }),
  "math-formula": (s) => ({
    headline: `The **idea** behind ${s.name}`,
    tex: s.code.tex,
    caption: s.code.caption,
  }),
};

/** When a beat's own templates are not buildable without assets, these stand in, per genre. */
const FALLBACK = { "app-demo": ["product-reveal", "feature-callout"] };

/** Builds the video.json for a brief. */
export function buildVideo(brief, subjects = SUBJECTS, options = {}) {
  const s = subjects[brief.subject];
  if (!s) throw new Error(`Unknown subject "${brief.subject}" in ${brief.id}.`);
  const playbook = loadGenre(brief.genre);
  const pack = loadStylePack(brief.style);
  let plan = planGenre(brief.genre, brief.duration);
  if (brief.genre === "logo-sting") {
    // A sting is one reveal and one outro, not seven beats of a second each.
    plan = {
      total: brief.duration,
      scenes: [
        {
          beat: "reveal",
          name: "Reveal",
          templates: ["logo-reveal"],
          seconds: Number((brief.duration * 0.68).toFixed(2)),
          purpose: "",
          hold: true,
        },
        {
          beat: "outro",
          name: "Outro",
          templates: ["logo-outro"],
          seconds: Number((brief.duration * 0.32).toFixed(2)),
          purpose: "",
        },
      ],
    };
  }
  if (brief.recipe) {
    // A fixed list of templates, for films that are not the genre's whole arc (a title sequence, one board).
    const total = brief.recipe.reduce((n, r) => n + r.seconds, 0);
    plan = {
      total,
      scenes: brief.recipe.map((r, i) => ({
        beat: r.template.replace(/[^a-z0-9]/g, ""),
        name: r.template,
        templates: [r.template],
        seconds: r.seconds,
        purpose: "",
        ...(r.hold || i === 0 ? { hold: r.hold === true } : {}),
      })),
    };
  }
  const shortest = Math.min(...plan.scenes.map((p) => p.seconds));
  const overlap = Number(Math.min(pack.motion.transitionSec, shortest * 0.4).toFixed(2));
  const used = new Map();
  const scenes = plan.scenes.map((planned, i) => {
    const options = [...planned.templates, ...(FALLBACK[brief.genre] ?? [])];
    const template = options.find((t) => MAKERS[t]);
    if (!template)
      throw new Error(
        `${brief.id}: no buildable template for beat ${planned.beat} (${planned.templates.join(", ")}).`,
      );
    const n = used.get(template) ?? 0;
    used.set(template, n + 1);
    const last = i === plan.scenes.length - 1;
    return {
      id: `${planned.beat}${n > 0 || plan.scenes.filter((p) => p.beat === planned.beat).length > 1 ? `-${i + 1}` : ""}`.replace(
        /[^a-z0-9-]/g,
        "",
      ),
      template,
      params: MAKERS[template](s, n, brief, planned, options.legacy === true),
      duration: Number((planned.seconds + (last ? 0 : overlap)).toFixed(3)),
      // The logo holds on purpose: the stillness is the sting's payoff.
      ...(planned.hold ? { hold: true } : {}),
      ...(last ? {} : { transitionOut: { type: "auto", duration: overlap } }),
    };
  });
  const music = playbook.music;
  const audio =
    brief.audio === "none"
      ? undefined
      : {
          music: {
            mood: music.mood,
            seed: brief.seed,
            ...(["arc", "steady", "build", "peak-early", "calm"].includes(music.energy)
              ? { energy: music.energy }
              : {}),
            level: 0,
          },
          sfx: { density: playbook.sfx },
          master: { target: "social" },
        };
  return {
    schema: 1,
    meta: {
      id: brief.id,
      title: `${s.name}: ${brief.genre}`,
      fps: 30,
      aspects: [brief.aspect],
      seed: brief.seed,
      genre: brief.genre,
    },
    style: { pack: brief.style },
    ...(audio ? { audio } : {}),
    scenes,
  };
}

export const listPacks = () => listStylePacks();

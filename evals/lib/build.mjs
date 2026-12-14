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
          ...((planned?.seconds ?? 99) < 4.5 ? {} : { subtitle: s.tagline }),
          tone: tone(n),
        },
  "problem-statement": (s) => ({ statement: s.problem.statement }),
  "product-reveal": (s) => ({
    headline: "Everything in **one view**",
    subhead: s.reveal,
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
    items: s.benefits.map((title, i) => ({ title, icon: s.features[i % s.features.length].icon })),
  }),
  "stat-proof": (s) => ({ ...s.proof, tone: "accent" }),
  "cta-end-card": (s) => ({ ...s.cta, tone: "accent" }),
  comparison: (s) => ({
    leftLabel: "Before",
    rightLabel: "After",
    left: s.shortCompare.left,
    right: s.shortCompare.right,
  }),
  chart: (s, n) => {
    const c = nth(s.chart, s.charts, n);
    return {
      kind: c.kind,
      insight: c.insight,
      title: c.title,
      data: c.rows,
      format: c.format,
      unit: c.unit,
      highlight: c.highlight,
      source: c.source,
    };
  },
  "big-number": (s, _n, brief, planned) => ({
    value: s.bigNumber.value,
    prefix: s.bigNumber.prefix,
    label: s.bigNumber.label,
    // a short card holds the number and what it measures, nothing to read besides
    ...(brief?.genre === "vertical-short" || (planned?.seconds ?? 99) < 6
      ? {}
      : { change: s.bigNumber.change, context: s.bigNumber.context }),
  }),
  "insight-callout": (s, n) => nth(s.insight, s.insights, n),
  "concept-card": (s, n) => {
    const c = nth(s.concept, s.concepts, n);
    return { eyebrow: `Idea ${n + 1}`, term: c.term, definition: c.definition, icon: c.icon };
  },
  diagram: (s, n) => nth(s.diagram, s.diagrams, n),
  "icon-grid": (s) => s.grid,
  metaphor: (s) => s.metaphor,
  recap: (s) => s.recap,
  "statement-reveal": (s, n) => ({
    text: nth(s.kinetic.statement, s.kinetic.statements, n),
    stagger: 0.14,
  }),
  "kinetic-stack": (s, n) => ({
    lines: nth(s.kinetic.lines, s.kinetic.stacks, n).map((text, i) => ({
      text,
      ...(i === 1 ? { accent: true } : {}),
    })),
  }),
  "scale-punch": (s, n) => ({
    words: nth(s.kinetic.words, s.kinetic.punches, n).map((text, i) => ({
      text,
      ...(i === 2 ? { accent: true } : {}),
    })),
  }),
  "word-swap": (s) => s.kinetic.swap,
  "split-screen": (s) => ({
    left: { text: s.kinetic.split.left, tone: "ink" },
    right: { text: s.kinetic.split.right, tone: "accent" },
    versus: s.kinetic.split.versus,
  }),
  "hook-card": (s) => ({ pattern: "claim", tag: s.short.tag, hook: s.short.hook, tone: "accent" }),
  "beat-card": (s, n, _brief, planned, legacy) =>
    planned?.beat === "payoff" && s.short.payoff
      ? { number: s.short.beats.length + 1, headline: s.short.payoff }
      : legacy
        ? { number: n + 1, headline: spread(s.short.beats, n).headline }
        : // the support line is the card's second beat: a short holds a card only while it says more
          {
            number: n + 1,
            headline: spread(s.short.beats, n).headline,
            support: spread(s.short.beats, n).support,
          },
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
  "code-block": (s, n) => {
    const c = nth(s.code, s.code.blocks, n);
    return { file: c.file, lang: c.lang, headline: c.headline, code: c.code, focus: c.focus };
  },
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
    headline: "What is in the **folder**",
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

/** How many distinct scenes a template can make from one campaign. Templates not listed make one. */
const ITEMS = {
  "beat-card": (s) => s.short.beats.length,
  "beat-card@payoff": (s) => (s.short.payoff ? 1 : 0),
  "feature-callout": (s) => s.features.length,
  "trailer-card": (s) => s.trailer.cards.length,
  "code-block": (s) => 1 + (s.code.blocks?.length ?? 0),
  chart: (s) => 1 + (s.charts?.length ?? 0),
  "insight-callout": (s) => 1 + (s.insights?.length ?? 0),
  diagram: (s) => 1 + (s.diagrams?.length ?? 0),
  "concept-card": (s) => 1 + (s.concepts?.length ?? 0),
  "statement-reveal": (s) => 1 + (s.kinetic.statements?.length ?? 0),
  "kinetic-stack": (s) => 1 + (s.kinetic.stacks?.length ?? 0),
  "scale-punch": (s) => 1 + (s.kinetic.punches?.length ?? 0),
};

/** The payoff of a short is its own line, not another point card. */
const slot = (template, beat) =>
  template === "beat-card" && beat === "payoff" ? "beat-card@payoff" : template;
const budget = (template, beat, s) => ITEMS[slot(template, beat)]?.(s) ?? 1;
/** The n-th of a list whose first entry is the campaign's own and the rest are `more`. */
const nth = (first, more, n) => (n === 0 ? first : (more?.[n - 1] ?? first));

const buildable = (templates, genre) =>
  [...new Set([...templates, ...(FALLBACK[genre] ?? [])])].filter((t) => MAKERS[t]);

/**
 * The template for the next scene of a beat: the best one that still has an unused item in the
 * whole film, so a payoff never reuses a line a point card already said.
 */
function pick(known, k, s, used, beat) {
  const fresh = known.find((t) => (used.get(slot(t, beat)) ?? 0) < budget(t, beat, s));
  return fresh ?? known[k % known.length];
}

/**
 * Plans the film with the real number of things the campaign has to say per beat. Beats share
 * templates (a payoff and the points both use beat cards), so it plans, counts what ran out, and
 * plans again with the smaller numbers.
 */
function planWithItems(brief, playbook, s) {
  const items = {};
  for (const beat of playbook.beats) {
    const known = buildable(beat.templates, brief.genre);
    if (known.length) items[beat.id] = known.reduce((n, t) => n + budget(t, beat.id, s), 0);
  }
  let plan = planGenre(brief.genre, brief.duration, { items });
  for (let round = 0; round < 4; round += 1) {
    const used = new Map();
    const short = {};
    for (const planned of plan.scenes) {
      const known = roomyFor(buildable(planned.templates, brief.genre), planned);
      const t = known.find(
        (x) => (used.get(slot(x, planned.beat)) ?? 0) < budget(x, planned.beat, s),
      );
      if (t) used.set(slot(t, planned.beat), (used.get(slot(t, planned.beat)) ?? 0) + 1);
      else short[planned.beat] = (short[planned.beat] ?? 0) + 1;
    }
    if (Object.keys(short).length === 0) break;
    for (const [beat, missing] of Object.entries(short)) {
      const have = plan.scenes.filter((p) => p.beat === beat).length;
      items[beat] = Math.max(1, have - missing);
    }
    plan = planGenre(brief.genre, brief.duration, { items });
  }
  return plan;
}

/** Templates that carry a lot of words need a scene long enough to read them twice. */
const MIN_SECONDS = { comparison: 7, diagram: 8 };
/** A director does not put two columns of text on a card that is only up for a few seconds. */
function roomyFor(templates, planned) {
  const roomy = templates.filter((x) => planned.seconds >= (MIN_SECONDS[x] ?? 0));
  return roomy.length > 0 ? roomy : templates;
}

/** Builds the video.json for a brief. */
export function buildVideo(brief, subjects = SUBJECTS, options = {}) {
  const s = subjects[brief.subject];
  if (!s) throw new Error(`Unknown subject "${brief.subject}" in ${brief.id}.`);
  const playbook = loadGenre(brief.genre);
  const pack = loadStylePack(brief.style);
  // A beat gets no more scenes than the campaign has distinct lines for it (R1): a film that runs
  // out of things to say is shorter, it does not cycle the same three cards.
  let plan =
    options.legacy === true
      ? planGenre(brief.genre, brief.duration)
      : planWithItems(brief, playbook, s);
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
  const beatUses = new Map();
  const scenes = plan.scenes.map((planned, i) => {
    const known = roomyFor(buildable(planned.templates, brief.genre), planned);
    // A real director uses every template a beat allows before showing one twice (R1); the legacy
    // pipeline always took the first.
    const k = beatUses.get(planned.beat) ?? 0;
    beatUses.set(planned.beat, k + 1);
    const template = options.legacy === true ? known[0] : pick(known, k, s, used, planned.beat);
    if (!template)
      throw new Error(
        `${brief.id}: no buildable template for beat ${planned.beat} (${planned.templates.join(", ")}).`,
      );
    const key = options.legacy === true ? template : slot(template, planned.beat);
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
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

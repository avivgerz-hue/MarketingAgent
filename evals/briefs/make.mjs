#!/usr/bin/env node
/**
 * Writes the eval briefs: eight genres by five campaigns, each with its own shape, length and
 * style, and the properties a finished film must have. Run it after changing a genre playbook.
 *
 *   node evals/briefs/make.mjs
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGenre } from "@marketingagent/scenes";
import { SUBJECT_IDS, SUBJECTS } from "../lib/subjects.mjs";

const root = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(root)) if (f.endsWith(".json")) rmSync(join(root, f));

const GENRES = [
  "product-launch",
  "app-demo",
  "explainer",
  "kinetic-type",
  "vertical-short",
  "data-story",
  "logo-sting",
  "code-walkthrough",
];
/** What each genre's film must contain, as component names found in the compiled layers. */
const MUST = {
  "product-launch": ["hook", "cta"],
  "app-demo": ["hook", "device"],
  explainer: ["hook"],
  "kinetic-type": ["hook"],
  "vertical-short": ["hook"],
  "data-story": ["hook", "chart"],
  "logo-sting": ["logo"],
  "code-walkthrough": ["hook", "code"],
};
const ASPECT_CYCLE = { "vertical-short": ["9:16", "9:16", "9:16", "9:16", "9:16"] };

let seed = 100;
const briefs = [];
for (const genre of GENRES) {
  const playbook = loadGenre(genre);
  const allowed = playbook.durations.allowed;
  const styles = [...playbook.styles.recommended];
  const quickDuration = [...allowed].reverse().find((d) => d <= 30) ?? allowed[0];
  SUBJECT_IDS.forEach((subject, i) => {
    const s = SUBJECTS[subject];
    // the first campaign of each genre is the quick one: the shortest length at most 30 s, 16:9 or the genre's own shape
    const duration = i === 0 ? quickDuration : (allowed[(i * 2) % allowed.length] ?? allowed[0]);
    const aspects = ASPECT_CYCLE[genre] ?? [
      playbook.aspects.primary,
      playbook.aspects.primary,
      ...playbook.aspects.also,
      "9:16",
      "1:1",
    ];
    const aspect = i === 0 ? playbook.aspects.primary : aspects[i % aspects.length];
    const style = i === 0 ? styles[0] : styles[i % styles.length];
    seed += 1;
    briefs.push({
      id: `${genre}-${subject}`,
      brief: `A ${duration} second ${genre.replace("-", " ")} for ${s.name}, ${s.pitch}.`,
      genre,
      subject,
      aspect,
      duration,
      style,
      audio: "music",
      seed,
      quick: i === 0,
      expect: {
        durationSec: [Number((duration * 0.85).toFixed(1)), Number((duration * 1.1).toFixed(1))],
        aspect,
        genre,
        mustHave: MUST[genre],
      },
    });
  });
}
// Briefs that start from real material. They run in the full subset only: the capture and the repo
// read need a browser, and their copy comes from the material, not from a campaign.
const REAL = [
  {
    id: "app-demo-fieldnotes",
    brief: "A 30 second app demo for Fieldnotes, a notes app, captured from the real running app.",
    genre: "app-demo",
    subject: "fieldnotes",
    style: "soft-gradient-saas",
    mustHave: ["hook", "device"],
    source: {
      kind: "capture-demo",
      dir: "examples/demo-app",
      video: "film/video.json",
      flow: "flow.yaml",
      target: "site",
    },
  },
  {
    id: "repo-pocket",
    brief: "A 30 second film for Pocket, a tiny key value store, made from its repository.",
    genre: "code-walkthrough",
    subject: "pocket",
    style: "swiss-minimal",
    mustHave: ["hook", "cta"],
    source: { kind: "repo", dir: "evals/fixtures/pocket" },
  },
  {
    id: "repo-fieldnotes",
    brief: "A 30 second film for Fieldnotes, a notes app, made from its repository and its page.",
    genre: "code-walkthrough",
    subject: "fieldnotes-repo",
    style: "cinematic-dark",
    mustHave: ["hook", "cta"],
    source: { kind: "repo", dir: "examples/demo-app" },
  },
];
for (const r of REAL) {
  seed += 1;
  briefs.push({
    id: r.id,
    brief: r.brief,
    genre: r.genre,
    subject: r.subject,
    aspect: "16:9",
    duration: 30,
    style: r.style,
    audio: "music",
    seed,
    quick: false,
    source: r.source,
    expect: {
      durationSec: [25.5, 33],
      aspect: "16:9",
      genre: r.genre,
      mustHave: r.mustHave,
    },
  });
}
for (const b of briefs)
  writeFileSync(join(root, `${b.id}.json`), `${JSON.stringify(b, null, 2)}\n`);
console.log(`wrote ${briefs.length} briefs (${briefs.filter((b) => b.quick).length} quick)`);

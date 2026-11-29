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
for (const b of briefs)
  writeFileSync(join(root, `${b.id}.json`), `${JSON.stringify(b, null, 2)}\n`);
console.log(`wrote ${briefs.length} briefs (${briefs.filter((b) => b.quick).length} quick)`);

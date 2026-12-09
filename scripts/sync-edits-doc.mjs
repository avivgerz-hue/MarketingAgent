#!/usr/bin/env node
/**
 * Writes skills/marketingagent/references/edits.md from the edit vocabulary in
 * packages/project/src/edits, so the page the agent reads and the requests the tool understands
 * cannot disagree.
 *
 *   node scripts/sync-edits-doc.mjs          rewrite the page
 *   node scripts/sync-edits-doc.mjs --check  exit 1 when it is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { EDIT_ENTRIES } from "@marketingagent/project";

const file = fileURLToPath(
  new URL("../skills/marketingagent/references/edits.md", import.meta.url),
);

const TITLES = {
  pace: "Pace and length",
  tone: "Tone",
  type: "Type",
  color: "Color",
  style: "Style packs",
  format: "Shape and delivery",
  audio: "Sound",
  captions: "Captions",
  copy: "Words",
  camera: "Camera and transitions",
  finish: "Finish (grain, glow, bars)",
  structure: "Structure",
};

export function editsMarkdown() {
  const groups = new Map();
  for (const e of EDIT_ENTRIES) {
    const list = groups.get(e.category) ?? [];
    list.push(e);
    groups.set(e.category, list);
  }
  const sections = [...groups]
    .sort((a, b) => Object.keys(TITLES).indexOf(a[0]) - Object.keys(TITLES).indexOf(b[0]))
    .map(([category, entries]) => {
      const rows = entries.map(
        (e) =>
          `| ${e.examples.map((x) => `"${x}"`).join("<br>")} | ${e.does.replace(/\|/g, "/")} |`,
      );
      return `### ${TITLES[category] ?? category}\n\n| Say | What changes |\n| --- | --- |\n${rows.join("\n")}`;
    });
  return `${HEAD}\n${sections.join("\n\n")}\n\n${TAIL}`;
}

const HEAD = `# Edits

Generated from \`packages/project/src/edits\` by \`node scripts/sync-edits-doc.mjs\`. Do not edit by hand.

\`marketingagent edit "<request>"\` turns a plain request into concrete changes to \`video.json\`. It is the
fast path for changing a finished film: it changes **only what was asked**, proves it, records a version and
tells you which generated files are now out of date. Editing \`video.json\` by hand still works and is
recorded as a version too.

\`\`\`
marketingagent edit "make it punchier" --dry-run    # see the exact changes first
marketingagent edit "make it punchier"              # apply, saved as a version
marketingagent edit "switch to Retro Synthwave and make it vertical" --render
marketingagent edit --list                          # every request
marketingagent versions                             # history, one line each
marketingagent diff 2 3                             # fields, scenes and a side by side sheet
marketingagent restore 2                            # bring a version back (as a new one)
\`\`\`

## How a request is read

- Words are matched to the entries below. Several requests in one sentence are split at "and", "then", commas and
  semicolons (never inside quotes): "switch to retro synthwave and make it vertical" is two edits, applied in order.
- A request nothing matches is **refused with the closest requests**, never guessed at.
- Put exact copy in quotes: \`edit 'new CTA "Start your free trial"'\`.
- Scene names work where a scene is meant: \`give the intro 2 more seconds\`, \`remove scene 3\`, \`trim the last scene by 1 second\`.

## The change guard

After every edit the tool compiles the film before and after and compares the content hash of every scene.
A scene the request was not meant to change must keep its hash, and the edit is **refused** (nothing is written)
when one moves. So a sound edit leaves every picture byte for byte the same and re-renders nothing, a new
call to action re-renders one scene, and a look change (a pack, a pace, bigger text) re-renders all of them. The
result lists the scenes whose pictures change; \`render\` reuses every other clip from the cache.

## After an edit

\`edit\` prints \`now run:\` with the generated files that are out of date, in order. Voice changes need
\`voice\`, \`retime\`, \`snap\`, then \`music\`, \`sfx\`, \`captions\`, \`mix\`. Sound only edits need \`music\`, \`sfx\` or \`mix\`.
Then \`check\`, \`render --draft\`, \`sheet\`, \`critique\` and look, as for any film. \`edit --render\` renders the draft for you
and says how many clips came from the cache.

## Versions

Every state of \`video.json\` is a version: a snapshot and the patch from the one before (JSON Patch operations).
\`versions\` lists them with a plain summary ("scene cta (2 changes); audio music (1 change)"), \`diff a b\` shows the changed
fields, the scenes edited, the scenes whose pictures look different and a side by side sheet of those scenes
(\`--no-sheet\` skips the pictures), \`restore v\` writes an old version back as a new one. History is never rewritten.
Restoring changes \`video.json\` only: generated audio is not versioned, so rerun what \`edit\` would list.

## Everything it understands
`;

const TAIL = `## When it cannot

Ask for the nearest thing, or edit \`video.json\` directly (\`references/video-json.md\`). Do not repeat a refused request:
each refusal says why (a voiced film's length follows its words, a hand built scene has no call to action to rewrite).`;

const next = editsMarkdown();
if (process.argv.includes("--check")) {
  const current = readFileSync(file, "utf8");
  if (current !== next) {
    console.error("references/edits.md is out of date. Run: node scripts/sync-edits-doc.mjs");
    process.exit(1);
  }
} else {
  writeFileSync(file, next);
  console.log(`wrote ${file}`);
}

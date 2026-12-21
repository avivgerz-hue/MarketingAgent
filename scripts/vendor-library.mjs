#!/usr/bin/env node
import { execFileSync } from "node:child_process";
// Copies the text of permissively licensed agent skills into skills/marketingagent/library, with each
// source's license and notice kept next to it. Only Markdown is copied. A file that tells the agent to
// use Remotion or GSAP is left out (rule 1), and so is any evals or tooling folder.
// Usage: node scripts/vendor-library.mjs <folder that holds the cloned repositories>
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "skills/marketingagent/library");
const from = resolve(process.argv[2] ?? "/home/user");

const SOURCES = [
  {
    id: "marketingskills",
    dir: "coreyhaines31/marketingskills",
    repo: "coreyhaines31/marketingskills",
    license: "MIT",
    holder: "Corey Haines",
    about: "Marketing: copy, CRO, SEO, ads, launch, pricing, email, referrals, analytics, strategy",
  },
  {
    id: "motion-skills",
    dir: "iart-ai/motion-skills",
    repo: "iart-ai/motion-skills",
    license: "MIT",
    holder: "iart.ai",
    about: "Motion: animation principles, lower thirds, art direction, chart animation, B-roll",
  },
  {
    id: "motion-graphics-skills",
    dir: "charlie947/motion-graphics-skills",
    repo: "charlie947/motion-graphics-skills",
    license: "MIT",
    holder: "Charlie Hills",
    about: "Motion graphics briefs: launch films, reveals, title sequences, loops, reels",
  },
  {
    id: "claude-animation-skills",
    dir: "artemnovitckii/claude-animation-skills",
    repo: "artemnovitckii/claude-animation-skills",
    license: "MIT",
    holder: "Artem Novitckii",
    about: "Animation looks for reels: Kurzgesagt, Vox, sims, low poly, graphs, maps",
  },
  {
    id: "video-agent-skills",
    dir: "Melvynx/video-agent-skills",
    repo: "Melvynx/video-agent-skills",
    license: "MIT",
    holder: "Melvyn Malherbe",
    about: "Shorts and reels: scripts, editing, clips, b-roll, publishing, outlier research",
  },
  {
    id: "brag",
    dir: "latent-spaces/brag",
    repo: "latent-spaces/brag",
    license: "MIT",
    holder: "Shunit Haviv Hakimi",
    about: "A project or site in, a 20 second launch video and share copy out",
  },
  {
    id: "html-video",
    dir: "nexu-io/html-video",
    repo: "nexu-io/html-video",
    license: "Apache-2.0",
    holder: "nexu-io",
    about: "Video directions written as HTML: logo outros, stat cards, glitch titles, light leaks",
  },
  {
    id: "motionmaxxing",
    dir: "Tejashmakwana/motionmaxxing",
    repo: "Tejashmakwana/motionmaxxing",
    license: "Apache-2.0",
    holder: "Tejashmakwana",
    about: "Review and direction of motion: what separates a film from a slideshow",
  },
];
const BANNED = /remotion|gsap/i;
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "evals",
  "tests",
  "tools",
  "scripts",
  "assets",
  "examples",
]);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.md$/i.test(name)) acc.push(p);
  }
  return acc;
}
function skillRoots(base) {
  const roots = [];
  const visit = (dir, depth) => {
    if (existsSync(join(dir, "SKILL.md"))) return void roots.push(dir);
    if (depth > 4) return;
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) visit(p, depth + 1);
    }
  };
  visit(base, 0);
  return roots;
}
function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split("\n")) {
    const kv = /^(name|description):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const index = [];
const sources = [];
for (const src of SOURCES) {
  const base = join(from, src.dir);
  if (!existsSync(base)) {
    console.error(`missing ${base}`);
    process.exit(1);
  }
  const sha = execFileSync("git", ["-C", base, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const dest = join(out, src.id);
  mkdirSync(dest, { recursive: true });
  for (const f of ["LICENSE", "NOTICE"])
    if (existsSync(join(base, f))) cpSync(join(base, f), join(dest, f));
  let kept = 0;
  let dropped = 0;
  for (const sr of skillRoots(base)) {
    const slug = sr === base ? src.id : relative(base, sr).split("/").pop();
    for (const file of walk(sr)) {
      const text = readFileSync(file, "utf8");
      if (BANNED.test(text)) {
        dropped++;
        continue;
      }
      const target = join(dest, slug, relative(sr, file));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
      kept++;
      if (relative(sr, file) === "SKILL.md") {
        const fm = frontmatter(text);
        index.push({
          source: src.id,
          slug,
          name: fm.name ?? slug,
          description: (fm.description ?? "").slice(0, 220),
        });
      }
    }
  }
  sources.push({ ...src, sha, kept, dropped });
  console.log(`${src.id}: ${kept} files kept, ${dropped} left out`);
}
const lines = [
  "# Library",
  "",
  "Skills written by other people, copied here under their own licenses so one agent can use them all. Each",
  "source folder holds its LICENSE (and NOTICE where there is one). We changed none of the text. Find a skill",
  "with `marketingagent library search <words>`, read one with `marketingagent library show <source>/<skill>`.",
  "",
  "Some of these were written for tools we do not use. Take the thinking (structure, taste, checklists) and",
  "do the work with our commands. Never add Remotion or GSAP: files that tell the agent to were not copied.",
  "",
  "## Sources",
  "",
  "| Source | License | Copyright | Commit | What it is |",
  "| --- | --- | --- | --- | --- |",
  ...sources.map(
    (s) =>
      `| [${s.repo}](https://github.com/${s.repo}) | ${s.license} | ${s.holder} | ${s.sha.slice(0, 7)} | ${s.about} |`,
  ),
  "",
  "## Skills",
  "",
  "| Skill | Use it when |",
  "| --- | --- |",
  ...index
    .sort((a, b) => (a.source + a.slug).localeCompare(b.source + b.slug))
    .map((i) => `| \`${i.source}/${i.slug}\` | ${i.description.replace(/\|/g, "/")} |`),
  "",
];
writeFileSync(join(out, "INDEX.md"), lines.join("\n"));
writeFileSync(
  join(out, "index.json"),
  `${JSON.stringify({ sources: sources.map(({ id, repo, license, holder, sha, kept, dropped }) => ({ id, repo, license, holder, sha, kept, dropped })), skills: index }, null, 2)}\n`,
);
console.log(`${index.length} skills indexed`);

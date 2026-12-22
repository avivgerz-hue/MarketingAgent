#!/usr/bin/env node
// Copies permissively licensed agent skills into skills/marketingagent/library, with each source's
// license and notice kept next to them. Sources and what is taken from each: library-sources.mjs. Every
// file passes lib/library-safety.mjs first. Nothing from a source is executed here.
// Usage: node scripts/vendor-library.mjs <folder that holds the cloned repositories as owner/repo>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { paidServices, unsafeReasons, usesBannedEngine } from "./lib/library-safety.mjs";
import { SOURCES } from "./library-sources.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "skills/marketingagent/library");
const from = resolve(process.argv[2] ?? "/home/user");

const SKIP_DIRS = new Set([
  "node_modules",
  "__pycache__",
  "evals",
  "tests",
  "test",
  "assets",
  "examples",
  "benchmarks",
  "demos",
  "site",
]);
const TEXT = /\.(?:md|txt)$/i;
const CODE = /\.(?:md|txt|py|json|csv|ya?ml)$/i;
const MAX_BYTES = 400_000;
/** A skill that needs a paid service's key this many times over is a wrapper for that service. */
const KEY_MENTIONS = /\b[A-Z][A-Z0-9]+_API_(?:KEY|TOKEN)\b|\bFAL_KEY\b/g;
const MAX_KEY_MENTIONS = 2;

function list(dir) {
  return readdirSync(dir)
    .filter((name) => !SKIP_DIRS.has(name) && !name.startsWith("."))
    .sort()
    .map((name) => ({ name, path: join(dir, name), stat: lstatSync(join(dir, name)) }))
    .filter((e) => !e.stat.isSymbolicLink());
}

function files(dir, accept, acc = []) {
  for (const e of list(dir)) {
    if (e.stat.isDirectory()) files(e.path, accept, acc);
    else if (accept.test(e.name) && e.stat.size <= MAX_BYTES) acc.push(e.path);
  }
  return acc;
}

function skillDirs(base, depth = 0, acc = []) {
  if (existsSync(join(base, "SKILL.md")) && depth > 0) {
    acc.push(base);
    return acc;
  }
  if (depth > 4) return acc;
  for (const e of list(base)) if (e.stat.isDirectory()) skillDirs(e.path, depth + 1, acc);
  return acc;
}

/** Name and description from a SKILL.md, including folded and block values. */
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const result = {};
  if (m) {
    const lines = m[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const kv = /^(name|description):\s*(.*)$/.exec(lines[i]);
      if (!kv) continue;
      let value = kv[2].trim();
      if (value === "" || /^[>|][+-]?$/.test(value)) {
        const block = [];
        while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1]))
          block.push(lines[++i].trim());
        value = block.join(" ").trim();
      }
      result[kv[1]] = value.replace(/^["']|["']$/g, "").replace(/\s+/g, " ");
    }
  }
  if (!result.description) {
    const body = text.slice(m ? m[0].length : 0);
    result.description =
      body
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l !== "" && !/^[#>|`<\-*!]/.test(l)) ?? "";
  }
  return result;
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** The folders of one source that hold a skill, with the files that belong to each. */
function collect(src, base) {
  const found = [];
  const accept = src.code ? CODE : TEXT;
  for (const rootName of src.roots ?? ["."]) {
    const rootDir = resolve(base, rootName);
    if (!existsSync(rootDir)) continue;
    if (rootName === "." && existsSync(join(base, "SKILL.md"))) {
      const own = [join(base, "SKILL.md")];
      for (const sub of src.whole ?? ["references"]) {
        if (existsSync(join(base, sub))) files(join(base, sub), accept, own);
      }
      found.push({ slug: src.id, dir: base, files: own });
      continue;
    }
    const self = rootName !== "." && existsSync(join(rootDir, "SKILL.md"));
    for (const dir of self ? [rootDir] : skillDirs(rootDir)) {
      found.push({ slug: dir.split("/").pop(), dir, files: files(dir, accept) });
    }
  }
  return found;
}

// Checked before anything is cleared: a missing clone must not leave the library half built.
const missing = SOURCES.map((src) => join(from, src.repo)).filter((base) => !existsSync(base));
if (missing.length > 0) {
  console.error(`missing ${missing.join(", ")}`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const index = [];
const sources = [];
const refused = [];
const seen = new Set();

for (const src of SOURCES) {
  const base = join(from, src.repo);
  const sha = execFileSync("git", ["-C", base, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const dest = join(out, src.id);
  mkdirSync(dest, { recursive: true });
  for (const f of ["LICENSE", "LICENSE.md", "LICENSE.txt", "NOTICE", "NOTICE.md"]) {
    if (existsSync(join(base, f))) cpSync(join(base, f), join(dest, f));
  }
  let kept = 0;
  let dropped = 0;
  let skills = 0;
  const slugs = new Set();
  const refuse = (path, why) => {
    refused.push({ source: src.id, path, why });
    dropped++;
  };
  for (const skill of collect(src, base)) {
    const { slug, dir } = skill;
    if (slugs.has(slug)) continue;
    if (src.take && !src.take.test(slug)) continue;
    if (src.skip?.test(slug)) continue;
    const main = join(dir, "SKILL.md");
    const text = readFileSync(main, "utf8");
    const meta = frontmatter(text);
    const where = relative(base, main);
    const unsafe = unsafeReasons(text);
    if (unsafe.length > 0) {
      refuse(where, unsafe.join(", "));
      continue;
    }
    if (/remotion|gsap/i.test(slug) || usesBannedEngine(text)) {
      refuse(where, "built on Remotion or GSAP");
      continue;
    }
    if ((text.match(KEY_MENTIONS) ?? []).length > MAX_KEY_MENTIONS) {
      refuse(where, "needs a paid service key");
      continue;
    }
    const digest = sha256(text);
    if (seen.has(digest)) continue;
    seen.add(digest);
    slugs.add(slug);
    let scripts = 0;
    for (const file of skill.files) {
      const body = readFileSync(file, "utf8");
      const name = relative(base, file);
      const cleared = src.allow?.[name] === sha256(body);
      const reasons = cleared ? [] : unsafeReasons(body);
      if (reasons.length > 0) {
        refuse(name, reasons.join(", "));
        continue;
      }
      if (usesBannedEngine(body)) {
        refuse(name, "built on Remotion or GSAP");
        continue;
      }
      const target = join(dest, slug, relative(dir, file));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, body);
      if (/\.py$/.test(file)) scripts++;
      kept++;
    }
    for (const f of ["LICENSE", "LICENSE.txt", "NOTICE"]) {
      if (dir !== base && existsSync(join(dir, f))) cpSync(join(dir, f), join(dest, slug, f));
    }
    skills++;
    const copied = join(dest, slug, "SKILL.md");
    const paid = paidServices(
      meta.description,
      existsSync(copied) ? readFileSync(copied, "utf8") : "",
    );
    index.push({
      source: src.id,
      slug,
      name: meta.name ?? slug,
      dept: src.dept,
      description: meta.description.slice(0, 240),
      ...(scripts > 0 ? { scripts } : {}),
      ...(paid.length > 0 ? { paid } : {}),
    });
  }
  // A repository with no license at its root licenses each skill folder; keep one copy at the top too.
  if (
    skills > 0 &&
    !["LICENSE", "LICENSE.md", "LICENSE.txt"].some((f) => existsSync(join(dest, f)))
  ) {
    const own = [...slugs].map((s) => join(dest, s, "LICENSE.txt"));
    if (!own.every((f) => existsSync(f))) {
      console.error(`${src.id}: a skill has no license of its own`);
      process.exit(1);
    }
    cpSync(own[0], join(dest, "LICENSE"));
  }
  if (skills === 0) {
    rmSync(dest, { recursive: true, force: true });
    console.log(`${src.id}: nothing kept (${dropped} refused)`);
    continue;
  }
  sources.push({
    id: src.id,
    repo: src.repo,
    license: src.license,
    holder: src.holder,
    about: src.about,
    sha,
    skills,
    kept,
    dropped,
  });
  console.log(`${src.id}: ${skills} skills, ${kept} files, ${dropped} refused`);
}

index.sort((a, b) => `${a.source}/${a.slug}`.localeCompare(`${b.source}/${b.slug}`));
const cell = (s) => s.replace(/\|/g, "/");
const lines = [
  "# Library",
  "",
  "Skills written by other people, copied here unchanged under their own licenses. Each source folder holds",
  "its LICENSE (and NOTICE where there is one). Find a skill with `marketingagent library search <words>`,",
  "read one with `marketingagent library show <source>/<skill>`.",
  "",
  "These were written for many tools. Take the method and the taste, and do the work with our commands.",
  "Scripts that came with a skill have been read by a safety scan but not run by this project.",
  "",
  "## Sources",
  "",
  "| Source | License | Copyright | Commit | Skills | What it is |",
  "| --- | --- | --- | --- | --- | --- |",
  ...sources.map(
    (s) =>
      `| [${s.repo}](https://github.com/${s.repo}) | ${s.license} | ${s.holder} | ${s.sha.slice(0, 7)} | ${s.skills} | ${s.about} |`,
  ),
  "",
  "## Skills",
  "",
  "| Skill | Use it when |",
  "| --- | --- |",
  ...index.map((i) => `| \`${i.source}/${i.slug}\` | ${cell(i.description)} |`),
  "",
];
writeFileSync(join(out, "INDEX.md"), lines.join("\n"));
writeFileSync(join(out, "index.json"), `${JSON.stringify({ sources, skills: index }, null, 2)}\n`);
writeFileSync(join(out, "refused.json"), `${JSON.stringify(refused, null, 2)}\n`);
console.log(
  `${index.length} skills from ${sources.length} sources, ${refused.length} files refused`,
);

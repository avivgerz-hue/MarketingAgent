import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { ProjectError, toPosix } from "./project.js";

const exec = promisify(execFile);

// ---- facts ---------------------------------------------------------------------------------------

export type ImageKind = "screenshot" | "gif" | "logo" | "badge" | "other";

export interface RepoImage {
  /** Path relative to the repository root, when the file is in the repository. */
  file?: string;
  /** What the README wrote. */
  src: string;
  alt: string;
  kind: ImageKind;
}

export interface RepoSnippet {
  file: string;
  lang: string;
  code: string;
  /** Where it came from: a README block or a source file. */
  origin: "readme" | "source";
  heading?: string;
}

export interface RepoFacts {
  source: { kind: "local" | "git"; path: string; url?: string };
  name: string;
  /** The display name: the README's title when it is short, else the name. */
  title: string;
  /** One sentence about what it is. */
  tagline: string;
  description: string;
  license: { spdx?: string; file?: string; permissive: boolean } | undefined;
  languages: { name: string; files: number }[];
  manifest:
    | {
        kind: "npm" | "python" | "rust" | "go";
        file: string;
        name: string;
        version?: string;
        description?: string;
        bin: string[];
        scripts: string[];
        homepage?: string;
        repository?: string;
        keywords: string[];
        main?: string;
        license?: string;
      }
    | undefined;
  readme:
    | {
        file: string;
        title: string;
        tagline: string;
        intro: string;
        sections: { heading: string; text: string }[];
        features: { title: string; body: string }[];
        install?: string;
        blocks: { lang: string; code: string; heading: string }[];
      }
    | undefined;
  images: RepoImage[];
  /** A terminal session: the command and its output lines. */
  cli: { command: string; output: string[]; origin: "readme" | "run" } | undefined;
  release: { version: string; date?: string; notes: string[] } | undefined;
  history:
    | {
        commits: number;
        shallow: boolean;
        contributors: number;
        first?: string;
        last?: string;
        tags: number;
        recent: string[];
      }
    | undefined;
  snippets: RepoSnippet[];
  /** A static page in the repository that `capture` can serve, when it has a UI. */
  ui: { folder: string; entry: string } | undefined;
  /** The short install and run line to put on the end card. */
  install: string | undefined;
  /** Where people find it: homepage, else the repository address. */
  url: string | undefined;
  warnings: string[];
}

// ---- helpers -------------------------------------------------------------------------------------

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "target",
  "vendor",
  "__pycache__",
  ".venv",
  "venv",
  ".next",
  "coverage",
  ".github",
]);

const LANG_BY_EXT: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".jsx": "JavaScript",
  ".py": "Python",
  ".rs": "Rust",
  ".go": "Go",
  ".rb": "Ruby",
  ".java": "Java",
  ".kt": "Kotlin",
  ".swift": "Swift",
  ".c": "C",
  ".h": "C",
  ".cpp": "C++",
  ".cc": "C++",
  ".cs": "C#",
  ".php": "PHP",
  ".sh": "Shell",
  ".lua": "Lua",
  ".zig": "Zig",
};

const CODE_LANG: Record<string, string> = {
  ts: "ts",
  typescript: "ts",
  tsx: "tsx",
  js: "js",
  javascript: "js",
  mjs: "js",
  jsx: "jsx",
  py: "python",
  python: "python",
  sh: "bash",
  bash: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  json: "json",
  css: "css",
  html: "html",
  rust: "rust",
  rs: "rust",
  go: "go",
  golang: "go",
  yaml: "yaml",
  yml: "yaml",
  sql: "sql",
  md: "markdown",
  markdown: "markdown",
  toml: "toml",
  diff: "diff",
};

/** Permissive licenses only: the ones the project may show without legal worry. */
const PERMISSIVE = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "Unlicense",
  "CC0-1.0",
  "0BSD",
  "Zlib",
  "BlueOak-1.0.0",
  "MIT-0",
]);

const read = (file: string): string => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

const firstExisting = (dir: string, names: RegExp): string | undefined => {
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return undefined;
  }
  return entries.sort().find((e) => names.test(e) && statSync(join(dir, e)).isFile());
};

/** Markdown to the plain words a person would read. */
export function plain(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first sentence, cut at a full stop that is followed by a space and a capital. */
export function firstSentence(text: string, max = 110): string {
  const clean = plain(text);
  const m = clean.match(/^(.+?[.!?])(\s+[A-Z]|$)/);
  let out = (m?.[1] ?? clean).trim();
  if (out.length > max) {
    const cut = out.slice(0, max);
    const at = cut.lastIndexOf(" ");
    out = `${cut.slice(0, at > 40 ? at : max).replace(/[,;:\s-]+$/, "")}`;
  }
  return out.replace(/\.$/, "");
}

/** "Name: a thing" and "Name is a thing" say the name twice when the film already shows it. */
export function stripName(text: string, names: string[]): string {
  let out = text.trim();
  for (const n of names.filter(Boolean)) {
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`^${escaped}\\s*(?:[:\\u2013\\u2014-]|is\\b|,)\\s*`, "i"), "");
  }
  return out.replace(/^./, (c) => c.toUpperCase());
}

// ---- README --------------------------------------------------------------------------------------

interface Fence {
  lang: string;
  code: string;
  heading: string;
}

export function parseReadme(text: string, ext: string): NonNullable<RepoFacts["readme"]> {
  // reStructuredText and plain files are read as they are; only Markdown has fences.
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Fence[] = [];
  const sections: { heading: string; level: number; lines: string[] }[] = [
    { heading: "", level: 0, lines: [] },
  ];
  let fence: { lang: string; code: string[] } | undefined;
  let title = "";
  for (const line of lines) {
    const open = line.match(/^\s*(```+|~~~+)\s*([\w+-]*)/);
    if (open && !fence && ext !== ".rst") {
      fence = { lang: (open[2] ?? "").toLowerCase(), code: [] };
      continue;
    }
    if (fence) {
      if (/^\s*(```+|~~~+)\s*$/.test(line)) {
        blocks.push({
          lang: fence.lang,
          code: fence.code.join("\n"),
          heading: sections.at(-1)?.heading ?? "",
        });
        fence = undefined;
      } else fence.code.push(line);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const level = (h[1] ?? "").length;
      const heading = plain(h[2] ?? "");
      if (level === 1 && !title) title = heading;
      sections.push({ heading, level, lines: [] });
      continue;
    }
    const h1 = line.match(/<h1[^>]*>(.*?)<\/h1>/i);
    if (h1 && !title) title = plain(h1[1] ?? "");
    sections.at(-1)?.lines.push(line);
  }
  const body = (s: { lines: string[] }) => s.lines.join("\n").trim();
  // The intro: the first paragraph that is prose (not a badge row, a heading or an image).
  const proseOf = (chunk: string): string | undefined => {
    for (const para of chunk.split(/\n\s*\n/)) {
      const p = para.trim();
      if (!p) continue;
      if (/^(\[!\[|!\[|<img|<p align|<a |<div|<picture|<br|\||---|===|[-*]\s|\d+\.\s|>)/i.test(p))
        continue;
      const words = plain(p);
      if (words.split(" ").length < 4) continue;
      return words;
    }
    return undefined;
  };
  const intro =
    proseOf(body(sections[0] as { lines: string[] })) ??
    proseOf(body(sections[1] ?? { lines: [] })) ??
    "";
  // Features: bullets under a heading about what it does, else the first bullet list with 3+ items.
  const bulletsOf = (s: { lines: string[] }) =>
    s.lines
      .join("\n")
      .split("\n")
      .filter((l) => /^\s{0,3}[-*+]\s+\S/.test(l))
      .map((l) => l.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, ""));
  const featureSection =
    sections.find((s) =>
      /feature|why\b|highlight|what (you|it)|benefit|capabilit/i.test(s.heading),
    ) ??
    sections.find(
      (s) =>
        bulletsOf(s).length >= 3 &&
        !/install|contribut|licen|support|credit|sponsor|related|table|content/i.test(s.heading),
    );
  const features = (featureSection ? bulletsOf(featureSection) : [])
    .map((raw) => {
      const clean = plain(raw);
      const m = clean.match(/^(.{3,48}?)\s*(?:[:\u2013\u2014-]\s+|\.\s+)(.+)$/);
      if (m)
        return { title: (m[1] ?? "").replace(/[.:]$/, ""), body: firstSentence(m[2] ?? "", 70) };
      return { title: firstSentence(clean, 46), body: "" };
    })
    .filter((f) => f.title.length >= 4 && f.title.split(" ").length <= 9)
    .slice(0, 6);
  // Install: the first shell line that installs or runs it.
  let install: string | undefined;
  for (const b of blocks) {
    if (!["bash", "sh", "shell", "console", "zsh", ""].includes(b.lang)) continue;
    for (const raw of b.code.split("\n")) {
      const line = raw.replace(/^\s*[$>]\s*/, "").trim();
      if (
        /^(npm (i|install)|pnpm (add|i|install)|yarn add|npx |pip3? install|pipx install|uv (add|tool install)|cargo (install|add)|go (install|get)|brew install|gem install|apt(-get)? install)\b/.test(
          line,
        ) &&
        line.length <= 60
      ) {
        install = line;
        break;
      }
    }
    if (install) break;
  }
  return {
    file: "",
    title,
    tagline: intro ? firstSentence(intro) : "",
    intro,
    sections: sections
      .filter((s) => s.heading)
      .map((s) => ({ heading: s.heading, text: plain(body(s)).slice(0, 400) })),
    features,
    ...(install ? { install } : {}),
    blocks: blocks.map((b) => ({ lang: b.lang, code: b.code, heading: b.heading })),
  };
}

const IMAGE_MD = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const IMAGE_HTML = /<img\b[^>]*?>/gi;

export function readmeImages(text: string): { src: string; alt: string }[] {
  const out: { src: string; alt: string }[] = [];
  for (const m of text.matchAll(IMAGE_MD)) out.push({ alt: m[1] ?? "", src: m[2] ?? "" });
  for (const m of text.matchAll(IMAGE_HTML)) {
    const tag = m[0];
    const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (src) out.push({ src, alt: tag.match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? "" });
  }
  return out;
}

export function classifyImage(src: string, alt: string): ImageKind {
  const s = src.toLowerCase();
  if (
    /shields\.io|badge|badgen|travis-ci|circleci|codecov|coveralls|github\.com\/.*\/workflows|actions\/workflows|\/status\.svg|img\.shields/.test(
      s,
    )
  )
    return "badge";
  if (/logo|icon|brand|mark|banner|header|hero|cover/.test(s) && !/screenshot|demo/.test(s))
    return "logo";
  if (s.endsWith(".gif") || s.endsWith(".webm") || s.endsWith(".mp4")) return "gif";
  if (
    /screenshot|screen|demo|preview|example|docs\/|assets\/|images?\/|img\//.test(s) ||
    /screenshot|demo|preview/i.test(alt)
  )
    return "screenshot";
  return "other";
}

// ---- manifests -----------------------------------------------------------------------------------

function tomlValue(text: string, section: string, key: string): string | undefined {
  const sec = text.split(/^\s*\[/m).find((s) => s.startsWith(`${section}]`));
  if (!sec) return undefined;
  const m = sec.match(new RegExp(`^\\s*${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "m"));
  return m?.[1] ?? m?.[2];
}

function readManifest(root: string): RepoFacts["manifest"] {
  const pkg = join(root, "package.json");
  if (existsSync(pkg)) {
    try {
      const j = JSON.parse(read(pkg)) as Record<string, unknown>;
      const bin =
        typeof j.bin === "string"
          ? [String(j.name)]
          : j.bin && typeof j.bin === "object"
            ? Object.keys(j.bin as object)
            : [];
      const repo =
        typeof j.repository === "string"
          ? j.repository
          : ((j.repository as { url?: string } | undefined)?.url ?? undefined);
      return {
        kind: "npm",
        file: "package.json",
        name: String(j.name ?? basename(root)),
        ...(typeof j.version === "string" ? { version: j.version } : {}),
        ...(typeof j.description === "string" ? { description: j.description } : {}),
        bin,
        scripts: Object.keys((j.scripts as object | undefined) ?? {}),
        ...(typeof j.homepage === "string" ? { homepage: j.homepage } : {}),
        ...(repo ? { repository: repo } : {}),
        keywords: Array.isArray(j.keywords) ? j.keywords.map(String) : [],
        ...(typeof j.main === "string" ? { main: j.main } : {}),
        ...(typeof j.license === "string" ? { license: j.license } : {}),
      };
    } catch {
      // fall through to the others
    }
  }
  const py = join(root, "pyproject.toml");
  if (existsSync(py)) {
    const t = read(py);
    const name = tomlValue(t, "project", "name") ?? tomlValue(t, "tool.poetry", "name");
    if (name) {
      const scripts = (t.split(/^\s*\[project\.scripts\]/m)[1] ?? "")
        .split(/^\s*\[/m)[0]
        ?.split("\n")
        .map((l) => l.match(/^\s*([\w-]+)\s*=/)?.[1])
        .filter((x): x is string => Boolean(x));
      return {
        kind: "python",
        file: "pyproject.toml",
        name,
        ...(tomlValue(t, "project", "version")
          ? { version: tomlValue(t, "project", "version") }
          : {}),
        ...(tomlValue(t, "project", "description")
          ? { description: tomlValue(t, "project", "description") }
          : {}),
        bin: scripts ?? [],
        scripts: [],
        keywords: [],
      } as NonNullable<RepoFacts["manifest"]>;
    }
  }
  const cargo = join(root, "Cargo.toml");
  if (existsSync(cargo)) {
    const t = read(cargo);
    const name = tomlValue(t, "package", "name");
    if (name) {
      const bins = [...t.matchAll(/^\s*\[\[bin\]\][\s\S]*?name\s*=\s*"([^"]+)"/gm)].map(
        (m) => m[1] as string,
      );
      return {
        kind: "rust",
        file: "Cargo.toml",
        name,
        ...(tomlValue(t, "package", "version")
          ? { version: tomlValue(t, "package", "version") }
          : {}),
        ...(tomlValue(t, "package", "description")
          ? { description: tomlValue(t, "package", "description") }
          : {}),
        ...(tomlValue(t, "package", "homepage")
          ? { homepage: tomlValue(t, "package", "homepage") }
          : {}),
        ...(tomlValue(t, "package", "license")
          ? { license: tomlValue(t, "package", "license") }
          : {}),
        ...(tomlValue(t, "package", "repository")
          ? { repository: tomlValue(t, "package", "repository") }
          : {}),
        bin: bins.length ? bins : [name],
        scripts: [],
        keywords: [],
      } as NonNullable<RepoFacts["manifest"]>;
    }
  }
  const gomod = join(root, "go.mod");
  if (existsSync(gomod)) {
    const mod = read(gomod).match(/^module\s+(\S+)/m)?.[1];
    if (mod)
      return {
        kind: "go",
        file: "go.mod",
        name: basename(mod),
        bin: [],
        scripts: [],
        keywords: [],
        repository: mod,
      };
  }
  return undefined;
}

// ---- license -------------------------------------------------------------------------------------

export function detectLicense(text: string): string | undefined {
  const t = text.replace(/\s+/g, " ");
  if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(t)) return "AGPL-3.0";
  if (/GNU LESSER GENERAL PUBLIC LICENSE/i.test(t)) return "LGPL-3.0";
  if (/GNU GENERAL PUBLIC LICENSE/i.test(t)) return /Version 2/i.test(t) ? "GPL-2.0" : "GPL-3.0";
  if (/Mozilla Public License/i.test(t)) return "MPL-2.0";
  if (/Apache License/i.test(t) && /Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/Creative Commons Zero|CC0 1\.0/i.test(t)) return "CC0-1.0";
  if (/This is free and unencumbered software released into the public domain/i.test(t))
    return "Unlicense";
  if (/Permission to use, copy, modify, and\/or distribute this software/i.test(t)) return "ISC";
  if (/Permission is hereby granted, free of charge/i.test(t))
    return /Software is furnished|and\/or sell copies/i.test(t) ? "MIT" : "MIT-0";
  if (/Redistribution and use in source and binary forms/i.test(t))
    return /Neither the name|endorse or promote/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  return undefined;
}

// ---- git -----------------------------------------------------------------------------------------

async function git(root: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await exec("git", ["-C", root, ...args], {
      timeout: 20_000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" },
    });
    return stdout;
  } catch {
    return undefined;
  }
}

async function readHistory(root: string): Promise<RepoFacts["history"]> {
  const count = await git(root, ["rev-list", "--count", "HEAD"]);
  if (count === undefined) return undefined;
  const shallow = (await git(root, ["rev-parse", "--is-shallow-repository"]))?.trim() === "true";
  const authors = await git(root, ["shortlog", "-sne", "HEAD"]);
  const log = await git(root, ["log", "-n", "60", "--format=%as%x09%s"]);
  const lines = (log ?? "").split("\n").filter(Boolean);
  const first = (
    await git(root, ["log", "--reverse", "--format=%as", "-n", "1", "--max-parents=0"])
  )?.trim();
  const tags = (await git(root, ["tag", "--list"]))?.split("\n").filter(Boolean).length ?? 0;
  return {
    commits: Number.parseInt(count.trim(), 10) || 0,
    shallow,
    contributors: (authors ?? "").split("\n").filter((l) => l.trim()).length,
    ...(first ? { first: first.split("\n")[0] as string } : {}),
    ...(lines[0] ? { last: (lines[0].split("\t")[0] as string) ?? undefined } : {}),
    tags,
    recent: lines
      .map((l) => l.split("\t")[1] ?? "")
      .filter((s) => s && !/^(merge|bump|release|chore|wip|fixup)/i.test(s))
      .slice(0, 8),
  };
}

async function readRelease(root: string, version?: string): Promise<RepoFacts["release"]> {
  const file = firstExisting(
    root,
    /^(changelog|changes|history|news|releases?)(\.(md|markdown|txt|rst))?$/i,
  );
  if (file) {
    const text = read(join(root, file));
    const parts = text.split(/^##\s+/m).slice(1);
    const latest = parts.find(
      (p) => /\d+\.\d+/.test(p.split("\n")[0] ?? "") && !/unreleased/i.test(p.split("\n")[0] ?? ""),
    );
    if (latest) {
      const head = latest.split("\n")[0] ?? "";
      const v = head.match(/v?(\d+\.\d+(?:\.\d+)?(?:[-+][\w.]+)?)/)?.[1] ?? version ?? "";
      const date = head.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
      const notes = latest
        .split("\n")
        .slice(1)
        .filter((l) => /^\s*[-*]\s+/.test(l))
        .map((l) => firstSentence(l.replace(/^\s*[-*]\s+/, ""), 80))
        .filter((l) => l.length > 6)
        .slice(0, 6);
      if (v) return { version: v, ...(date ? { date } : {}), notes };
    }
  }
  const tag = (
    await git(root, [
      "tag",
      "--list",
      "--sort=-creatordate",
      "--format=%(refname:short)\t%(creatordate:short)\t%(contents:subject)",
    ])
  )
    ?.split("\n")
    .filter(Boolean)[0];
  if (tag) {
    const [name, date, subject] = tag.split("\t");
    return {
      version: (name ?? "").replace(/^v/, ""),
      ...(date ? { date } : {}),
      notes:
        subject && !/^(release|version|v?\d)/i.test(subject) ? [firstSentence(subject, 80)] : [],
    };
  }
  return undefined;
}

// ---- files ---------------------------------------------------------------------------------------

function walk(root: string, limit = 4000): string[] {
  const out: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (out.length >= limit || depth > 5) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
      const full = join(dir, name);
      let s: ReturnType<typeof statSync>;
      try {
        s = statSync(full);
      } catch {
        continue;
      }
      if (s.isDirectory()) visit(full, depth + 1);
      else out.push(toPosix(relative(root, full)));
    }
  };
  visit(root, 0);
  return out;
}

const IMAGE_FILE = /\.(png|jpe?g|webp|gif|svg)$/i;

/** README images that are real files in the repository, plus loose screenshot files. */
function collectImages(
  root: string,
  readmeDir: string,
  text: string,
  files: string[],
): RepoImage[] {
  const out: RepoImage[] = [];
  const seen = new Set<string>();
  const add = (image: RepoImage) => {
    const key = image.file ?? image.src;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(image);
  };
  for (const { src, alt } of readmeImages(text)) {
    const kind = classifyImage(src, alt);
    if (/^https?:\/\//i.test(src)) {
      if (kind !== "badge") add({ src, alt, kind });
      continue;
    }
    const clean = src.split(/[?#]/)[0] as string;
    const abs = resolve(readmeDir, clean.replace(/^\//, ""));
    const rel = toPosix(relative(root, abs));
    if (!rel.startsWith("..") && existsSync(abs) && IMAGE_FILE.test(rel))
      add({ file: rel, src, alt, kind });
  }
  for (const f of files) {
    if (!IMAGE_FILE.test(f) || f.split("/").length > 4) continue;
    // Loose pictures count only in a folder made for them; a repository's own test output does not.
    if (
      /(^|\/)(examples?|evals?|tests?|fixtures?|critique|renders?|node_modules|snapshots?)\//i.test(
        f,
      )
    )
      continue;
    if (
      /(^|\/)(screenshots?|screens?|previews?)\//i.test(f) ||
      /^[^/]*(screenshot|preview)[^/]*$/i.test(f)
    )
      add({ file: f, src: f, alt: "", kind: "screenshot" });
  }
  return out;
}

function detectUi(root: string, files: string[]): RepoFacts["ui"] {
  const candidates = files.filter((f) => /(^|\/)index\.html$/i.test(f));
  const rank = (f: string) => {
    const dir = f.split("/").slice(0, -1).join("/");
    if (dir === "") return 0;
    if (/^(public|docs|site|www|web|demo|example|examples\/[^/]+|app)$/i.test(dir)) return 1;
    return dir.split("/").length + 1;
  };
  const best = candidates
    .filter((f) => rank(f) <= 2 && !/node_modules|test|fixture/i.test(f))
    .sort((a, b) => rank(a) - rank(b))[0];
  if (!best) return undefined;
  const html = read(join(root, best));
  // A page with no body text is a mount point for a bundle that is not built here.
  const bodyText = plain(
    html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, ""),
  );
  if (bodyText.length < 40) return undefined;
  const folder = best.split("/").slice(0, -1).join("/");
  return { folder: folder || ".", entry: best };
}

// ---- snippets ------------------------------------------------------------------------------------

const MAX_LINES = 12;
const MAX_WIDTH = 50;

/** The first run of whole lines that fits a code scene, or undefined when nothing fits. */
export function fitSnippet(code: string): string | undefined {
  const lines = code.replace(/\t/g, "  ").replace(/\n+$/, "").split("\n");
  const chunks: string[][] = [];
  let cur: string[] = [];
  for (const l of lines) {
    if (l.trim() === "" && cur.length > 0) {
      chunks.push(cur);
      cur = [];
    } else if (l.trim() !== "") cur.push(l);
  }
  if (cur.length) chunks.push(cur);
  // Prefer the first block of 3 to 12 lines that is narrow enough; strip the common indent.
  const fits = chunks.find(
    (c) =>
      c.length >= 2 && c.length <= MAX_LINES && Math.max(...c.map((l) => l.length)) <= MAX_WIDTH,
  );
  if (fits) return fits.join("\n");
  const one = lines.filter((l) => l.trim());
  if (
    one.length >= 2 &&
    one.length <= MAX_LINES &&
    Math.max(...one.map((l) => l.length)) <= MAX_WIDTH
  )
    return one.join("\n");
  return undefined;
}

function pickSnippets(
  root: string,
  files: string[],
  readme: RepoFacts["readme"],
  manifest: RepoFacts["manifest"],
): RepoSnippet[] {
  const out: RepoSnippet[] = [];
  for (const b of readme?.blocks ?? []) {
    const lang = CODE_LANG[b.lang];
    if (!lang || lang === "bash" || lang === "markdown" || lang === "diff" || lang === "toml")
      continue;
    if (/^\s*[$>]\s/.test(b.code)) continue;
    const fit = fitSnippet(b.code);
    if (fit) out.push({ file: "README.md", lang, code: fit, origin: "readme", heading: b.heading });
    if (out.length >= 3) break;
  }
  if (out.length === 0) {
    const entry =
      (manifest?.main && files.find((f) => f === manifest.main?.replace(/^\.\//, ""))) ??
      files.find((f) => /^(src|lib|source)\/(index|main|lib|cli)\.(ts|js|mjs|py|rs|go)$/.test(f)) ??
      files.find((f) => /^(index|main|cli)\.(ts|js|mjs|py|rs|go)$/.test(f));
    if (entry) {
      const text = read(join(root, entry));
      const lang = CODE_LANG[extname(entry).slice(1)] ?? "js";
      const fit = fitSnippet(
        text
          .split("\n")
          .filter((l) => !/^\s*(\/\/|#|\*|\/\*|import |use |from |package )/.test(l))
          .join("\n"),
      );
      if (fit) out.push({ file: entry, lang, code: fit, origin: "source" });
    }
  }
  return out;
}

/** A shell block in the README that shows a command and what it printed. */
function readmeSession(readme: RepoFacts["readme"]): RepoFacts["cli"] {
  for (const b of readme?.blocks ?? []) {
    if (!["bash", "sh", "shell", "console", "zsh", ""].includes(b.lang)) continue;
    const lines = b.code.split("\n");
    // Each `$ command` owns the lines under it up to the next command; take the first that printed something.
    for (let at = 0; at < lines.length; at++) {
      if (!/^\s*\$\s+\S/.test(lines[at] as string)) continue;
      const command = (lines[at] as string).replace(/^\s*\$\s+/, "").trim();
      if (/^(npm|pnpm|yarn|pip|cargo|brew|sudo|git clone|cd )\b/.test(command)) continue;
      const output: string[] = [];
      for (let k = at + 1; k < lines.length && !/^\s*\$\s/.test(lines[k] as string); k++) {
        const l = (lines[k] as string).trimEnd();
        if (l.trim()) output.push(l.slice(0, 88));
      }
      if (output.length >= 1 && command.length <= 88)
        return { command, output: output.slice(0, 8), origin: "readme" };
    }
  }
  return undefined;
}

export async function runHelp(root: string, command: string): Promise<RepoFacts["cli"]> {
  try {
    const { stdout, stderr } = await exec("sh", ["-c", command], {
      cwd: root,
      timeout: 15_000,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", CI: "1" },
    });
    const output = `${stdout}${stderr}`
      .split("\n")
      .map((l) => l.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "").trimEnd())
      .filter((l) => l.trim());
    if (output.length === 0) return undefined;
    return { command, output: output.slice(0, 40).map((l) => l.slice(0, 88)), origin: "run" };
  } catch (error) {
    throw new ProjectError(
      "help-failed",
      `Running \`${command}\` in ${root} failed: ${(error as Error).message.split("\n")[0]}`,
    );
  }
}

// ---- the scan ------------------------------------------------------------------------------------

export interface ScanOptions {
  /** A shell command whose output (a --help screen) is shown in the film. Opt in: it runs the repository's code. */
  helpCommand?: string | undefined;
  source?: RepoFacts["source"] | undefined;
}

/** Reads a repository folder into the facts a film is made from. Nothing is sent anywhere. */
export async function scanRepo(root: string, options: ScanOptions = {}): Promise<RepoFacts> {
  const dir = resolve(root);
  if (!existsSync(dir) || !statSync(dir).isDirectory())
    throw new ProjectError("bad-repo", `${root} is not a folder.`);
  const warnings: string[] = [];
  const files = walk(dir);
  const manifest = readManifest(dir);
  const readmeName = firstExisting(dir, /^readme(\.(md|markdown|rst|txt))?$/i);
  const readmeText = readmeName ? read(join(dir, readmeName)) : "";
  const readme = readmeName
    ? { ...parseReadme(readmeText, extname(readmeName).toLowerCase()), file: readmeName }
    : undefined;
  if (!readme) warnings.push("There is no README, so the film has less to say.");

  const licenseName = firstExisting(
    dir,
    /^(licen[sc]e|copying|unlicense)([-_.](mit|apache|bsd|isc|md|txt|unlicense))*$/i,
  );
  const licenseText = licenseName ? read(join(dir, licenseName)) : "";
  const spdx = (licenseName ? detectLicense(licenseText) : undefined) ?? undefined;
  let license: RepoFacts["license"] =
    licenseName || spdx
      ? {
          ...(spdx ? { spdx } : {}),
          ...(licenseName ? { file: licenseName } : {}),
          permissive: spdx ? PERMISSIVE.has(spdx) : false,
        }
      : undefined;
  if (!license && manifest?.license) {
    // The manifest names it: "MIT", or "MIT OR Apache-2.0" (any permissive choice will do).
    const ids = manifest.license
      .split(/\s+(?:OR|AND|\/)\s+|[()]/i)
      .map((x) => x.trim())
      .filter(Boolean);
    const spdx = ids.find((x) => PERMISSIVE.has(x)) ?? ids[0];
    if (spdx) license = { spdx, permissive: PERMISSIVE.has(spdx) };
  }
  if (!license) warnings.push("No license file was found. Check you may show this project.");
  else if (!license.permissive)
    warnings.push(
      `The license is ${license.spdx ?? "not recognised"}. Only make a film of a project you have the right to show.`,
    );

  const counts = new Map<string, number>();
  for (const f of files) {
    const lang = LANG_BY_EXT[extname(f).toLowerCase()];
    if (lang && !/(^|\/)(test|tests|spec|__tests__|fixtures?|examples?)\//i.test(f))
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  const languages = [...counts]
    .map(([name, n]) => ({ name, files: n }))
    .sort((a, b) => b.files - a.files)
    .slice(0, 4);

  const readmeDir = readmeName ? dir : dir;
  const images = collectImages(dir, readmeDir, readmeText, files);
  const name = manifest?.name?.replace(/^@[^/]+\//, "") ?? basename(dir);
  const description = manifest?.description ?? "";
  const rawTitle = readme?.title ?? "";
  const title =
    rawTitle && rawTitle.length <= 28 && !/\s{2,}|[/\\]/.test(rawTitle) ? rawTitle : name;
  const taglineSource = description || readme?.tagline || "";
  const tagline = taglineSource
    ? stripName(firstSentence(taglineSource, 90), [title, name, manifest?.name ?? ""])
    : "";
  const snippets = pickSnippets(dir, files, readme, manifest);
  const cli =
    (options.helpCommand ? await runHelp(dir, options.helpCommand) : undefined) ??
    readmeSession(readme);
  const history = await readHistory(dir);
  const release = await readRelease(dir, manifest?.version);
  const ui = detectUi(dir, files);
  const remote = options.source?.url ?? (await git(dir, ["remote", "get-url", "origin"]))?.trim();
  const repository = (manifest?.repository ?? remote ?? "")
    .replace(/^git\+/, "")
    .replace(/\.git$/, "")
    .replace(/^git@github\.com:/, "https://github.com/");
  const url =
    manifest?.homepage && !/^https?:\/\/github\.com\//i.test(manifest.homepage)
      ? manifest.homepage
      : /^https?:\/\//.test(repository)
        ? repository
        : manifest?.homepage;
  const install =
    readme?.install ??
    (manifest?.kind === "npm" && !manifest.name.startsWith("@") && manifest.bin.length > 0
      ? `npx ${manifest.bin[0]}`
      : manifest?.kind === "npm"
        ? `npm install ${manifest.name}`
        : manifest?.kind === "python"
          ? `pip install ${manifest.name}`
          : manifest?.kind === "rust"
            ? `cargo install ${manifest.name}`
            : undefined);

  return {
    source: options.source ?? { kind: "local", path: dir },
    name,
    title,
    tagline,
    description,
    license,
    languages,
    manifest,
    readme,
    images,
    cli,
    release,
    history,
    snippets,
    ui,
    install,
    url: url?.replace(/^https?:\/\//, "").replace(/\/$/, ""),
    warnings,
  };
}

// ---- getting the repository ----------------------------------------------------------------------

const GITHUB_URL =
  /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export function parseGithubUrl(
  text: string,
): { owner: string; repo: string; url: string } | undefined {
  const m = text.trim().match(GITHUB_URL);
  if (!m) return undefined;
  return { owner: m[1] as string, repo: m[2] as string, url: `https://github.com/${m[1]}/${m[2]}` };
}

/** Clones a public repository for reading (authoring time only, no credentials, no hooks). */
export async function cloneRepo(url: string, into: string): Promise<void> {
  try {
    await exec(
      "git",
      [
        "-c",
        "core.hooksPath=/dev/null",
        "clone",
        "--quiet",
        "--filter=blob:none",
        "--no-tags",
        "--single-branch",
        url,
        into,
      ],
      {
        timeout: 180_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" },
      },
    );
    // Tags give the release name and date; they are small.
    await exec("git", ["-C", into, "fetch", "--quiet", "--tags", "--depth", "1"], {
      timeout: 60_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    }).catch(() => undefined);
  } catch (error) {
    throw new ProjectError(
      "clone-failed",
      `Could not clone ${url}: ${(error as Error).message.split("\n")[0]}. Is it public, and is the network on? You can clone it yourself and give the folder.`,
    );
  }
}

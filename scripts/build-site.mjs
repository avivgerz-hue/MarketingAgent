#!/usr/bin/env node
// Builds the documentation and gallery site into site/dist. No dependencies: a small markdown
// renderer, a page template and plain CSS. Videos are never copied here; the gallery links to
// GitHub Releases (site/gallery.json lists them).
//
//   node scripts/build-site.mjs [--out site/dist] [--base /repo-name/]
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inline(text, rewrite) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${escapeHtml(c)}</code>`);
    return `@@CODE${codes.length - 1}@@`;
  });
  s = escapeHtml(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  s = s.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_, label, href) => `<a href="${escapeHtml(rewrite(href))}">${label}</a>`,
  );
  return s.replace(/@@CODE(\d+)@@/g, (_, i) => codes[Number(i)]);
}

/** Renders the markdown we write: headings, paragraphs, lists, tables, fenced code, quotes. */
export function renderMarkdown(md, rewrite = (h) => h) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const slug = (t) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, "")
      .trim()
      .replace(/ +/g, "-");
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```(\w*)/);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) body.push(lines[i++]);
      i++;
      out.push(`<pre><code>${escapeHtml(body.join("\n"))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,6}) +(.*)$/);
    if (h) {
      const level = h[1].length;
      out.push(`<h${level} id="${slug(h[2])}">${inline(h[2], rewrite)}</h${level}>`);
      i++;
      continue;
    }
    if (/^\|.*\|\s*$/.test(line) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? "")) {
      const cells = (l) =>
        l
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        `<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c, rewrite)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c, rewrite)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.) +/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.) +/.test(lines[i])) {
        let text = lines[i].replace(/^\s*([-*]|\d+\.) +/, "");
        i++;
        while (
          i < lines.length &&
          /^\s{2,}\S/.test(lines[i]) &&
          !/^\s*([-*]|\d+\.) +/.test(lines[i])
        ) {
          text += ` ${lines[i].trim()}`;
          i++;
        }
        items.push(`<li>${inline(text, rewrite)}</li>`);
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (line.startsWith(">")) {
      const q = [];
      while (i < lines.length && lines[i].startsWith(">")) q.push(lines[i++].replace(/^> ?/, ""));
      out.push(`<blockquote>${inline(q.join(" "), rewrite)}</blockquote>`);
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,6} |```|>|\s*([-*]|\d+\.) +|\|)/.test(lines[i])
    ) {
      para.push(lines[i++]);
    }
    if (para.length === 0) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(" "), rewrite)}</p>`);
  }
  return out.join("\n");
}

const CSS = `:root{--bg:#fbfaf8;--fg:#1c1b1a;--muted:#6a6560;--line:#e4e0da;--accent:#d8452c;--code:#f1eee9}
@media (prefers-color-scheme:dark){:root{--bg:#161514;--fg:#efece7;--muted:#a09a92;--line:#2c2a28;--accent:#ff7a5c;--code:#222120}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
header{border-bottom:1px solid var(--line)}header nav{max-width:1080px;margin:0 auto;padding:14px 20px;display:flex;gap:20px;flex-wrap:wrap;align-items:center}
header a{color:var(--fg);text-decoration:none;font-weight:600}header a.brand{color:var(--accent);margin-right:auto;font-size:19px}
main{max-width:820px;margin:0 auto;padding:32px 20px 80px}main.wide{max-width:1080px}
h1{font-size:2.1rem;line-height:1.2;margin:.2em 0 .6em}h2{margin-top:2em;border-top:1px solid var(--line);padding-top:1em}
a{color:var(--accent)}code{background:var(--code);padding:.1em .35em;border-radius:4px;font-size:.9em}
pre{background:var(--code);padding:14px 16px;border-radius:8px;overflow:auto}pre code{background:none;padding:0}
.table{overflow:auto}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
blockquote{margin:1em 0;padding:.2em 1em;border-left:3px solid var(--accent);color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;margin:20px 0}
.card{border:1px solid var(--line);border-radius:10px;padding:14px 16px}.card h3{margin:.1em 0 .3em}.card p{margin:.2em 0;color:var(--muted);font-size:.92em}
.bar{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent)}
footer{border-top:1px solid var(--line);color:var(--muted);text-align:center;padding:24px 20px;font-size:.9em}`;

function page({ title, body, base, nav, wide = false }) {
  const links = nav
    .map(
      (n) =>
        `<a href="${n.href.startsWith("http") ? n.href : base + n.href}">${escapeHtml(n.label)}</a>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>${CSS}</style></head>
<body><header><nav><a class="brand" href="${base}index.html">MarketingAgent</a>${links}</nav></header>
<main${wide ? ' class="wide"' : ""}>${body}</main>
<footer>MarketingAgent is free and open source. Videos live on GitHub Releases, not in git.</footer></body></html>`;
}

function read(p) {
  return readFileSync(join(root, p), "utf8");
}
function titleOf(md, fallback) {
  return md.match(/^# +(.*)$/m)?.[1] ?? fallback;
}
function list(dir, ext) {
  const full = join(root, dir);
  return existsSync(full)
    ? readdirSync(full)
        .filter((f) => f.endsWith(ext))
        .sort()
    : [];
}

export function genreScores(baseline) {
  const byGenre = new Map();
  for (const [id, b] of Object.entries(baseline.briefs)) {
    const genre = id.replace(/-[a-z]+$/, "");
    const row = byGenre.get(genre) ?? { genre, scores: [] };
    row.scores.push(b.score);
    byGenre.set(genre, row);
  }
  return [...byGenre.values()]
    .map((r) => ({
      genre: r.genre,
      briefs: r.scores.length,
      mean: Math.round((r.scores.reduce((a, b) => a + b, 0) / r.scores.length) * 10) / 10,
      min: Math.min(...r.scores),
    }))
    .sort((a, b) => a.genre.localeCompare(b.genre));
}

export function build({ out }) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const nav = [
    { label: "Docs", href: "docs/index.html" },
    { label: "Styles", href: "styles.html" },
    { label: "Gallery", href: "gallery.html" },
    { label: "Evals", href: "evals.html" },
    { label: "GitHub", href: "https://github.com/avivgerz-hue/marketingagent" },
  ];
  const write = (rel, html) => {
    const file = join(out, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  };
  const pages = [];
  const baseFor = (rel) => "../".repeat(rel.split("/").length - 1) || "./";
  const emit = (rel, title, body, wide = false) => {
    write(rel, page({ title, body, base: baseFor(rel), nav, wide }));
    pages.push(rel);
  };

  // Documentation: top level docs plus the skill references.
  const docs = [
    ["docs/SPEC.md", "spec"],
    ["docs/QUALITY_BAR.md", "quality-bar"],
    ["docs/ROADMAP.md", "roadmap"],
    ["docs/PERFORMANCE.md", "performance"],
    ["docs/DECISIONS.md", "decisions"],
    ["docs/PROGRESS.md", "progress"],
    ["CONTRIBUTING.md", "contributing"],
    ["SECURITY.md", "security"],
    ["PRIVACY.md", "privacy"],
    ["CHANGELOG.md", "changelog"],
    ["skills/marketingagent/SKILL.md", "skill"],
    ...list("skills/marketingagent/references", ".md").map((f) => [
      `skills/marketingagent/references/${f}`,
      `reference-${basename(f, ".md")}`,
    ]),
  ].filter(([p]) => existsSync(join(root, p)));
  const slugFor = new Map(docs.map(([p, s]) => [p, `docs/${s}.html`]));
  const rewriteFor = (from, rel) => (href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return href;
    const [path, hash] = href.split("#");
    const target = relative(root, resolve(root, dirname(from), path)).replace(/\\/g, "/");
    const mapped = slugFor.get(target);
    if (mapped) {
      const up = "../".repeat(rel.split("/").length - 1);
      return `${up}${mapped}${hash ? `#${hash}` : ""}`;
    }
    return `https://github.com/avivgerz-hue/marketingagent/blob/main/${target}${hash ? `#${hash}` : ""}`;
  };
  for (const [p, s] of docs) {
    const md = read(p);
    const rel = `docs/${s}.html`;
    emit(rel, `${titleOf(md, s)} | MarketingAgent`, renderMarkdown(md, rewriteFor(p, rel)));
  }
  emit(
    "docs/index.html",
    "Documentation | MarketingAgent",
    `<h1>Documentation</h1><p>Everything here is generated from the markdown in the repository, so it matches the code.</p><ul>${docs
      .map(([p, s]) => `<li><a href="${s}.html">${escapeHtml(titleOf(read(p), s))}</a></li>`)
      .join("")}</ul>`,
  );

  // Styles
  const styleIds = readdirSync(join(root, "styles")).filter((d) =>
    existsSync(join(root, "styles", d, "tokens.json")),
  );
  const cards = styleIds
    .map((id) => {
      const md = read(`styles/${id}/README.md`);
      const lead = md.split("\n").find((l, n) => n > 0 && l.trim() && !l.startsWith("#")) ?? "";
      return `<div class="card"><h3>${escapeHtml(titleOf(md, id))}</h3><p>${escapeHtml(lead)}</p><p><code>${id}</code></p></div>`;
    })
    .join("");
  emit(
    "styles.html",
    "Styles | MarketingAgent",
    `<h1>${styleIds.length} style packs</h1><p>Any genre can wear any style. Set <code>style.pack</code> in video.json, or say "switch to Retro Synthwave" and let <code>marketingagent edit</code> do it.</p><div class="grid">${cards}</div>`,
    true,
  );

  // Gallery from site/gallery.json
  const galleryFile = join(root, "site", "gallery.json");
  const gallery = existsSync(galleryFile)
    ? JSON.parse(readFileSync(galleryFile, "utf8"))
    : { release: "", items: [] };
  const items = gallery.items
    .map(
      (g) =>
        `<div class="card"><h3>${escapeHtml(g.title)}</h3><p>${escapeHtml(g.about)}</p><p><a href="${escapeHtml(g.url)}">Watch (${escapeHtml(g.length)})</a></p></div>`,
    )
    .join("");
  emit(
    "gallery.html",
    "Gallery | MarketingAgent",
    `<h1>Gallery</h1><p>Every film here was made with this skill and nothing else. The videos are attached to a GitHub release, never stored in git.</p>${
      items
        ? `<div class="grid">${items}</div>`
        : "<p>The first films are attached to the next release.</p>"
    }`,
    true,
  );

  // Evals report
  const baseline = JSON.parse(read("evals/baseline.json"));
  const rows = genreScores(baseline);
  const overall =
    Math.round(
      (Object.values(baseline.briefs).reduce((a, b) => a + b.score, 0) /
        Object.keys(baseline.briefs).length) *
        10,
    ) / 10;
  const bad = readdirSync(join(root, "evals", "bad")).filter((d) =>
    statSync(join(root, "evals", "bad", d)).isDirectory(),
  );
  const bars = rows
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.genre)}</td><td>${r.briefs}</td><td>${r.mean}</td><td>${r.min}</td><td><div class="bar"><i style="width:${Math.max(0, Math.min(100, r.mean))}%"></i></div></td></tr>`,
    )
    .join("");
  emit(
    "evals.html",
    "Evals | MarketingAgent",
    `<h1>Public evals</h1><p>${Object.keys(baseline.briefs).length} briefs, each rendered and judged by <code>marketingagent critique</code>. The mean MA Score is <strong>${overall}</strong>. The baseline only moves up: a change that makes a brief worse fails CI.</p>
<h2>Score by genre</h2><div class="table"><table><thead><tr><th>Genre</th><th>Briefs</th><th>Mean</th><th>Lowest</th><th></th></tr></thead><tbody>${bars}</tbody></table></div>
<h2>The bad film museum</h2><p>${bad.length} deliberately broken films. Each one must be caught by the rule that is named for it, so the rules do not quietly stop working.</p><ul>${bad.map((b) => `<li><code>${escapeHtml(b)}</code></li>`).join("")}</ul>`,
  );

  // Home
  const readme = read("README.md");
  emit(
    "index.html",
    "MarketingAgent",
    renderMarkdown(readme, rewriteFor("README.md", "index.html")),
    true,
  );
  return pages;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const i = a.indexOf("--out");
  const out = resolve(root, i >= 0 ? a[i + 1] : "site/dist");
  const pages = build({ out });
  console.log(`site: ${pages.length} pages in ${relative(root, out)}`);
}

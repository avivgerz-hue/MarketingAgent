import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { buildContext } from "./context.js";
import { RULES } from "./rules/index.js";
import type { FileContext, Finding, LintReport, Rule } from "./types.js";

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".hyperframes",
  ".marketingagent",
  "renders",
  "out",
  "dist",
]);
const HTML_EXT = /\.html?$/i;
const CODE_EXT = /\.(m?js|cjs|css)$/i;

export interface LintOptions {
  rules?: readonly Rule[] | undefined;
}

// A finding is silenced by a comment on its line or the line above:
//   // ma-lint-allow no-timers: reason          (in scripts)
//   /* ma-lint-allow no-linear-easing */        (in CSS)
//   <!-- ma-lint-allow no-emoji-design -->      (in HTML)
const ALLOW = /ma-lint-allow\s+([a-z0-9-]+)/g;

export function isAllowed(file: FileContext, finding: Finding): boolean {
  const lines = file.source.split(/\r?\n/);
  for (const index of [finding.line - 1, finding.line - 2]) {
    const text = lines[index];
    if (!text) continue;
    for (const match of text.matchAll(ALLOW)) {
      if (match[1] === finding.rule) return true;
    }
  }
  return false;
}

/** Lints an in-memory set of files. Paths are relative and use forward slashes. */
export function lintSources(
  sources: Record<string, string>,
  options: LintOptions = {},
): LintReport {
  const rules = options.rules ?? RULES;
  const files = Object.entries(sources).map(([path, source]) => buildContext(path, source));
  const findings: Finding[] = [];

  for (const file of files) {
    for (const block of file.scripts) {
      if (!block.ast) {
        findings.push({
          rule: "script-syntax",
          severity: "error",
          message: "This script has a syntax error, so it could not be checked.",
          file: file.path,
          line: block.line,
          column: 1,
          fix: "Fix the syntax error.",
        });
      }
    }
    for (const block of file.styles) {
      if (!block.root) {
        findings.push({
          rule: "css-syntax",
          severity: "error",
          message: "This CSS has a syntax error, so it could not be checked.",
          file: file.path,
          line: block.line,
          column: 1,
          fix: "Fix the syntax error.",
        });
      }
    }
  }

  for (const rule of rules) {
    for (const hit of rule.check({ files })) {
      findings.push({ ...hit, rule: rule.id, severity: rule.severity } as Finding);
    }
  }

  const byPath = new Map(files.map((f) => [f.path, f]));
  const kept = findings
    .filter((finding) => {
      const file = byPath.get(finding.file);
      return !(file && isAllowed(file, finding));
    })
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);

  const errorCount = kept.filter((f) => f.severity === "error").length;
  const warningCount = kept.filter((f) => f.severity === "warning").length;
  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    filesScanned: files.length,
    findings: kept,
  };
}

async function collect(dir: string, root: string, out: Record<string, string>): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join("/");
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await collect(full, root, out);
    } else if (HTML_EXT.test(entry.name)) {
      out[rel] = await readFile(full, "utf8");
    } else if (CODE_EXT.test(entry.name) && !rel.startsWith("assets/")) {
      // Vendored runtime and libraries live in assets/ and are not authored code.
      out[rel] = await readFile(full, "utf8");
    }
  }
}

/** Lints every composition file in a project folder. */
export async function lintProject(dir: string, options: LintOptions = {}): Promise<LintReport> {
  const sources: Record<string, string> = {};
  await collect(dir, dir, sources);
  return lintSources(sources, options);
}

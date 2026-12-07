import { resolve } from "node:path";
import type { EngineLintReport } from "@marketingagent/engine";
import { PRODUCT } from "@marketingagent/engine";
import { type Finding, type LintReport, lintProject, RULES } from "@marketingagent/lint";
import { boolOption, type Command, type CommandResult } from "../types.js";

export interface CombinedLint {
  ok: boolean;
  marketingagent: LintReport;
  engine?: EngineLintReport | undefined;
}

export function formatFindings(findings: Finding[]): string[] {
  return findings.flatMap((f) => [
    `${f.file}:${f.line}:${f.column}  ${f.severity}  ${f.rule}  ${f.message}`,
    ...(f.fix ? [`    fix: ${f.fix}`] : []),
  ]);
}

/** Runs our rules and, unless skipped, the render engine's own lint. */
export async function lintAll(
  dir: string,
  engine: { lint(dir: string): Promise<EngineLintReport> } | undefined,
): Promise<CombinedLint> {
  const ours = await lintProject(dir);
  const theirs = engine ? await engine.lint(dir) : undefined;
  return { ok: ours.ok && (theirs?.ok ?? true), marketingagent: ours, engine: theirs };
}

export function formatCombined(result: CombinedLint): string {
  const lines: string[] = [];
  const ours = result.marketingagent;
  lines.push(
    `${PRODUCT.name} lint: ${ours.errorCount} errors, ${ours.warningCount} warnings in ${ours.filesScanned} files`,
  );
  lines.push(...formatFindings(ours.findings));
  if (result.engine) {
    lines.push(
      `Engine lint: ${result.engine.errorCount} errors, ${result.engine.warningCount} warnings`,
    );
    for (const f of result.engine.findings.filter((x) => x.severity !== "info")) {
      lines.push(`${f.file ?? "-"}:${f.line ?? 0}  ${f.severity}  ${f.code}  ${f.message}`);
      if (f.fixHint) lines.push(`    fix: ${f.fixHint}`);
    }
  }
  lines.push(result.ok ? "Lint passed." : "Lint failed.");
  return lines.join("\n");
}

export const lintCommand: Command = {
  name: "lint",
  summary: "Check a project against the determinism and quality rules.",
  usage: `${PRODUCT.cli} lint <project-dir> [--no-engine] [--rules] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    "no-engine": { type: "boolean", description: "Skip the render engine's own lint." },
    rules: { type: "boolean", description: "List every rule and why it exists, then exit." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    if (boolOption(args, "rules")) {
      const list = RULES.map((r) => ({
        id: r.id,
        severity: r.severity,
        summary: r.summary,
        why: r.why,
      }));
      return {
        ok: true,
        data: { rules: list },
        text: list
          .map((r) => `${r.id} (${r.severity})\n  ${r.summary}\n  Why: ${r.why}`)
          .join("\n"),
      };
    }
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const result = await lintAll(dir, boolOption(args, "no-engine") ? undefined : deps.engine);
    return {
      ok: result.ok,
      data: result,
      text: formatCombined(result),
      ...(result.ok
        ? {}
        : { error: { code: "lint-failed", message: "The project has lint errors." } }),
    };
  },
};

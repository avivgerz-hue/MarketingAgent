import type { Program } from "acorn";
import type { Root } from "postcss";

export type Severity = "error" | "warning" | "info";

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  /** Path relative to the linted folder. */
  file: string;
  line: number;
  column: number;
  /** What to do instead. */
  fix?: string | undefined;
}

export interface ScriptBlock {
  code: string;
  /** Line in the file where the code starts. */
  line: number;
  /** The program, or undefined when it did not parse. */
  ast: Program | undefined;
}

export interface ExternalScript {
  src: string;
  line: number;
}

export interface StyleBlock {
  css: string;
  line: number;
  origin: "style-tag" | "style-attribute" | "css-file";
  root: Root | undefined;
}

export interface AttributeRef {
  element: string;
  name: string;
  value: string;
  line: number;
  column: number;
}

export interface TextRef {
  text: string;
  line: number;
}

export interface FileContext {
  path: string;
  kind: "html" | "js" | "css";
  source: string;
  scripts: ScriptBlock[];
  externalScripts: ExternalScript[];
  styles: StyleBlock[];
  attributes: AttributeRef[];
  texts: TextRef[];
}

export interface ProjectContext {
  files: FileContext[];
}

export interface Rule {
  id: string;
  severity: Severity;
  /** One sentence: what the rule forbids. */
  summary: string;
  /** One sentence: why, tied to a product rule. */
  why: string;
  check(project: ProjectContext): Omit<Finding, "rule" | "severity">[] | Finding[];
}

export interface LintReport {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  filesScanned: number;
  findings: Finding[];
}

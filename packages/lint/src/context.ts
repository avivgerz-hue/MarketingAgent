import { parse as parseJs } from "acorn";
import { parse as parseHtml } from "parse5";
import postcss from "postcss";
import type {
  AttributeRef,
  ExternalScript,
  FileContext,
  Finding,
  ScriptBlock,
  StyleBlock,
  TextRef,
} from "./types.js";

/** Minimal shape of the parse5 nodes we read. */
interface Node5 {
  nodeName: string;
  tagName?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: Node5[];
  content?: Node5;
  value?: string;
  sourceCodeLocation?: {
    startLine: number;
    startCol: number;
    attrs?: Record<string, { startLine: number; startCol: number }>;
  } | null;
}

const JS_TYPES = new Set(["", "text/javascript", "application/javascript", "module"]);

export interface ParseProblem {
  finding: Omit<Finding, "file">;
}

function parseScript(code: string, line: number, module: boolean): ScriptBlock {
  try {
    const ast = parseJs(code, {
      ecmaVersion: "latest",
      sourceType: module ? "module" : "script",
      allowReturnOutsideFunction: true,
      allowHashBang: true,
      locations: true,
    });
    return { code, line, ast };
  } catch {
    return { code, line, ast: undefined };
  }
}

function parseCss(css: string): StyleBlock["root"] {
  try {
    return postcss.parse(css);
  } catch {
    return undefined;
  }
}

function walk(node: Node5, visit: (node: Node5) => void): void {
  visit(node);
  for (const child of node.childNodes ?? []) walk(child, visit);
  if (node.content) walk(node.content, visit);
}

export function buildContext(path: string, source: string): FileContext {
  const kind = path.endsWith(".css") ? "css" : /\.(m?js|cjs)$/.test(path) ? "js" : "html";
  const context: FileContext = {
    path,
    kind,
    source,
    scripts: [],
    externalScripts: [],
    styles: [],
    attributes: [],
    texts: [],
  };

  if (kind === "js") {
    context.scripts.push(parseScript(source, 1, path.endsWith(".mjs")));
    return context;
  }
  if (kind === "css") {
    context.styles.push({ css: source, line: 1, origin: "css-file", root: parseCss(source) });
    return context;
  }

  const document = parseHtml(source, { sourceCodeLocationInfo: true }) as unknown as Node5;
  walk(document, (node) => {
    const tag = node.tagName;
    const loc = node.sourceCodeLocation;

    if (node.nodeName === "#text") {
      const text = node.value ?? "";
      if (text.trim().length > 0) {
        context.texts.push({ text, line: loc?.startLine ?? 1 } satisfies TextRef);
      }
      return;
    }
    if (!tag) return;

    for (const attr of node.attrs ?? []) {
      const attrLoc = loc?.attrs?.[attr.name];
      context.attributes.push({
        element: tag,
        name: attr.name,
        value: attr.value,
        line: attrLoc?.startLine ?? loc?.startLine ?? 1,
        column: attrLoc?.startCol ?? loc?.startCol ?? 1,
      } satisfies AttributeRef);
      if (attr.name === "style" && attr.value.trim().length > 0) {
        const css = `x{${attr.value}}`;
        context.styles.push({
          css,
          line: attrLoc?.startLine ?? loc?.startLine ?? 1,
          origin: "style-attribute",
          root: parseCss(css),
        });
      }
    }

    if (tag === "script") {
      const type = (node.attrs?.find((a) => a.name === "type")?.value ?? "").trim().toLowerCase();
      const src = node.attrs?.find((a) => a.name === "src")?.value;
      if (src !== undefined) {
        context.externalScripts.push({ src, line: loc?.startLine ?? 1 } satisfies ExternalScript);
        return;
      }
      if (!JS_TYPES.has(type)) return;
      const text = node.childNodes?.find((c) => c.nodeName === "#text");
      if (text?.value) {
        context.scripts.push(
          parseScript(text.value, text.sourceCodeLocation?.startLine ?? 1, type === "module"),
        );
      }
    } else if (tag === "style") {
      const text = node.childNodes?.find((c) => c.nodeName === "#text");
      if (text?.value) {
        context.styles.push({
          css: text.value,
          line: text.sourceCodeLocation?.startLine ?? 1,
          origin: "style-tag",
          root: parseCss(text.value),
        });
      }
    }
  });

  // Script and style text are code, not copy: remove them from the visible text list.
  context.texts = context.texts.filter(
    (t) =>
      !context.scripts.some((s) => s.code.includes(t.text)) &&
      !context.styles.some((s) => s.css.includes(t.text)),
  );
  return context;
}

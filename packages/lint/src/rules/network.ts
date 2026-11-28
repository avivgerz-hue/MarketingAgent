import type { ProjectContext, Rule } from "../types.js";
import { eachDeclaration, type Hit, isIdentifier, locate, walkAst } from "./helpers.js";

const NETWORK_GLOBALS = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"];
const REMOTE_URL = /^\s*(?:https?:)?\/\//i;
const URL_ATTRIBUTES = new Set(["src", "href", "poster", "data", "srcset", "xlink:href"]);

export const noNetwork: Rule = {
  id: "no-network",
  severity: "error",
  summary: "No network requests, remote URLs, CDN scripts or remote fonts.",
  why: "Rendering must work offline and never depend on a server being up. Vendor assets locally.",
  check: (project: ProjectContext) => {
    const hits: Hit[] = [];
    for (const file of project.files) {
      for (const attr of file.attributes) {
        if (URL_ATTRIBUTES.has(attr.name) && REMOTE_URL.test(attr.value)) {
          hits.push({
            file: file.path,
            line: attr.line,
            column: attr.column,
            message: `<${attr.element} ${attr.name}> points at a remote URL: ${attr.value.trim()}`,
            fix: "Copy the file into the project's assets folder and reference it by relative path.",
          });
        }
      }
      eachDeclaration(file, (decl, line) => {
        if (/url\(\s*['"]?\s*(?:https?:)?\/\//i.test(decl.value)) {
          hits.push({
            file: file.path,
            line,
            column: 1,
            message: `CSS ${decl.prop} loads a remote URL.`,
            fix: "Bundle the file into the project and reference it by relative path.",
          });
        }
      });
      for (const block of file.styles) {
        block.root?.walkAtRules("import", (rule) => {
          const target = rule.params.replace(/^url\(\s*/i, "").replace(/^['"]/, "");
          if (REMOTE_URL.test(target)) {
            hits.push({
              file: file.path,
              line: block.line + (rule.source?.start?.line ?? 1) - 1,
              column: 1,
              message: "@import loads a remote stylesheet.",
              fix: "Bundle the stylesheet into the project.",
            });
          }
        });
      }
      walkAst(file, (node, block) => {
        if (node.type !== "CallExpression" && node.type !== "NewExpression") return;
        const callee = (node as unknown as { callee: unknown }).callee;
        for (const name of NETWORK_GLOBALS) {
          if (isIdentifier(callee, name)) {
            hits.push({
              file: file.path,
              ...locate(block, node),
              message: `${name} makes a network request.`,
              fix: "Load data at build time and embed it in the project.",
            });
          }
        }
      });
    }
    return hits;
  },
};

import type { Node } from "acorn";
import type { Declaration } from "postcss";
import type { FileContext, Finding, ScriptBlock, StyleBlock } from "../types.js";

export type Hit = Omit<Finding, "rule" | "severity">;

/** Every parsed script node in a file, depth first, with the script block it belongs to. */
export function walkAst(
  file: FileContext,
  visit: (node: Node & Record<string, unknown>, block: ScriptBlock) => void,
): void {
  for (const block of file.scripts) {
    if (!block.ast) continue;
    const stack: unknown[] = [block.ast];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || typeof current !== "object") continue;
      if (Array.isArray(current)) {
        for (let i = current.length - 1; i >= 0; i -= 1) stack.push(current[i]);
        continue;
      }
      const node = current as Node & Record<string, unknown>;
      if (typeof node.type !== "string") continue;
      visit(node, block);
      for (const key of Object.keys(node)) {
        if (key === "loc" || key === "type") continue;
        const value = node[key];
        if (value && typeof value === "object") stack.push(value);
      }
    }
  }
}

/** File line and column of a script node, mapped out of its block. */
export function locate(block: ScriptBlock, node: Node): { line: number; column: number } {
  const loc = (node as Node & { loc?: { start: { line: number; column: number } } }).loc;
  return {
    line: block.line + (loc?.start.line ?? 1) - 1,
    column: (loc?.start.column ?? 0) + 1,
  };
}

/** Calls `visit` for every CSS declaration in a file with the file line it sits on. */
export function eachDeclaration(
  file: FileContext,
  visit: (decl: Declaration, line: number, block: StyleBlock) => void,
): void {
  for (const block of file.styles) {
    block.root?.walkDecls((decl) => {
      const start = decl.source?.start?.line ?? 1;
      visit(decl, block.line + start - 1, block);
    });
  }
}

export const isIdentifier = (node: unknown, name?: string): boolean => {
  const candidate = node as { type?: string; name?: string } | undefined;
  return candidate?.type === "Identifier" && (name === undefined || candidate.name === name);
};

/** True for `object.property` (or `object["property"]`), for example Date.now. */
export function isMember(node: unknown, object: string, property: string): boolean {
  const member = node as
    | {
        type?: string;
        object?: unknown;
        property?: { type?: string; name?: string; value?: unknown };
        computed?: boolean;
      }
    | undefined;
  if (member?.type !== "MemberExpression" || !isIdentifier(member.object, object)) return false;
  if (!member.computed) return member.property?.name === property;
  return member.property?.type === "Literal" && member.property.value === property;
}

/**
 * Patches: what changed between two video.json documents, as a list of operations that can be
 * applied again. The format is the subset of RFC 6902 that a diff needs (add, remove, replace),
 * with JSON Pointer paths. Arrays are compared by position, except that two arrays whose items
 * are all objects with a unique string `id` (scenes, layers) are compared by id when they hold
 * the same ids in a different order or with ones added or removed: then the whole array is one
 * replace, which is always correct.
 */

export type PatchOp =
  | { op: "add"; path: string; value: unknown }
  | { op: "remove"; path: string }
  | { op: "replace"; path: string; value: unknown };

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const escapeKey = (key: string): string => key.replace(/~/g, "~0").replace(/\//g, "~1");
const unescapeKey = (key: string): string => key.replace(/~1/g, "/").replace(/~0/g, "~");

export function pointer(parts: readonly (string | number)[]): string {
  return parts.map((p) => `/${escapeKey(String(p))}`).join("");
}

export function parsePointer(path: string): string[] {
  if (path === "") return [];
  return path
    .split("/")
    .slice(1)
    .map((p) => unescapeKey(p));
}

function isObject(value: unknown): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((k) => k in b && equal(a[k], b[k]));
  }
  return false;
}

/** Operations that turn `before` into `after`. Empty when they are equal. */
export function diffJson(before: unknown, after: unknown): PatchOp[] {
  const ops: PatchOp[] = [];
  walk(before, after, [], ops);
  return ops;
}

function sameIds(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((x, i) => idOf(x) === idOf(b[i]));
}

function idOf(value: unknown): string | undefined {
  return isObject(value) && typeof value.id === "string" ? value.id : undefined;
}

function walk(a: unknown, b: unknown, path: (string | number)[], ops: PatchOp[]): void {
  if (equal(a, b)) return;
  if (isObject(a) && isObject(b)) {
    for (const key of Object.keys(a)) {
      if (!(key in b)) ops.push({ op: "remove", path: pointer([...path, key]) });
    }
    for (const key of Object.keys(b)) {
      if (!(key in a)) ops.push({ op: "add", path: pointer([...path, key]), value: b[key] });
      else walk(a[key], b[key], [...path, key], ops);
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const keyed = a.every((x) => idOf(x) !== undefined) && b.every((x) => idOf(x) !== undefined);
    if (a.length !== b.length || (keyed && !sameIds(a, b))) {
      ops.push({ op: "replace", path: pointer(path), value: b });
      return;
    }
    for (let i = 0; i < a.length; i++) walk(a[i], b[i], [...path, i], ops);
    return;
  }
  ops.push({ op: "replace", path: pointer(path), value: b });
}

/** Applies a patch to a copy of the document. Throws when a path does not exist. */
export function applyPatch<T>(document: T, ops: readonly PatchOp[]): T {
  let root = structuredClone(document) as unknown as Json;
  for (const op of ops) {
    const parts = parsePointer(op.path);
    if (parts.length === 0) {
      if (op.op === "remove") throw new Error("Cannot remove the document root.");
      root = structuredClone(op.value) as Json;
      continue;
    }
    let node: Json = root;
    for (const part of parts.slice(0, -1)) {
      const next: Json | undefined = Array.isArray(node)
        ? node[Number(part)]
        : isObject(node)
          ? node[part]
          : undefined;
      if (next === undefined) throw new Error(`The path ${op.path} does not exist.`);
      node = next;
    }
    const last = parts[parts.length - 1] as string;
    if (Array.isArray(node)) {
      const index = Number(last);
      if (op.op === "remove") node.splice(index, 1);
      else if (op.op === "add") node.splice(index, 0, structuredClone(op.value) as Json);
      else node[index] = structuredClone(op.value) as Json;
    } else if (isObject(node)) {
      if (op.op === "remove") delete node[last];
      else node[last] = structuredClone(op.value) as Json;
    } else {
      throw new Error(`The path ${op.path} does not exist.`);
    }
  }
  return root as unknown as T;
}

/** A short human line for one operation: "replace /meta/seed". */
export function describeOp(op: PatchOp): string {
  return `${op.op} ${op.path}`;
}

export { equal as jsonEqual };

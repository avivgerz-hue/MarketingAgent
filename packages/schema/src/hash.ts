import { createHash } from "node:crypto";

/** JSON with sorted keys, so equal data always gives equal text. Undefined fields are dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value))
    return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/** SHA-256 of a value's canonical JSON, or of raw bytes, as hex. */
export function hashOf(value: unknown): string {
  return createHash("sha256")
    .update(value instanceof Uint8Array ? value : canonicalJson(value))
    .digest("hex");
}

/** A short form for file names and logs. */
export function shortHash(hash: string, length = 16): string {
  return hash.slice(0, length);
}

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  formatIssues,
  type StyleOverrides,
  type StylePack,
  StylePackSchema,
} from "@marketingagent/schema";

export class StyleError extends Error {
  override name = "StyleError";
}

function packsDir(): URL {
  return new URL("../../../styles/packs/", import.meta.url);
}

export function listStylePacks(): string[] {
  return readdirSync(fileURLToPath(packsDir()))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -5))
    .sort();
}

export function loadStylePack(id: string): StylePack {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new StyleError(`"${id}" is not a valid style pack id.`);
  let raw: string;
  try {
    raw = readFileSync(fileURLToPath(new URL(`${id}.json`, packsDir())), "utf8");
  } catch {
    throw new StyleError(
      `There is no style pack "${id}". Available: ${listStylePacks().join(", ")}.`,
    );
  }
  const parsed = StylePackSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw new StyleError(`The style pack "${id}" is invalid:\n${formatIssues(issues)}`);
  }
  return parsed.data;
}

function mergeObject<T extends object>(base: T, patch: Partial<T> | undefined): T {
  if (!patch) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = out[key];
    out[key] =
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      current &&
      typeof current === "object"
        ? mergeObject(current as object, value as object)
        : value;
  }
  return out as T;
}

/** A pack with the video's overrides applied. The result is a complete, valid pack. */
export function resolveStyle(id: string, overrides?: StyleOverrides): StylePack {
  const pack = loadStylePack(id);
  if (!overrides) return pack;
  const merged = mergeObject(pack, overrides as Partial<StylePack>);
  const check = StylePackSchema.safeParse(merged);
  if (!check.success) {
    const issues = check.error.issues.map((i) => ({
      path: `style.overrides.${i.path.join(".")}`,
      message: i.message,
    }));
    throw new StyleError(`The style overrides produce an invalid pack:\n${formatIssues(issues)}`);
  }
  return check.data;
}

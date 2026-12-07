import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  AudioPackSchema,
  CaptionPackSchema,
  formatIssues,
  MIX_PARTS,
  MotionPackSchema,
  type StyleMix,
  type StyleOverrides,
  type StylePack,
  StylePackSchema,
  TokensSchema,
} from "@marketingagent/schema";

export class StyleError extends Error {
  override name = "StyleError";
}

/** The folder that holds every built-in style pack, one folder per pack. */
export function stylesRoot(): URL {
  return new URL("../../../styles/", import.meta.url);
}

/**
 * Extra folders that hold custom packs (a brand's own pack lives in its project's `styles/`).
 * They are searched before the built-in packs, so a project can carry its own look.
 */
const extraRoots: string[] = [];

/** Makes the packs in `dir` (one folder per pack) available. Safe to call again. */
export function addStylesRoot(dir: string): void {
  const normalized = dir.endsWith("/") ? dir : `${dir}/`;
  if (!extraRoots.includes(normalized)) extraRoots.push(normalized);
}

export function packDir(id: string): URL {
  for (const root of extraRoots) {
    if (existsSync(`${root}${id}/tokens.json`)) return pathToFileURL(`${root}${id}/`);
  }
  return new URL(`${id}/`, stylesRoot());
}

/** The files a pack folder is made of. */
export const PACK_FILES = ["tokens.json", "motion.json", "audio.json", "caption.json"] as const;

/** Every folder under styles/ (and any extra root) that holds a tokens.json is a pack. */
export function listStylePacks(): string[] {
  const roots = [...extraRoots, fileURLToPath(stylesRoot())];
  const ids = new Set<string>();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const e of readdirSync(root, { withFileTypes: true }))
      if (e.isDirectory() && existsSync(`${root}${e.name}/tokens.json`)) ids.add(e.name);
  }
  return [...ids].sort();
}

/** The ids of built-in packs only, for tests and for choosing the nearest pack to a brand. */
export function listBuiltInPacks(): string[] {
  const root = fileURLToPath(stylesRoot());
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(`${root}${e.name}/tokens.json`))
    .map((e) => e.name)
    .sort();
}

function readJson(id: string, file: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(fileURLToPath(new URL(file, packDir(id))), "utf8");
  } catch {
    throw new StyleError(`The style pack "${id}" has no ${file}.`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new StyleError(
      `The style pack "${id}" has invalid JSON in ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

type Issue = { path: string; message: string };

function issuesOf(
  file: string,
  error: { issues: readonly { path: PropertyKey[]; message: string }[] },
): Issue[] {
  return error.issues.map((i) => ({
    path: `${file}:${i.path.map(String).join(".")}`,
    message: i.message,
  }));
}

/** Reads and checks the four files of a pack and assembles them into one pack. */
export function loadStylePack(id: string): StylePack {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new StyleError(`"${id}" is not a valid style pack id.`);
  if (!existsSync(fileURLToPath(new URL("tokens.json", packDir(id))))) {
    throw new StyleError(
      `There is no style pack "${id}". Available: ${listStylePacks().join(", ")}.`,
    );
  }
  const issues: Issue[] = [];
  const tokens = TokensSchema.safeParse(readJson(id, "tokens.json"));
  if (!tokens.success) issues.push(...issuesOf("tokens.json", tokens.error));
  const motion = MotionPackSchema.safeParse(readJson(id, "motion.json"));
  if (!motion.success) issues.push(...issuesOf("motion.json", motion.error));
  const audio = AudioPackSchema.safeParse(readJson(id, "audio.json"));
  if (!audio.success) issues.push(...issuesOf("audio.json", audio.error));
  const caption = CaptionPackSchema.safeParse(readJson(id, "caption.json"));
  if (!caption.success) issues.push(...issuesOf("caption.json", caption.error));
  if (!tokens.success || !motion.success || !audio.success || !caption.success) {
    throw new StyleError(`The style pack "${id}" is invalid:\n${formatIssues(issues)}`);
  }
  if (tokens.data.id !== id) {
    throw new StyleError(
      `The style pack folder "${id}" has the id "${tokens.data.id}" in tokens.json.`,
    );
  }
  const { schema: _t, ...rest } = tokens.data;
  const assembled = {
    ...rest,
    schema: 2 as const,
    motion: motion.data,
    audio: audio.data,
    caption: caption.data,
  };
  const checked = StylePackSchema.safeParse(assembled);
  if (!checked.success) {
    throw new StyleError(
      `The style pack "${id}" is invalid:\n${formatIssues(issuesOf("pack", checked.error))}`,
    );
  }
  return checked.data;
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

/** Applies overrides to a pack and checks the result. Used for video.json overrides and brand variants. */
export function applyOverrides(pack: StylePack, overrides: StyleOverrides | undefined): StylePack {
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

/**
 * One pack assembled from parts of others: the type of one, the colors of another. The result
 * takes the id of the color source, so it picks up that pack's color grade.
 */
export function mixStylePacks(base: string, mix: StyleMix): StylePack {
  const part = (name: (typeof MIX_PARTS)[number]) => loadStylePack(mix[name] ?? base);
  const type = part("type");
  const color = part("color");
  const motion = part("motion");
  const shape = part("shape");
  const finish = part("finish");
  const audio = part("audio");
  const caption = part("caption");
  const names = [...new Set(MIX_PARTS.map((p) => part(p).name))];
  const mixed: StylePack = {
    ...color,
    name: names.join(" + "),
    description: `A mix: ${MIX_PARTS.filter((p) => mix[p])
      .map((p) => `${p} from ${mix[p]}`)
      .join(", ")}.`,
    fonts: type.fonts,
    type: type.type,
    typography: type.typography,
    scale: type.scale,
    motion: motion.motion,
    grid: shape.grid,
    shape: shape.shape,
    finish: { ...finish.finish, look: color.finish.look, grade: color.finish.grade },
    audio: audio.audio,
    caption: caption.caption,
  };
  const check = StylePackSchema.safeParse(mixed);
  if (!check.success) {
    throw new StyleError(
      `The style mix is invalid:\n${formatIssues(issuesOf("mix", check.error))}`,
    );
  }
  return check.data;
}

/** A pack with the video's mix and overrides applied. The result is a complete, valid pack. */
export function resolveStyle(id: string, overrides?: StyleOverrides, mix?: StyleMix): StylePack {
  const base = mix && Object.keys(mix).length > 0 ? mixStylePacks(id, mix) : loadStylePack(id);
  return applyOverrides(base, overrides);
}

/** Parses "type:editorial-serif,color:neo-brutalist" into a mix. Throws a readable error. */
export function parseMix(text: string): StyleMix {
  const mix: Record<string, string> = {};
  for (const piece of text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)) {
    const [part, pack] = piece.split(":").map((t) => t.trim());
    if (!part || !pack || !(MIX_PARTS as readonly string[]).includes(part)) {
      throw new StyleError(
        `"${piece}" is not part:pack. Parts: ${MIX_PARTS.join(", ")}. Example: type:editorial-serif,color:neo-brutalist`,
      );
    }
    if (!listStylePacks().includes(pack)) {
      throw new StyleError(
        `There is no style pack "${pack}". Available: ${listStylePacks().join(", ")}.`,
      );
    }
    mix[part] = pack;
  }
  return mix as StyleMix;
}

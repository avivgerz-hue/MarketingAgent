/**
 * Versions of video.json. Every change to the file is recorded as a version: a full snapshot and
 * the patch from the version before. Changes made by `edit`, `restore`, `variants --apply` and by
 * hand are all found the same way: `syncVersions` compares video.json with the newest snapshot
 * and records a version when they differ. Commands call it on load, so nothing is missed and
 * editing the file directly still works.
 *
 * Layout: .marketingagent/versions/index.json and v0001.json, v0002.json, ...
 * History is linear: `restore` copies an old version forward as a new one, it never rewrites history.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashOf } from "@marketingagent/schema";
import { applyPatch, diffJson, jsonEqual, type PatchOp, parsePointer } from "./patch.js";

export type VersionSource = "init" | "edit" | "restore" | "variants" | "manual";

export interface VersionEntry {
  v: number;
  parent: number | null;
  /** ISO time the version was recorded. Metadata only: nothing in a render reads it. */
  at: string;
  label: string;
  source: VersionSource;
  /** The words of the request, for an `edit`. */
  request?: string;
  hash: string;
  /** The patch from the parent. */
  ops: PatchOp[];
  /** One line per area changed, in plain words. */
  summary: string[];
}

export interface VersionIndex {
  schema: 1;
  head: number;
  versions: VersionEntry[];
}

export class VersionError extends Error {
  override name = "VersionError";
  constructor(
    readonly code: "unknown-version" | "no-video" | "bad-json",
    message: string,
  ) {
    super(message);
  }
}

export function versionsDir(projectRoot: string): string {
  return join(projectRoot, ".marketingagent", "versions");
}

const snapshotName = (v: number): string => `v${String(v).padStart(4, "0")}.json`;

export function readIndex(projectRoot: string): VersionIndex | undefined {
  const file = join(versionsDir(projectRoot), "index.json");
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, "utf8")) as VersionIndex;
}

export function readSnapshot(projectRoot: string, v: number): unknown {
  const file = join(versionsDir(projectRoot), snapshotName(v));
  if (!existsSync(file)) {
    throw new VersionError(
      "unknown-version",
      `There is no version ${v}. Run \`versions\` to list them.`,
    );
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The areas and scenes a change touches, in plain words. */
export function summarize(before: unknown, after: unknown): string[] {
  const rest = (doc: unknown) => {
    const { scenes: _scenes, ...others } = (doc ?? {}) as { scenes?: unknown };
    return others;
  };
  const lines = new Map<string, number>();
  for (const op of diffJson(rest(before), rest(after))) {
    const parts = parsePointer(op.path);
    const area =
      parts[0] === "audio" && parts[1]
        ? `audio ${parts[1]}`
        : parts[0]
          ? parts[0]
          : "the whole file";
    lines.set(area, (lines.get(area) ?? 0) + 1);
  }
  const byId = (doc: unknown) =>
    new Map(
      ((doc as { scenes?: { id: string }[] } | undefined)?.scenes ?? []).map((s) => [s.id, s]),
    );
  const was = byId(before);
  const now = byId(after);
  const out = [...lines].map(([area, n]) => `${area} (${n} change${n === 1 ? "" : "s"})`);
  for (const [id, scene] of now) {
    const old = was.get(id);
    if (!old) out.push(`scene ${id} (added)`);
    else {
      const n = diffJson(old, scene).length;
      if (n > 0) out.push(`scene ${id} (${n} change${n === 1 ? "" : "s"})`);
    }
  }
  for (const id of was.keys()) if (!now.has(id)) out.push(`scene ${id} (removed)`);
  const order = [...was.keys()].filter((id) => now.has(id));
  const newOrder = [...now.keys()].filter((id) => was.has(id));
  if (order.join() !== newOrder.join()) out.push("the order of the scenes");
  return out;
}

function writeIndex(projectRoot: string, index: VersionIndex): void {
  writeFileSync(
    join(versionsDir(projectRoot), "index.json"),
    `${JSON.stringify(index, null, 2)}\n`,
  );
}

export interface RecordOptions {
  label?: string;
  source?: VersionSource;
  request?: string;
}

export interface SyncResult {
  version: number;
  /** False when video.json already matched the newest version. */
  created: boolean;
}

/** Records video.json as a new version when it differs from the newest one. */
export function syncVersions(projectRoot: string, options: RecordOptions = {}): SyncResult {
  const file = join(projectRoot, "video.json");
  if (!existsSync(file))
    throw new VersionError("no-video", `There is no video.json in ${projectRoot}.`);
  let current: unknown;
  try {
    current = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new VersionError(
      "bad-json",
      `video.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const dir = versionsDir(projectRoot);
  mkdirSync(dir, { recursive: true });
  const hash = hashOf(current);
  const index = readIndex(projectRoot);
  const at = new Date().toISOString();
  if (!index) {
    const first: VersionEntry = {
      v: 1,
      parent: null,
      at,
      label: options.label ?? "first version",
      source: options.source ?? "init",
      ...(options.request ? { request: options.request } : {}),
      hash,
      ops: [],
      summary: [],
    };
    writeFileSync(join(dir, snapshotName(1)), `${JSON.stringify(current, null, 2)}\n`);
    writeIndex(projectRoot, { schema: 1, head: 1, versions: [first] });
    return { version: 1, created: true };
  }
  const head = index.versions.find((v) => v.v === index.head) as VersionEntry;
  if (head.hash === hash) return { version: head.v, created: false };
  const previous = readSnapshot(projectRoot, head.v);
  const next = index.versions.length + 1;
  const entry: VersionEntry = {
    v: next,
    parent: head.v,
    at,
    label: options.label ?? labelFor(previous, current),
    source: options.source ?? "manual",
    ...(options.request ? { request: options.request } : {}),
    hash,
    ops: diffJson(previous, current),
    summary: summarize(previous, current),
  };
  writeFileSync(join(dir, snapshotName(next)), `${JSON.stringify(current, null, 2)}\n`);
  writeIndex(projectRoot, { schema: 1, head: next, versions: [...index.versions, entry] });
  return { version: next, created: true };
}

function labelFor(before: unknown, after: unknown): string {
  const areas = summarize(before, after);
  if (areas.length === 0) return "no change";
  const names = areas.map((a) => a.replace(/ \((?:\d+ changes?|added|removed)\)$/, ""));
  return `changed ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
}

/** Writes an old version back to video.json as a new version. Unsaved changes are kept as a version first. */
export function restoreVersion(
  projectRoot: string,
  v: number,
): { restored: number; version: number; savedBefore: number | undefined } {
  const before = syncVersions(projectRoot);
  const snapshot = readSnapshot(projectRoot, v);
  writeFileSync(join(projectRoot, "video.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
  const after = syncVersions(projectRoot, { label: `restore of version ${v}`, source: "restore" });
  return {
    restored: v,
    version: after.version,
    savedBefore: before.created ? before.version : undefined,
  };
}

export interface VersionDiff {
  from: number;
  to: number;
  ops: PatchOp[];
  summary: string[];
  scenes: { added: string[]; removed: string[]; changed: string[]; unchanged: string[] };
  /** The same patch applied to the first version gives the second. */
  equal: boolean;
}

export function diffVersions(projectRoot: string, from: number, to: number): VersionDiff {
  const a = readSnapshot(projectRoot, from) as { scenes?: { id: string }[] };
  const b = readSnapshot(projectRoot, to) as { scenes?: { id: string }[] };
  const ops = diffJson(a, b);
  const sceneA = new Map((a.scenes ?? []).map((s) => [s.id, s]));
  const sceneB = new Map((b.scenes ?? []).map((s) => [s.id, s]));
  const scenes = {
    added: [] as string[],
    removed: [] as string[],
    changed: [] as string[],
    unchanged: [] as string[],
  };
  for (const [id, scene] of sceneB) {
    const old = sceneA.get(id);
    if (!old) scenes.added.push(id);
    else if (jsonEqual(old, scene)) scenes.unchanged.push(id);
    else scenes.changed.push(id);
  }
  for (const id of sceneA.keys()) if (!sceneB.has(id)) scenes.removed.push(id);
  return {
    from,
    to,
    ops,
    summary: summarize(a, b),
    scenes,
    equal: jsonEqual(applyPatch(a, ops), b),
  };
}

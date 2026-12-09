import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseVideo, type VideoJson } from "@marketingagent/schema";
import { loadProject, ProjectError, safeReadAsset } from "../project.js";
import { makeEditContext, sceneHashes } from "./context.js";
import { type EditResult, planEdit } from "./engine.js";
import type { Stale } from "./types.js";
import { type SyncResult, syncVersions } from "./versions.js";

export interface EditProjectOptions {
  /** Plan and report, write nothing. */
  dryRun?: boolean;
}

export interface EditProjectResult extends EditResult {
  written: boolean;
  /** The version this edit became. Absent for a dry run. */
  version?: number;
  /** The version that held the file's earlier, unrecorded state, when there was one. */
  savedBefore?: number;
  /** Commands to run now, in order, because generated files are out of date. */
  next: string[];
  /** Scenes whose clips will be rendered again. The rest come from the cache. */
  rerender: string[];
}

const STEP_ORDER: Record<Stale, number> = { voice: 0, music: 1, sfx: 2, captions: 3, mix: 4 };

/** The commands that bring generated sound back in line, in the order they must run. */
export function nextCommands(stale: readonly Stale[], root: string, voiced: boolean): string[] {
  const has = (file: string) => existsSync(join(root, "audio", file));
  const wanted = new Set<string>();
  for (const s of stale) {
    if (s === "voice" && has("voice.words.json")) {
      wanted.add("voice");
      wanted.add("retime");
      wanted.add("snap");
    }
    if (s === "music" && (has("music.wav") || has("music.json"))) wanted.add("music");
    if (s === "sfx" && (has("sfx.plan.json") || has("sfx.wav"))) wanted.add("sfx");
    if (s === "captions" && voiced && existsSync(join(root, "captions"))) wanted.add("captions");
    if (s === "mix" && has("mix.wav")) wanted.add("mix");
  }
  // mix always follows anything it is made from
  if (wanted.size > 0 && has("mix.wav")) wanted.add("mix");
  const order = ["voice", "retime", "music", "snap", "sfx", "captions", "mix"];
  return order.filter((c) => wanted.has(c)).map((c) => (c === "snap" ? "snap" : c));
}

export { STEP_ORDER };

/**
 * Applies one plain request to a project's video.json: plans it, proves the change guard, writes
 * the file and records the result as a version. The file as it was is recorded first, so an edit
 * never swallows changes made by hand.
 */
export async function editProject(
  dir: string,
  request: string,
  options: EditProjectOptions = {},
): Promise<EditProjectResult> {
  const project = await loadProject(dir, { record: false });
  const readAsset = (path: string) => safeReadAsset(project.paths.root, path);
  const result = planEdit(project.video, request, {
    readAsset,
    context: (v: VideoJson) => makeEditContext(v, { readAsset }),
    hashes: (v, aspect) => sceneHashes(v, aspect, readAsset),
  });
  const voiced = (result.video.audio?.voice?.lines.length ?? 0) > 0;
  const rerender = result.guard.changed;
  const out: EditProjectResult = {
    ...result,
    written: false,
    next: nextCommands(result.stale, project.paths.root, voiced),
    rerender,
  };
  if (options.dryRun) return out;
  let before: SyncResult;
  try {
    before = syncVersions(project.paths.root);
  } catch (error) {
    throw new ProjectError("usage", error instanceof Error ? error.message : String(error));
  }
  const text = `${JSON.stringify(result.video, null, 2)}\n`;
  if (!parseVideo(JSON.parse(text)).ok)
    throw new ProjectError("invalid-video", "The edited file did not validate.");
  await writeFile(project.paths.videoJson, text);
  const after = syncVersions(project.paths.root, {
    label: request,
    source: "edit",
    request,
  });
  return {
    ...out,
    written: true,
    version: after.version,
    ...(before.created ? { savedBefore: before.version } : {}),
  };
}

/** The raw text of video.json, for callers that want the file as it is. */
export async function readVideoText(dir: string): Promise<string> {
  return readFile(join(dir, "video.json"), "utf8");
}

/**
 * `edit`: a plain request becomes concrete parameter changes. The request is split into steps,
 * each step is matched to one vocabulary entry, the entries change a copy of video.json in turn,
 * and the change guard then proves that no scene changed that the request did not ask to change.
 */
import type { Aspect, VideoJson } from "@marketingagent/schema";
import { parseVideo } from "@marketingagent/schema";
import { makeEditContext } from "./context.js";
import { diffJson, jsonEqual, type PatchOp } from "./patch.js";
import {
  type EditArgs,
  type EditContext,
  type EditEntry,
  EditRefusal,
  type Stale,
} from "./types.js";
import { EDIT_ENTRIES } from "./vocabulary.js";

export interface EditStep {
  entry: string;
  title: string;
  /** The words of the request this step understood. */
  words: string;
  notes: string[];
}

export interface GuardReport {
  /** The aspect the scene hashes were compared in. */
  aspect: Aspect;
  /** Scenes whose content hash did not move. */
  unchanged: string[];
  /** Scenes whose content hash moved. */
  changed: string[];
  /** Scenes the request was allowed to change. "all" for a look or format change. */
  allowed: "all" | string[];
  /** A scene that changed without being meant to. Empty means the guard holds. */
  violations: { scene: string; reason: string }[];
}

export interface EditResult {
  request: string;
  steps: EditStep[];
  before: VideoJson;
  video: VideoJson;
  ops: PatchOp[];
  stale: Stale[];
  notes: string[];
  guard: GuardReport;
}

export class EditError extends Error {
  override name = "EditError";
  constructor(
    readonly code: "no-match" | "refused" | "invalid-result" | "guard",
    message: string,
    readonly fix?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/^\s*(please|can you|could you|would you|i want to|i'd like to|let'?s|now)[\s,]+/g, "")
    .replace(/[.!?\s]+$/g, "")
    .trim();
}

/** Splits "A and B, then C" at its connectors, never inside quotes. */
export function splitRequest(raw: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote = "";
  const connector = /^(?:\s*,?\s*(?:and then|then|and also|also|and|plus|;)\s+|\s*[,;]\s+)/i;
  for (let i = 0; i < raw.length; ) {
    const ch = raw[i] as string;
    if (quote) {
      current += ch;
      if (ch === quote) quote = "";
      i++;
      continue;
    }
    if (ch === '"' || ch === "“") {
      quote = ch === "“" ? "”" : '"';
      current += ch;
      i++;
      continue;
    }
    const m = connector.exec(raw.slice(i));
    if (m && current.trim().length > 0) {
      parts.push(current.trim());
      current = "";
      i += m[0].length;
      continue;
    }
    current += ch;
    i++;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

interface Matched {
  entry: EditEntry;
  args: EditArgs;
}

function matchOne(raw: string, ctx: EditContext, video: VideoJson): Matched | undefined {
  const text = normalize(raw);
  for (const entry of EDIT_ENTRIES) {
    for (const pattern of entry.patterns) {
      const match = text.match(pattern);
      if (!match) continue;
      const args: EditArgs = { raw, text, match };
      if (entry.accepts && !entry.accepts(args, ctx, video)) continue;
      return { entry, args };
    }
  }
  return undefined;
}

/** The entries a request could mean, for the help line when nothing matches. */
const STOP_WORDS = new Set([
  "make",
  "it",
  "the",
  "a",
  "an",
  "to",
  "of",
  "and",
  "more",
  "less",
  "with",
  "for",
  "this",
  "that",
  "please",
  "can",
  "you",
  "my",
  "film",
  "video",
  "scene",
  "scenes",
  "like",
  "look",
  "some",
  "its",
  "use",
  "put",
  "get",
  "set",
  "change",
  "all",
  "just",
  "very",
  "too",
  "bit",
  "little",
]);

/** The entries a request could mean, for the help line when nothing matches. */
export function suggest(text: string, limit = 5): EditEntry[] {
  const words = new Set(
    normalize(text)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w)),
  );
  return EDIT_ENTRIES.map((e) => {
    const hay = `${e.title} ${e.does} ${e.examples.join(" ")}`.toLowerCase();
    let score = 0;
    for (const w of words) if (hay.includes(w)) score++;
    return { e, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.e);
}

/** Understands a request as a list of steps, without changing anything. */
export function understand(
  request: string,
  video: VideoJson,
  ctx: EditContext,
): { entry: EditEntry; words: string; args: EditArgs }[] {
  const pieces = splitRequest(request);
  const steps: { entry: EditEntry; words: string; args: EditArgs }[] = [];
  const unmatched: string[] = [];
  const whole = matchOne(request, ctx, video);
  for (const piece of pieces) {
    const solo = matchOne(piece, ctx, video);
    if (solo) {
      steps.push({ entry: solo.entry, words: piece, args: solo.args });
      continue;
    }
    // "5 and a half seconds shorter" only means something when joined to the piece before it
    const prev = steps[steps.length - 1];
    const joined = prev ? matchOne(`${prev.words} and ${piece}`, ctx, video) : undefined;
    if (prev && joined && joined.entry.id === prev.entry.id) {
      steps[steps.length - 1] = {
        entry: joined.entry,
        words: `${prev.words} and ${piece}`,
        args: joined.args,
      };
      continue;
    }
    unmatched.push(piece);
  }
  // when the pieces do not each make sense, the whole sentence may still be one request
  if ((steps.length === 0 || unmatched.length > 0) && whole)
    return [{ entry: whole.entry, words: request, args: whole.args }];
  if (steps.length === 0 || unmatched.length > 0) {
    const bad = unmatched.length > 0 ? unmatched.join(" / ") : request;
    const hints = suggest(bad);
    throw new EditError(
      "no-match",
      `I do not know how to do "${bad}".`,
      hints.length > 0
        ? `Closest: ${hints.map((h) => `"${h.examples[0]}"`).join(", ")}. Every request is listed in references/edits.md, or edit video.json directly.`
        : "See references/edits.md for every request, or edit video.json directly.",
      { suggestions: hints.map((h) => h.id) },
    );
  }
  return steps;
}

function combineScope(scopes: ("none" | "all" | string[])[]): "all" | string[] {
  if (scopes.includes("all")) return "all";
  return [...new Set(scopes.flatMap((s) => (s === "none" ? [] : s)))];
}

export interface PlanOptions {
  readAsset?: (path: string) => Uint8Array;
  /** Context of the caller, to reuse caches. Built from the video otherwise. */
  context?: (video: VideoJson) => EditContext;
  hashes: (video: VideoJson, aspect: Aspect) => Map<string, string>;
}

/** Plans an edit and checks the guard. Throws EditError when the request cannot be done safely. */
export function planEdit(video: VideoJson, request: string, options: PlanOptions): EditResult {
  const makeCtx =
    options.context ??
    ((v) => makeEditContext(v, options.readAsset ? { readAsset: options.readAsset } : {}));
  let ctx = makeCtx(video);
  const steps = understand(request, video, ctx);
  let current = structuredClone(video);
  const scopes: ("none" | "all" | string[])[] = [];
  const stale = new Set<Stale>();
  const done: EditStep[] = [];
  const notes: string[] = [];
  for (const step of steps) {
    try {
      const out = step.entry.plan(current, step.args, ctx);
      current = out.video;
      scopes.push(out.scope);
      for (const s of out.stale) stale.add(s);
      notes.push(...out.notes);
      done.push({
        entry: step.entry.id,
        title: step.entry.title,
        words: step.words,
        notes: out.notes,
      });
    } catch (error) {
      if (error instanceof EditRefusal)
        throw new EditError("refused", `"${step.words}": ${error.message}`, error.fix);
      throw error;
    }
    ctx = makeCtx(current);
  }
  const parsed = parseVideo(current);
  if (!parsed.ok) {
    throw new EditError(
      "invalid-result",
      `The edit would make video.json invalid: ${parsed.issues[0]?.message ?? "unknown problem"}.`,
      "Nothing was changed. Edit video.json by hand for this one.",
      { issues: parsed.issues.slice(0, 5) },
    );
  }
  const ops = diffJson(video, parsed.video);
  if (ops.length === 0)
    throw new EditError(
      "refused",
      `"${request}" would not change anything: the film is already like that.`,
    );
  const allowed = combineScope(scopes);
  const guard = runGuard(video, parsed.video, allowed, options.hashes);
  if (guard.violations.length > 0) {
    throw new EditError(
      "guard",
      `The change guard stopped this edit: ${guard.violations.map((v) => `${v.scene} (${v.reason})`).join("; ")}.`,
      "Nothing was changed. This is a bug in the edit vocabulary: report it, or edit video.json by hand.",
      guard,
    );
  }
  return {
    request,
    steps: done,
    before: video,
    video: parsed.video,
    ops,
    stale: [...stale],
    notes,
    guard,
  };
}

/**
 * The change guard. A scene that the request was not meant to change keeps its content hash, and
 * a scene whose own JSON did not change moves only when the request changed the whole look.
 */
export function runGuard(
  before: VideoJson,
  after: VideoJson,
  allowed: "all" | string[],
  hashes: PlanOptions["hashes"],
): GuardReport {
  const aspect = (
    after.meta.aspects.includes(before.meta.aspects[0] as Aspect)
      ? before.meta.aspects[0]
      : after.meta.aspects[0]
  ) as Aspect;
  const was = hashes(before, aspect);
  const now = hashes(after, aspect);
  const beforeScenes = new Map(before.scenes.map((s) => [s.id, s]));
  const unchanged: string[] = [];
  const changed: string[] = [];
  const violations: GuardReport["violations"] = [];
  for (const scene of after.scenes) {
    const old = was.get(scene.id);
    const cur = now.get(scene.id);
    if (old === undefined || cur === undefined) continue;
    if (old === cur) {
      unchanged.push(scene.id);
      continue;
    }
    changed.push(scene.id);
    if (allowed === "all") continue;
    if (!allowed.includes(scene.id)) {
      const sameJson = jsonEqual(beforeScenes.get(scene.id), scene);
      violations.push({
        scene: scene.id,
        reason: sameJson
          ? "its own settings are untouched but its picture changed"
          : "it was edited but the request did not name it",
      });
    }
  }
  return { aspect, unchanged, changed, allowed, violations };
}

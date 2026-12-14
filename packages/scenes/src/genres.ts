import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type GenreId,
  type GenrePlaybook,
  GenrePlaybookSchema,
  PACK_TRANSITIONS,
} from "@marketingagent/schema";
import { listStylePacks } from "./packs.js";
import { getTemplate } from "./templates/index.js";

export class GenreError extends Error {
  override name = "GenreError";
}

/** The folder that holds the genre playbooks, one folder per genre. */
export function genresRoot(): URL {
  return new URL("../../../genres/", import.meta.url);
}

export function listGenres(): string[] {
  const root = fileURLToPath(genresRoot());
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(`${root}${e.name}/playbook.json`))
    .map((e) => e.name)
    .sort();
}

/** Reads and checks one playbook against its schema. */
export function loadGenre(id: string): GenrePlaybook {
  const file = new URL(`${id}/playbook.json`, genresRoot());
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(fileURLToPath(file), "utf8"));
  } catch (error) {
    throw new GenreError(
      `There is no genre "${id}" (${(error as Error).message}). Available: ${listGenres().join(", ")}.`,
    );
  }
  const parsed = GenrePlaybookSchema.safeParse(raw);
  if (!parsed.success)
    throw new GenreError(
      `genres/${id}/playbook.json is not valid:\n${parsed.error.issues.map((i) => `  ${i.path.join(".") || "playbook"}: ${i.message}`).join("\n")}`,
    );
  if (parsed.data.id !== (id as GenreId)) {
    throw new GenreError(`genres/${id}/playbook.json says its id is "${parsed.data.id}".`);
  }
  return parsed.data;
}

/**
 * Cross checks a playbook against the rest of the repository: every template it names exists
 * and belongs to this genre or is a shared one, every style pack exists, and its transitions
 * are real. A playbook that names things that do not exist would send an agent into a wall.
 */
export function validateGenre(id: string): string[] {
  const problems: string[] = [];
  const playbook = loadGenre(id);
  const packs = new Set(listStylePacks());
  const names = (list: string[], where: string, check: (n: string) => boolean, kind: string) => {
    for (const n of list) if (!check(n)) problems.push(`${where}: "${n}" is not ${kind}.`);
  };
  const isTemplate = (n: string) => getTemplate(n) !== undefined;
  for (const beat of playbook.beats)
    names(beat.templates, `beat ${beat.id}`, isTemplate, "a template");
  for (const shot of playbook.shotTypes)
    names(shot.templates, `shot ${shot.id}`, isTemplate, "a template");
  names(playbook.styles.recommended, "styles.recommended", (n) => packs.has(n), "a style pack");
  names(playbook.styles.avoid ?? [], "styles.avoid", (n) => packs.has(n), "a style pack");
  names(
    playbook.pacing.transitions,
    "pacing.transitions",
    (n) => (PACK_TRANSITIONS as readonly string[]).includes(n),
    "a transition",
  );
  const low = playbook.beats.filter((b) => !b.optional).reduce((n, b) => n + b.share[0], 0);
  const high = playbook.beats.reduce((n, b) => n + b.share[1], 0);
  if (low > 1.001)
    problems.push(`The required beats need at least ${Math.round(low * 100)} percent of the film.`);
  if (high < 0.999)
    problems.push(`The beats can only fill ${Math.round(high * 100)} percent of the film.`);
  const [lo, hi] = playbook.pacing.averageShotSeconds;
  for (const beat of playbook.beats) {
    if (beat.seconds[1] > playbook.pacing.maxSceneSeconds) {
      problems.push(
        `beat ${beat.id}: runs up to ${beat.seconds[1]} s but maxSceneSeconds is ${playbook.pacing.maxSceneSeconds}.`,
      );
    }
  }
  if (lo > hi) problems.push("pacing.averageShotSeconds is reversed.");
  return problems;
}

export interface PlannedScene {
  beat: string;
  name: string;
  templates: string[];
  seconds: number;
  purpose: string;
  copy?: string | undefined;
}

/**
 * Turns a playbook and a length into a scene list: which beats to include, how many scenes each
 * gets, and how long each runs. The sum is the length asked for; every scene stays inside its
 * beat's range. It is a starting point for an agent, not a rule.
 */
export interface PlanOptions {
  /**
   * How many distinct items (points, steps, features) the content has for a beat. A beat never
   * gets more scenes than it has items: a film that runs out of things to say is shorter, it does
   * not repeat itself.
   */
  items?: Record<string, number>;
}

export function planGenre(
  id: string,
  totalSeconds?: number,
  options: PlanOptions = {},
): { total: number; scenes: PlannedScene[]; notes: string[] } {
  const playbook = loadGenre(id);
  const total = totalSeconds ?? playbook.durations.default;
  const beats = playbook.beats.filter((b) => !b.optional || total >= playbook.durations.default);
  const items = options.items ?? {};
  const notes: string[] = [];
  for (const key of Object.keys(items)) {
    if (!beats.some((b) => b.id === key))
      notes.push(`"${key}" is not a beat of ${id} at this length; its item count was ignored.`);
  }
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  // A beat takes no more scenes than it may (maxScenes) and than it has things to say (items).
  const cap = (b: (typeof beats)[number]) => {
    const have = items[b.id];
    const fromItems =
      have !== undefined && Number.isFinite(have) ? Math.max(1, Math.floor(have)) : Infinity;
    return Math.min(b.maxScenes ?? Infinity, fromItems);
  };
  // A scene that has nothing more to say should not be stretched past what its content can fill:
  // the dead air allowance plus the time a build and a read take. A capped beat is held to it.
  const stretch = playbook.pacing.deadAirSeconds + 3.5;
  const longest = (b: (typeof beats)[number]) =>
    Number.isFinite(cap(b)) && !b.hold
      ? Math.max(b.seconds[0], Math.min(b.seconds[1], stretch))
      : b.seconds[1];
  // Share the length by weight, then give what a capped beat cannot hold to the beats that can.
  const alloc = new Map<string, number>();
  const weight = beats.reduce((n, b) => n + mid(b.share), 0);
  for (const b of beats) alloc.set(b.id, (mid(b.share) / weight) * total);
  for (let pass = 0; pass < beats.length; pass += 1) {
    let spare = 0;
    const open: typeof beats = [];
    for (const b of beats) {
      const most = cap(b) * longest(b);
      const has = alloc.get(b.id) as number;
      if (has > most + 1e-6) {
        spare += has - most;
        alloc.set(b.id, most);
      } else if (has < most - 1e-6) open.push(b);
    }
    if (spare < 1e-6 || open.length === 0) break;
    const w = open.reduce((n, b) => n + mid(b.share), 0);
    for (const b of open) alloc.set(b.id, (alloc.get(b.id) as number) + (spare * mid(b.share)) / w);
  }
  const scenes: PlannedScene[] = [];
  for (const beat of beats) {
    const allocated = alloc.get(beat.id) as number;
    const wanted = Math.max(1, Math.round(allocated / mid(beat.seconds)));
    const fitted = Math.max(wanted, Math.ceil(allocated / beat.seconds[1] - 1e-6));
    const count = Math.max(1, Math.min(fitted, cap(beat)));
    const have = items[beat.id];
    if (have !== undefined && count >= Math.floor(have) && fitted > count)
      notes.push(
        `${beat.id}: ${count} scene${count === 1 ? "" : "s"} for ${count} item${count === 1 ? "" : "s"} (the length asked for ${fitted}).`,
      );
    const each = allocated / count;
    for (let i = 0; i < count; i += 1) {
      scenes.push({
        beat: beat.id,
        name: count > 1 ? `${beat.name} ${i + 1}` : beat.name,
        templates: beat.templates,
        seconds: Math.round(Math.min(longest(beat), Math.max(beat.seconds[0], each)) * 10) / 10,
        purpose: beat.purpose,
        copy: beat.copy,
      });
    }
  }
  // Spread what clamping removed or added over the scenes that have room, so the total is exact.
  for (let pass = 0; pass < 6; pass += 1) {
    const sum = scenes.reduce((n, s) => n + s.seconds, 0);
    const gap = total - sum;
    if (Math.abs(gap) < 0.05) break;
    const room = scenes.filter((s) => {
      const beat = beats.find((b) => b.id === s.beat) as (typeof beats)[number];
      return gap > 0 ? s.seconds < longest(beat) - 0.05 : s.seconds > beat.seconds[0] + 0.05;
    });
    if (room.length === 0) break;
    for (const s of room) {
      const beat = beats.find((b) => b.id === s.beat) as (typeof beats)[number];
      s.seconds =
        Math.round(
          Math.min(longest(beat), Math.max(beat.seconds[0], s.seconds + gap / room.length)) * 10,
        ) / 10;
    }
  }
  const planned = Math.round(scenes.reduce((n, s) => n + s.seconds, 0) * 10) / 10;
  if (planned < total - 0.05)
    notes.push(
      `The content fills ${planned} s of the ${total} s asked for. Ship the shorter film, or add real items.`,
    );
  return { total: planned, scenes, notes };
}

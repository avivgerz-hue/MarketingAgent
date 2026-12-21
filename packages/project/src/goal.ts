/**
 * The goal: one number the business wants, a date, and the bets made to get there. A goal is a file
 * (`goal.json`) next to `marketing-context.json`. The pure functions here say how far along it is, whether
 * the pace reaches it, and what to do next; the agent decides and writes, the owner posts. Dates are passed
 * in as `YYYY-MM-DD` so every function stays deterministic.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { MarketingContext } from "./marketing-context.js";
import { ProjectError } from "./project.js";

export const GOAL_FILE = "goal.json";
export const BET_STATUSES = ["planned", "running", "done", "dropped"] as const;
export type BetStatus = (typeof BET_STATUSES)[number];
export const BET_RESULTS = ["worked", "partly", "failed"] as const;
export type BetResult = (typeof BET_RESULTS)[number];

export interface Bet {
  id: string;
  /** What will be done, in one sentence: "A 15 s film with the 40,000 users hook, posted on X and LinkedIn". */
  title: string;
  /** Why this should work, from research or from a past learning. */
  why: string;
  /** What will be watched to know: "link clicks", "signups from X". */
  metric: string;
  status: BetStatus;
  startedOn?: string;
  endedOn?: string;
  result?: BetResult;
  /** What actually happened, with the numbers. */
  note?: string;
  /** Where it is posted and what kind of film it is, so the week plan can learn which pairs work. */
  channel?: string;
  format?: string;
  /** The numbers the owner read off the platform. */
  results?: BetNumbers;
}

export interface BetNumbers {
  views?: number;
  clicks?: number;
  signups?: number;
}

export interface Goal {
  schema: 1;
  /** What is counted: "customers", "GitHub stars", "weekly users". */
  metric: string;
  start: { value: number; date: string };
  target: { value: number; date: string };
  /** Every recorded count, oldest first. The last one is now. */
  history: { date: string; value: number }[];
  bets: Bet[];
}

export interface GoalProblem {
  field: string;
  message: string;
  fix: string;
}

const DAY = 86_400_000;
const isDate = (s: unknown): s is string =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

export function newGoal(metric: string, target: number, by: string, today: string, now = 0): Goal {
  if (metric.trim().length === 0)
    throw new ProjectError("usage", "A goal needs to say what it counts.");
  if (!Number.isFinite(target) || target <= now)
    throw new ProjectError(
      "usage",
      `The target (${target}) must be above where you are now (${now}).`,
    );
  if (!isDate(by) || !isDate(today)) throw new ProjectError("usage", "Dates look like 2026-12-31.");
  if (days(today, by) < 1) throw new ProjectError("usage", "The deadline must be after today.");
  return {
    schema: 1,
    metric: metric.trim(),
    start: { value: now, date: today },
    target: { value: target, date: by },
    history: [{ date: today, value: now }],
    bets: [],
  };
}

export function checkGoal(g: Goal): GoalProblem[] {
  const out: GoalProblem[] = [];
  const add = (field: string, message: string, fix: string) => out.push({ field, message, fix });
  if (!g.metric.trim())
    add("metric", "Nothing is being counted.", "Say what: customers, stars, users.");
  if (g.target.value <= g.start.value)
    add("target", "The target is not above the start.", "Set a target above where you began.");
  if (days(g.start.date, g.target.date) < 1)
    add("target.date", "The deadline is not after the start.", "Pick a later date.");
  for (let i = 1; i < g.history.length; i += 1)
    if ((g.history[i]?.date ?? "") < (g.history[i - 1]?.date ?? ""))
      add("history", "The counts are not in date order.", "Sort them oldest first.");
  const ids = new Set<string>();
  for (const b of g.bets) {
    if (ids.has(b.id)) add(`bets.${b.id}`, "Two bets share an id.", "Give each bet its own id.");
    ids.add(b.id);
    if (b.title.trim().length < 8)
      add(
        `bets.${b.id}.title`,
        "The bet is not described.",
        "One sentence: what will be done, where.",
      );
    if (b.why.trim().length < 8)
      add(
        `bets.${b.id}.why`,
        "No reason given.",
        "Say why it should work: research or a past result.",
      );
    if (b.metric.trim().length < 3)
      add(
        `bets.${b.id}.metric`,
        "Nothing says how it will be judged.",
        "Name the number you will look at.",
      );
    if ((b.status === "done" || b.status === "dropped") && !b.note)
      add(
        `bets.${b.id}.note`,
        "A finished bet has no note.",
        "Write what happened, with the numbers.",
      );
  }
  return out;
}

export interface Progress {
  now: number;
  percent: number;
  daysLeft: number;
  daysElapsed: number;
  /** What the straight line from start to target says it should be today. */
  expectedNow: number;
  /** Per day, over the last 14 days (or since the start if shorter). */
  pace: number;
  neededPace: number;
  /** Where the current pace lands on the deadline. */
  projected: number;
  state: "reached" | "ahead" | "on-track" | "behind" | "overdue";
}

export function progress(g: Goal, today: string): Progress {
  const last = g.history[g.history.length - 1] ?? { date: g.start.date, value: g.start.value };
  const now = last.value;
  const span = Math.max(1, days(g.start.date, g.target.date));
  const elapsed = Math.max(0, days(g.start.date, today));
  const daysLeft = days(today, g.target.date);
  const expectedNow =
    g.start.value + ((g.target.value - g.start.value) * Math.min(elapsed, span)) / span;
  const windowStart = g.history.find((h) => days(h.date, last.date) <= 14) ?? g.history[0] ?? last;
  const windowDays = Math.max(1, days(windowStart.date, last.date));
  const pace = (now - windowStart.value) / windowDays;
  const remaining = g.target.value - now;
  const neededPace = daysLeft > 0 ? Math.max(0, remaining) / daysLeft : Math.max(0, remaining);
  const projected = now + pace * Math.max(0, daysLeft);
  let state: Progress["state"];
  if (now >= g.target.value) state = "reached";
  else if (daysLeft < 0) state = "overdue";
  else if (projected >= g.target.value) state = now >= expectedNow ? "ahead" : "on-track";
  else state = elapsed < 7 ? "on-track" : "behind"; // a week of data before judging the pace
  return {
    now,
    percent: Math.min(
      100,
      Math.round(((now - g.start.value) / (g.target.value - g.start.value)) * 1000) / 10,
    ),
    daysLeft,
    daysElapsed: elapsed,
    expectedNow: Math.round(expectedNow * 10) / 10,
    pace: Math.round(pace * 100) / 100,
    neededPace: Math.round(neededPace * 100) / 100,
    projected: Math.round(projected),
    state,
  };
}

export interface NextAction {
  id: string;
  /** Why this, now. */
  because: string;
  /** What to do, as an instruction to the agent. */
  do: string;
  command?: string;
}

/** The week's work, from the goal alone: it never invents research, it says when research is due. */
export function nextActions(
  g: Goal,
  today: string,
  ctx?: Pick<MarketingContext, "promise" | "cta" | "learnings"> | undefined,
): NextAction[] {
  const p = progress(g, today);
  const out: NextAction[] = [];
  if (p.state === "reached")
    return [
      {
        id: "set-next-goal",
        because: `${g.metric} reached ${p.now} (target ${g.target.value}).`,
        do: "Tell the owner, make a thank you film, then set the next goal with a higher target.",
        command: 'marketingagent goal init "<metric>" --target <number> --by <date> --force',
      },
    ];
  const running = g.bets.filter((b) => b.status === "running");
  const planned = g.bets.filter((b) => b.status === "planned");
  const stale = running.filter((b) => b.startedOn && days(b.startedOn, today) >= 7);
  const lastCount = g.history[g.history.length - 1];
  if (!lastCount || days(lastCount.date, today) >= 3)
    out.push({
      id: "update-count",
      because: `The last count (${lastCount?.value ?? "none"}) is ${lastCount ? days(lastCount.date, today) : "?"} days old.`,
      do: `Ask the owner for today's ${g.metric}, or read it, and record it.`,
      command: "marketingagent goal set <number>",
    });
  for (const b of stale)
    out.push({
      id: `close-${b.id}`,
      because: `Bet "${b.title}" has run ${days(b.startedOn ?? today, today)} days with no result.`,
      do: "Look at its metric, write what happened with the numbers, and mark it worked, partly or failed. Add the lesson to the context learnings.",
      command: `marketingagent goal bet end ${b.id} --result worked|partly|failed --note "<numbers>"`,
    });
  if (
    planned.length + running.length === 0 ||
    (p.state === "behind" && running.length < 2 && planned.length === 0)
  )
    out.push({
      id: "plan-bets",
      because:
        p.state === "behind"
          ? `At ${p.pace} per day the goal lands at ${p.projected}; it needs ${p.neededPace} per day.`
          : "No bets are planned.",
      do: `Research what works for this audience now (the three best things competitors or the niche are doing, and what people complain about). Then add up to three bets, each with a reason from that research${ctx?.learnings.length ? " and from the context learnings" : ""}, and one metric each.`,
      command: 'marketingagent goal bet add "<what>" --why "<reason>" --metric "<number to watch>"',
    });
  if (planned.length > 0 && running.length < 2)
    out.push({
      id: "start-bet",
      because: `${planned.length} planned, ${running.length} running; two at once is the most you can read cleanly.`,
      do: `Take the bet with the clearest reason ("${planned[0]?.title}"), make its film and launch kit, hand the drafts to the owner, then mark it started.`,
      command: `marketingagent goal bet start ${planned[0]?.id}`,
    });
  if (out.length === 0)
    out.push({
      id: "wait",
      because: `${running.length} bets are running and none is old enough to judge.`,
      do: "Do nothing new. Check again in a few days, and record the count.",
    });
  return out;
}

export function addBet(
  g: Goal,
  input: { title: string; why: string; metric: string; channel?: string; format?: string },
): { goal: Goal; bet: Bet } {
  const n = g.bets.reduce((m, b) => Math.max(m, Number(b.id.replace(/^b/, "")) || 0), 0) + 1;
  const bet: Bet = { id: `b${n}`, status: "planned", ...input };
  return { goal: { ...g, bets: [...g.bets, bet] }, bet };
}

function findBet(g: Goal, id: string): Bet {
  const b = g.bets.find((x) => x.id === id);
  if (!b)
    throw new ProjectError(
      "usage",
      `There is no bet "${id}". Bets: ${g.bets.map((x) => x.id).join(", ") || "none"}.`,
    );
  return b;
}

export function startBet(g: Goal, id: string, today: string): Goal {
  const b = findBet(g, id);
  if (b.status !== "planned")
    throw new ProjectError("usage", `Bet ${id} is ${b.status}, not planned.`);
  return {
    ...g,
    bets: g.bets.map((x) => (x.id === id ? { ...x, status: "running", startedOn: today } : x)),
  };
}

export function endBet(
  g: Goal,
  id: string,
  today: string,
  result: BetResult | "dropped",
  note: string,
): Goal {
  const b = findBet(g, id);
  if (b.status === "done" || b.status === "dropped")
    throw new ProjectError("usage", `Bet ${id} is already ${b.status}.`);
  if (note.trim().length < 5)
    throw new ProjectError("usage", "Write what happened, with the numbers.");
  const next: Bet =
    result === "dropped"
      ? { ...b, status: "dropped", endedOn: today, note: note.trim() }
      : { ...b, status: "done", endedOn: today, result, note: note.trim() };
  return { ...g, bets: g.bets.map((x) => (x.id === id ? next : x)) };
}

/** Records what a bet's post got. Later numbers replace earlier ones. */
export function recordResults(g: Goal, id: string, numbers: BetNumbers): Goal {
  const b = findBet(g, id);
  const entries = Object.entries(numbers).filter(([, v]) => v !== undefined);
  if (entries.length === 0)
    throw new ProjectError("usage", "Give at least one of views, clicks or signups.");
  if (entries.some(([, v]) => !Number.isFinite(v) || (v as number) < 0))
    throw new ProjectError("usage", "Views, clicks and signups must be numbers, zero or more.");
  const results = { ...b.results, ...Object.fromEntries(entries) };
  return { ...g, bets: g.bets.map((x) => (x.id === id ? { ...x, results } : x)) };
}

/** Records a count. One per date: a second one on the same day replaces the first. */
export function recordCount(g: Goal, value: number, today: string): Goal {
  if (!Number.isFinite(value) || value < 0)
    throw new ProjectError("usage", "The count must be a number, zero or more.");
  const history = g.history.filter((h) => h.date !== today).concat({ date: today, value });
  history.sort((a, b) => a.date.localeCompare(b.date));
  return { ...g, history };
}

export function findGoalFile(from: string): string | null {
  let dir = resolve(from);
  for (;;) {
    const file = join(dir, GOAL_FILE);
    if (existsSync(file)) return file;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export async function readGoal(file: string): Promise<Goal> {
  if (!existsSync(file))
    throw new ProjectError("no-goal", `There is no ${file}. Run \`goal init\` first.`);
  let raw: Goal;
  try {
    raw = JSON.parse(await readFile(file, "utf8")) as Goal;
  } catch {
    throw new ProjectError("invalid-goal", `${file} is not valid JSON.`);
  }
  if (
    raw.schema !== 1 ||
    !Array.isArray(raw.history) ||
    !Array.isArray(raw.bets) ||
    !raw.target ||
    !raw.start
  )
    throw new ProjectError("invalid-goal", `${file} is not a goal file.`);
  return raw;
}

export async function writeGoal(file: string, g: Goal): Promise<void> {
  await writeFile(file, `${JSON.stringify(g, null, 2)}\n`);
}

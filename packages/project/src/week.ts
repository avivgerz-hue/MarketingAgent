/**
 * The week, worked out from the goal and what has happened: which format on which channel did best,
 * what has never been tried, and a day by day plan that does one of each. Pure: the date comes in,
 * so the same goal gives the same plan. It plans and writes drafts; the owner posts.
 */

import type { Bet, Goal } from "./goal.js";
import { progress } from "./goal.js";

/** Film formats a bet can use, and how each one is made. */
export const WEEK_FORMATS = {
  "chat-story": "a short that opens on a chat (template chat-story)",
  "search-hook": "a short that opens on a search being typed (template search-hook)",
  "comment-reply": "a short that answers a doubt from a comment (template comment-reply)",
  "screen-demo": "the real product on screen, zooming to the action (clip --auto-zoom, or demo)",
  "launch-film": "a full launch film (concepts, storyboard, render)",
  "kinetic-type": "a few big lines set to the beat",
} as const;
export type WeekFormat = keyof typeof WEEK_FORMATS;

/** Formats that are one template at the front of a short: the plan names it. */
const OPENING_TEMPLATES = new Set<WeekFormat>(["chat-story", "search-hook", "comment-reply"]);

export const WEEK_CHANNELS = [
  "x",
  "linkedin",
  "reddit",
  "hackernews",
  "youtube",
  "instagram",
  "producthunt",
] as const;

export interface Score {
  name: string;
  bets: number;
  /** The measure the row is ranked by, per 1000 views, or the share of bets that worked. */
  rate: number;
  measure: "signups per 1000 views" | "clicks per 1000 views" | "share that worked";
}

export interface PlannedBet {
  format: WeekFormat;
  channel: string;
  role: "repeat" | "explore";
  title: string;
  why: string;
  metric: string;
  command: string;
}

export interface WeekDay {
  day: number;
  date: string;
  task: string;
  command?: string;
}

export interface WeekPlan {
  from: string;
  state: ReturnType<typeof progress>["state"];
  learned: { formats: Score[]; channels: Score[] };
  bets: PlannedBet[];
  days: WeekDay[];
}

const resultValue = { worked: 1, partly: 0.5, failed: 0 } as const;

/** Ranks formats or channels by the best measure every finished bet of each has. */
export function scores(bets: readonly Bet[], key: "format" | "channel"): Score[] {
  const done = bets.filter((b) => b.status === "done" && b[key]);
  if (done.length === 0) return [];
  const has = (field: "signups" | "clicks") =>
    done.every((b) => (b.results?.views ?? 0) > 0 && b.results?.[field] !== undefined);
  const field = has("signups") ? "signups" : has("clicks") ? "clicks" : undefined;
  const groups = new Map<string, Bet[]>();
  for (const b of done) groups.set(b[key] as string, [...(groups.get(b[key] as string) ?? []), b]);
  return [...groups]
    .map(([name, list]) => {
      let rate: number;
      if (field) {
        const views = list.reduce((n, b) => n + (b.results?.views ?? 0), 0);
        rate = (list.reduce((n, b) => n + (b.results?.[field] ?? 0), 0) / views) * 1000;
      } else {
        rate = list.reduce((n, b) => n + resultValue[b.result ?? "failed"], 0) / list.length;
      }
      return {
        name,
        bets: list.length,
        rate: Math.round(rate * 100) / 100,
        measure: field ? (`${field} per 1000 views` as const) : ("share that worked" as const),
      };
    })
    .sort((a, b) => b.rate - a.rate || b.bets - a.bets || a.name.localeCompare(b.name));
}

const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The one tried least, in the order given. */
function leastTried<T extends string>(
  all: readonly T[],
  bets: readonly Bet[],
  key: "format" | "channel",
  not?: string,
): T {
  const count = (name: string) =>
    bets.filter((b) => b[key] === name && b.status !== "dropped").length;
  return [...all]
    .filter((n) => n !== not)
    .sort((a, b) => count(a) - count(b) || all.indexOf(a) - all.indexOf(b))[0] as T;
}

const describe = (s: Score) =>
  s.measure === "share that worked"
    ? `${Math.round(s.rate * 100)} percent of its ${s.bets} finished bets worked`
    : `${s.rate} ${s.measure} over ${s.bets} finished bet${s.bets === 1 ? "" : "s"}`;

export function planWeek(
  goal: Goal,
  today: string,
  options: { channels?: readonly string[]; product?: string } = {},
): WeekPlan {
  const channels = options.channels?.length ? options.channels : WEEK_CHANNELS.slice(0, 4);
  const product = options.product ?? "the product";
  const formats = Object.keys(WEEK_FORMATS) as WeekFormat[];
  const learned = {
    formats: scores(goal.bets, "format"),
    channels: scores(goal.bets, "channel"),
  };
  const open = goal.bets.filter((b) => b.status === "planned" || b.status === "running");
  const metric =
    learned.formats[0]?.measure === "signups per 1000 views" ? "signups" : "link clicks";
  const command = (format: WeekFormat) =>
    format === "screen-demo"
      ? "marketingagent clip <recording.mp4> --out assets/clips/demo --auto-zoom --trim-idle"
      : format === "launch-film"
        ? `marketingagent concepts "<a launch film about ${product}>"`
        : `marketingagent concepts "<a vertical short about ${product}>"`;
  const bet = (
    format: WeekFormat,
    channel: string,
    role: PlannedBet["role"],
    why: string,
  ): PlannedBet => ({
    format,
    channel,
    role,
    title: `${WEEK_FORMATS[format].replace(/ \(.*\)$/, "")} about ${product}, on ${channel}`,
    why,
    metric: `${metric} and views on ${channel}`,
    command: command(format),
  });

  const bets: PlannedBet[] = [];
  const room = Math.max(0, 2 - open.length);
  const bestFormat = learned.formats.find((s) => s.rate > 0 && s.name in WEEK_FORMATS);
  const bestChannel = learned.channels.find((s) => s.rate > 0 && channels.includes(s.name));
  if (room > 0 && (bestFormat || bestChannel)) {
    const format = (bestFormat?.name as WeekFormat) ?? leastTried(formats, goal.bets, "format");
    const channel = bestChannel?.name ?? leastTried(channels, goal.bets, "channel");
    const reasons = [
      bestFormat ? `${bestFormat.name}: ${describe(bestFormat)}` : "",
      bestChannel ? `${bestChannel.name}: ${describe(bestChannel)}` : "",
    ].filter(Boolean);
    bets.push(bet(format, channel, "repeat", `Best so far. ${reasons.join("; ")}.`));
  }
  while (bets.length < room) {
    const format = leastTried(formats, goal.bets, "format", bets[0]?.format);
    const channel = leastTried(channels, goal.bets, "channel", bets[0]?.channel);
    bets.push(
      bet(
        format,
        channel,
        "explore",
        `${format} on ${channel} is the least tried pairing: one new thing shows what else works. Check research.json for how people there talk before writing the hook.`,
      ),
    );
  }

  const days: WeekDay[] = [];
  const add = (day: number, task: string, cmd?: string) =>
    days.push({ day, date: addDays(today, day - 1), task, ...(cmd ? { command: cmd } : {}) });
  add(1, `Record today's ${goal.metric}.`, "marketingagent goal set <number>");
  // Bets already planned and not yet made come first: they are work that is owed.
  const todo = [
    ...open
      .filter((b) => b.status === "planned")
      .map((b) => ({
        title: b.title,
        channel: b.channel ?? "<channel>",
        format: (b.format && b.format in WEEK_FORMATS ? b.format : "launch-film") as WeekFormat,
        command: command(
          b.format && b.format in WEEK_FORMATS ? (b.format as WeekFormat) : "launch-film",
        ),
      })),
    ...bets,
  ];
  if (todo.length > 0) {
    add(
      1,
      "Read what people say now about the problem, so the hooks use their words.",
      `marketingagent research "<the problem ${product} solves>"`,
    );
  }
  todo.forEach((b, i) => {
    const start = 2 + i * 2;
    const opening = OPENING_TEMPLATES.has(b.format)
      ? ` Open it with the ${b.format} template.`
      : "";
    add(
      start,
      `Make the film: ${b.title}.${opening} Look at its frames before anything else.`,
      b.command,
    );
    add(
      start + 1,
      `Write the ${b.channel} post, check it, and hand film and text to the owner to post.`,
      `marketingagent launch "${product}" --for ${b.channel}`,
    );
  });
  for (const b of open.filter((x) => x.status === "running")) {
    add(
      1,
      `Ask the owner for the numbers of "${b.title}" (views, clicks, signups).`,
      `marketingagent goal bet results ${b.id} --views <n> --clicks <n> --signups <n>`,
    );
  }
  add(
    7,
    "Judge every bet that has run a week, note the lesson, then plan the next week.",
    "marketingagent goal week",
  );
  days.sort((a, b) => a.day - b.day);
  return { from: today, state: progress(goal, today).state, learned, bets, days };
}

/** The plan as a page the owner can read. */
export function weekMarkdown(goal: Goal, plan: WeekPlan): string {
  const rows = (list: Score[]) =>
    list.map((s) => `| ${s.name} | ${s.bets} | ${s.rate} ${s.measure} |`).join("\n");
  const learned = [
    ["Format", plan.learned.formats] as const,
    ["Channel", plan.learned.channels] as const,
  ]
    .filter(([, list]) => list.length > 0)
    .map(([name, list]) => `| ${name} | Bets | Result |\n| --- | --- | --- |\n${rows([...list])}`)
    .join("\n\n");
  const bets = plan.bets
    .map((b) => `- **${b.role === "repeat" ? "Repeat" : "Try"}**: ${b.title}. ${b.why}`)
    .join("\n");
  const days = plan.days
    .map((d) => `- Day ${d.day} (${d.date}): ${d.task}${d.command ? `\n  \`${d.command}\`` : ""}`)
    .join("\n");
  return `# Week of ${plan.from}\n\nGoal: ${goal.target.value} ${goal.metric} by ${goal.target.date}. State: ${plan.state}.\n\n${
    learned
      ? `## What has worked\n\n${learned}\n\n`
      : "## What has worked\n\nNothing finished yet.\n\n"
  }## This week's bets\n\n${bets || "Two bets are already open. Finish them before adding more."}\n\n## Day by day\n\n${days}\n\nThe owner posts. Nothing here logs in or publishes.\n`;
}

/**
 * The launch kit: the words around a film, for any place it will be posted. The tool knows the
 * shape of the common places (limits, link rules, tone) and treats any other place as a generic
 * one, so "my newsletter" or "the founders slack" works the same way. As with concepts, the tool
 * scaffolds and checks and the agent writes the words. Nothing here touches the network.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { wordCount } from "@marketingagent/critique";
import { avoidedWords, type MarketingContext } from "./marketing-context.js";
import { ProjectError } from "./project.js";

export type LinkRule = "required" | "none" | "optional";

export interface SlotSpec {
  id: string;
  label: string;
  /** Characters allowed. Platforms change these; the check says so when it fails. */
  max: number;
  link: LinkRule;
  hint: string;
}

export interface ChannelSpec {
  id: string;
  name: string;
  aliases: string[];
  aspects: string[];
  /** Seconds the film should run there. */
  seconds: [number, number];
  hashtags: [number, number];
  /** True when hype words are punished by the audience, so the check refuses them. */
  plain: boolean;
  slots: SlotSpec[];
  rules: string[];
}

const slot = (id: string, label: string, max: number, link: LinkRule, hint: string): SlotSpec => ({
  id,
  label,
  max,
  link,
  hint,
});

export const CHANNELS: readonly ChannelSpec[] = [
  {
    id: "x",
    name: "X",
    aliases: ["twitter", "tweet", "x.com"],
    aspects: ["16:9", "1:1"],
    seconds: [10, 45],
    hashtags: [0, 2],
    plain: false,
    slots: [
      slot(
        "post",
        "Post",
        280,
        "required",
        "First line is the hook. One idea. The film is attached.",
      ),
      slot("reply", "Reply under it", 280, "none", "The how or the why, for people who want more."),
    ],
    rules: ["muted autoplay: the film must read without sound", "no wall of hashtags"],
  },
  {
    id: "threads",
    name: "Threads",
    aliases: ["meta threads"],
    aspects: ["9:16", "1:1"],
    seconds: [10, 45],
    hashtags: [0, 1],
    plain: false,
    slots: [
      slot("post", "Post", 500, "optional", "Conversational. End on a question people can answer."),
    ],
    rules: ["ask something the viewer can answer in one line"],
  },
  {
    id: "hackernews",
    name: "Hacker News",
    aliases: ["hn", "hacker news", "ycombinator", "show hn"],
    aspects: ["16:9"],
    seconds: [15, 60],
    hashtags: [0, 0],
    plain: true,
    slots: [
      slot(
        "title",
        "Title",
        80,
        "none",
        "Plain. 'Show HN: <what it is>'. No hype, no emoji, no all caps.",
      ),
      slot(
        "comment",
        "First comment",
        2000,
        "optional",
        "Say what it does, what is new, how it works, what is missing. Answer every reply.",
      ),
    ],
    rules: ["no hype words, no emoji", "say what is not built yet", "never ask for upvotes"],
  },
  {
    id: "reddit",
    name: "Reddit",
    aliases: ["r/", "subreddit"],
    aspects: ["16:9", "1:1"],
    seconds: [10, 60],
    hashtags: [0, 0],
    plain: true,
    slots: [
      slot("title", "Title", 300, "none", "What the community gets, not what you made."),
      slot(
        "body",
        "Body",
        3000,
        "optional",
        "Share the how, not the pitch. Read the community's rules first.",
      ),
    ],
    rules: [
      "read the community rules and the self promotion limits",
      "no hashtags",
      "never ask for upvotes",
    ],
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    aliases: ["li"],
    aspects: ["1:1", "16:9"],
    seconds: [20, 60],
    hashtags: [0, 3],
    plain: false,
    slots: [
      slot(
        "post",
        "Post",
        3000,
        "optional",
        "Result or lesson first line, 3 to 5 short lines, one action.",
      ),
    ],
    rules: ["captions on", "the first line shows before 'see more': make it the result"],
  },
  {
    id: "producthunt",
    name: "Product Hunt",
    aliases: ["ph", "product hunt"],
    aspects: ["16:9"],
    seconds: [30, 90],
    hashtags: [0, 0],
    plain: true,
    slots: [
      slot("tagline", "Tagline", 60, "none", "What it does for whom, in plain words."),
      slot(
        "description",
        "Description",
        260,
        "optional",
        "Two sentences: the problem, the answer.",
      ),
      slot(
        "comment",
        "Maker's first comment",
        1500,
        "optional",
        "Why you built it, what is new, one question for the community.",
      ),
    ],
    rules: ["no hype words", "answer every comment on launch day"],
  },
  {
    id: "tiktok",
    name: "TikTok",
    aliases: ["tik tok"],
    aspects: ["9:16"],
    seconds: [10, 30],
    hashtags: [1, 4],
    plain: false,
    slots: [
      slot(
        "caption",
        "Caption",
        2200,
        "none",
        "Hook line, one sentence, 1 to 4 tags. The link goes in the bio.",
      ),
    ],
    rules: ["captions on, keep the bottom band clear", "hook in the first 1.5 seconds"],
  },
  {
    id: "instagram",
    name: "Instagram",
    aliases: ["ig", "reels", "instagram reels"],
    aspects: ["9:16", "1:1"],
    seconds: [10, 30],
    hashtags: [1, 5],
    plain: false,
    slots: [
      slot(
        "caption",
        "Caption",
        2200,
        "none",
        "Hook line, one sentence, a few tags. The link goes in the bio.",
      ),
    ],
    rules: ["captions on", "links in captions are not clickable"],
  },
  {
    id: "youtube",
    name: "YouTube",
    aliases: ["yt", "shorts", "youtube shorts"],
    aspects: ["16:9", "9:16"],
    seconds: [15, 120],
    hashtags: [0, 3],
    plain: false,
    slots: [
      slot(
        "title",
        "Title",
        100,
        "none",
        "The result or the question, under about 60 characters shows fully.",
      ),
      slot(
        "description",
        "Description",
        5000,
        "required",
        "The first two lines show: the promise, then the link.",
      ),
    ],
    rules: ["a thumbnail with 3 words or fewer"],
  },
  {
    id: "bluesky",
    name: "Bluesky",
    aliases: ["bsky"],
    aspects: ["16:9", "1:1"],
    seconds: [10, 45],
    hashtags: [0, 1],
    plain: false,
    slots: [slot("post", "Post", 300, "optional", "Hook first, one idea.")],
    rules: ["muted autoplay: read without sound"],
  },
  {
    id: "mastodon",
    name: "Mastodon",
    aliases: ["fediverse"],
    aspects: ["16:9", "1:1"],
    seconds: [10, 45],
    hashtags: [1, 4],
    plain: true,
    slots: [
      slot(
        "post",
        "Post",
        500,
        "optional",
        "Plain, with tags in CamelCase. Describe the film for screen readers.",
      ),
    ],
    rules: ["add alt text for the film", "tags help discovery here"],
  },
  {
    id: "facebook",
    name: "Facebook",
    aliases: ["fb"],
    aspects: ["1:1", "9:16"],
    seconds: [15, 60],
    hashtags: [0, 2],
    plain: false,
    slots: [slot("post", "Post", 2000, "optional", "Short and personal. One question.")],
    rules: ["captions on: most plays are muted"],
  },
  {
    id: "email",
    name: "Email",
    aliases: ["newsletter", "mail", "e-mail"],
    aspects: ["16:9"],
    seconds: [10, 30],
    hashtags: [0, 0],
    plain: true,
    slots: [
      slot("subject", "Subject", 60, "none", "The result or the question. No emoji needed."),
      slot("preview", "Preview text", 110, "none", "Finishes the subject's thought."),
      slot(
        "body",
        "Body",
        1200,
        "required",
        "Three short paragraphs and one button. Link a thumbnail, do not attach video.",
      ),
    ],
    rules: ["email clients do not play video: use a still that links to it"],
  },
  {
    id: "discord",
    name: "Discord or Slack",
    aliases: ["slack", "community", "forum"],
    aspects: ["16:9"],
    seconds: [10, 45],
    hashtags: [0, 0],
    plain: true,
    slots: [
      slot(
        "message",
        "Message",
        600,
        "optional",
        "Say who you are, what you made, ask for feedback. No pitch.",
      ),
    ],
    rules: ["check the server's rules on promotion first"],
  },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "channel";

/** Any place: a known one by name or alias, otherwise a generic one with the same shape. */
export function resolveChannel(name: string): ChannelSpec {
  const key = name.trim().toLowerCase();
  if (key.length === 0) throw new ProjectError("usage", "A place needs a name.");
  const known = CHANNELS.find(
    (c) => c.id === key || c.name.toLowerCase() === key || c.aliases.includes(key),
  );
  if (known) return known;
  return {
    id: slug(name),
    name: name.trim(),
    aliases: [],
    aspects: ["16:9", "1:1"],
    seconds: [10, 45],
    hashtags: [0, 3],
    plain: false,
    slots: [
      slot(
        "post",
        "Post",
        600,
        "optional",
        `Written for ${name.trim()}: how its readers talk, what they care about.`,
      ),
    ],
    rules: ["a place this tool has no shape for: check its length limit and rules yourself"],
  };
}

export interface LaunchSlot extends SlotSpec {
  text: string;
}

export interface LaunchChannel {
  id: string;
  name: string;
  custom: boolean;
  aspects: string[];
  seconds: [number, number];
  hashtags: [number, number];
  plain: boolean;
  rules: string[];
  slots: LaunchSlot[];
  /** The command that makes this place's thumbnail still. */
  thumbnail: string;
}

export interface LaunchKit {
  schema: 1;
  product: string;
  link: string;
  /** What the words must serve and never say, copied from marketing-context.json. */
  context: { promise: string; cta: string; proof: string[]; avoid: string[] };
  /** Extra true facts the posts may state (numbers are checked against proof and facts). */
  facts: string[];
  /** Three first lines to choose from; the winner opens the main post. */
  hooks: string[];
  channels: LaunchChannel[];
}

export const DEFAULT_PLACES = ["x", "threads", "hackernews", "reddit", "linkedin"];

export function scaffoldLaunch(
  product: string,
  places: string[],
  opts: { link?: string; ctx?: MarketingContext; facts?: string[] } = {},
): LaunchKit {
  const name = product.trim() || opts.ctx?.product.name || "";
  if (!name) throw new ProjectError("usage", "launch needs the product name.");
  const specs = (places.length > 0 ? places : DEFAULT_PLACES).map(resolveChannel);
  const seen = new Set<string>();
  const channels: LaunchChannel[] = [];
  for (const s of specs) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    channels.push({
      id: s.id,
      name: s.name,
      custom: !CHANNELS.some((c) => c.id === s.id),
      aspects: s.aspects,
      seconds: s.seconds,
      hashtags: s.hashtags,
      plain: s.plain,
      rules: s.rules,
      slots: s.slots.map((x) => ({ ...x, text: "" })),
      thumbnail: `marketingagent still --at <seconds of the best frame> --aspect ${s.aspects[0]} --out thumb-${s.id}.png`,
    });
  }
  const c = opts.ctx;
  return {
    schema: 1,
    product: name,
    link: opts.link ?? "",
    context: {
      promise: c?.promise ?? "",
      cta: c?.cta ?? "",
      proof: c?.proof ?? [],
      avoid: c?.avoid ?? [],
    },
    facts: opts.facts ?? [],
    hooks: ["", "", ""],
    channels,
  };
}

export interface LaunchProblem {
  channel: string;
  slot: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
  fix: string;
}

const HYPE =
  /\b(revolutionary|game[- ]?changing|cutting[- ]edge|seamless|world[- ]class|best[- ]in[- ]class|groundbreaking|disruptive|next[- ]gen(?:eration)?|supercharge|unlock|leverage|synergy|blazing|mind[- ]blowing|insane|ultimate)\b/i;
const ASK =
  /\b(upvote|up-vote|please (?:like|share|retweet|star)|smash that|like and subscribe)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const NUMBER = /\d[\d,.]*\d|\d/g;

/** Whole numbers a post states: "40,000" and "11" count, a year does not need proof but still must be real. */
function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));
}

export function checkLaunch(kit: LaunchKit): LaunchProblem[] {
  const out: LaunchProblem[] = [];
  const add = (
    ch: string,
    sl: string,
    severity: "error" | "warning",
    rule: string,
    message: string,
    fix: string,
  ) => out.push({ channel: ch, slot: sl, severity, rule, message, fix });
  const known = new Set(
    numbersIn([kit.context.promise, ...kit.context.proof, ...kit.facts, kit.product].join(" ")),
  );
  if (kit.hooks.filter((h) => h.trim()).length < 3)
    add(
      "kit",
      "hooks",
      "error",
      "launch-hooks",
      "Fewer than three hook variants.",
      "Write three different first lines; pick one for the main post.",
    );
  else {
    for (const h of kit.hooks)
      if (wordCount(h) > 12)
        add(
          "kit",
          "hooks",
          "warning",
          "launch-hooks",
          `A hook has ${wordCount(h)} words: "${h.slice(0, 40)}".`,
          "Cut it to the noun and the verb, 12 words or fewer.",
        );
  }
  const texts = new Map<string, string>();
  for (const ch of kit.channels) {
    for (const s of ch.slots) {
      const t = s.text.trim();
      const at = (severity: "error" | "warning", rule: string, message: string, fix: string) =>
        add(ch.id, s.id, severity, rule, message, fix);
      if (t.length === 0) {
        at("error", "launch-empty", `${ch.name} ${s.label} is empty.`, s.hint);
        continue;
      }
      if (t.length > s.max)
        at(
          "error",
          "launch-length",
          `${ch.name} ${s.label} is ${t.length} characters; the limit here is ${s.max} (limits change: check the place).`,
          `Cut ${t.length - s.max} characters.`,
        );
      if (t.includes("\u2014") || t.includes("\u2013"))
        at(
          "error",
          "launch-dash",
          "The text has a long dash.",
          "Use a comma, a colon or a new sentence.",
        );
      for (const w of avoidedWords({ avoid: kit.context.avoid }, t))
        at(
          "error",
          "context-avoid",
          `Says "${w}", which the marketing context says never to say.`,
          "Say it another way.",
        );
      if ((ch.plain || ch.id === "hackernews") && HYPE.test(t))
        at(
          "error",
          "launch-hype",
          `Hype word "${t.match(HYPE)?.[0]}" on a place that punishes it.`,
          "Say what it does in plain words.",
        );
      else if (HYPE.test(t))
        at(
          "warning",
          "launch-hype",
          `Hype word "${t.match(HYPE)?.[0]}".`,
          "Say the result instead.",
        );
      if (ASK.test(t))
        at(
          "error",
          "launch-ask",
          "Asks for votes, likes or stars.",
          "Ask for feedback or an idea, and give a reason.",
        );
      if (ch.plain && EMOJI.test(t))
        at(
          "error",
          "launch-emoji",
          `Emoji on ${ch.name}, where it reads as hype.`,
          "Take the emoji out.",
        );
      const tags = (t.match(/(^|\s)#\p{L}[\p{L}\p{N}_]*/gu) ?? []).length;
      if (tags > ch.hashtags[1])
        at(
          "error",
          "launch-hashtags",
          `${tags} hashtags; ${ch.name} takes at most ${ch.hashtags[1]}.`,
          "Cut the tags to the ones people search.",
        );
      else if (tags < ch.hashtags[0])
        at(
          "warning",
          "launch-hashtags",
          `${tags} hashtags; ${ch.name} works with at least ${ch.hashtags[0]}.`,
          "Add the tag people search.",
        );
      const hasLink = /https?:\/\/\S+/.test(t) || (kit.link !== "" && t.includes(kit.link));
      if (s.link === "required" && !hasLink)
        at(
          "error",
          "launch-link",
          `${ch.name} ${s.label} has no link.`,
          kit.link ? `Add ${kit.link}.` : "Set --link, then add it.",
        );
      if (s.link === "none" && hasLink)
        at(
          "error",
          "launch-link",
          `${ch.name} ${s.label} must not hold a link.`,
          "Put the link in the body or the bio instead.",
        );
      if (kit.link && /https?:\/\/\S+/.test(t) && !t.includes(kit.link))
        at(
          "warning",
          "launch-link",
          "The link in the text is not the kit's link.",
          `Use ${kit.link} or change the kit.`,
        );
      for (const n of numbersIn(t.replace(/https?:\/\/\S+/g, "")))
        if (!known.has(n))
          at(
            "warning",
            "launch-number",
            `The number ${n} is not in the proof or facts.`,
            "Only state numbers you can show: add it to `facts` in the kit or to `proof` in the context, or cut it.",
          );
      const key = t.toLowerCase().replace(/\s+/g, " ");
      const dup = texts.get(key);
      if (dup && key.length > 20)
        at(
          "error",
          "launch-duplicate",
          `Same words as ${dup}.`,
          "Rewrite for this place: each audience reads it differently.",
        );
      else texts.set(key, `${ch.name} ${s.label}`);
    }
  }
  return out;
}

/** The kit as plain text, one block per place, ready to copy. Refuses a kit that still has errors. */
export function exportLaunch(kit: LaunchKit): string {
  const lines = [`# ${kit.product}: launch kit`, ""];
  if (kit.link) lines.push(`Link: ${kit.link}`, "");
  lines.push("## Hooks", "", ...kit.hooks.map((h, i) => `${i + 1}. ${h}`), "");
  for (const ch of kit.channels) {
    lines.push(
      `## ${ch.name}`,
      "",
      `Film: ${ch.aspects.join(" or ")}, ${ch.seconds[0]} to ${ch.seconds[1]} s. Thumbnail: \`${ch.thumbnail}\``,
      "",
    );
    for (const s of ch.slots) lines.push(`### ${s.label}`, "", s.text.trim(), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export async function writeLaunch(file: string, kit: LaunchKit): Promise<void> {
  await writeFile(file, `${JSON.stringify(kit, null, 2)}\n`);
}

export async function readLaunch(file: string): Promise<LaunchKit> {
  if (!existsSync(file))
    throw new ProjectError("no-launch", `There is no ${file}. Run \`launch "<product>"\` first.`);
  const raw = JSON.parse(await readFile(file, "utf8")) as LaunchKit;
  if (raw.schema !== 1 || !Array.isArray(raw.channels))
    throw new ProjectError("invalid-launch", `${file} is not a launch kit.`);
  return raw;
}

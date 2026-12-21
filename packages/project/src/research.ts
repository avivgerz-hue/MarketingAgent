/**
 * The reader: what people are saying and sharing about a topic, from public and documented sources only
 * (the Hacker News search API, the GitHub search API, Reddit's public search), plus anything the owner
 * pastes (the way to bring in X, LinkedIn or Instagram without logging in as anyone). Authoring time and
 * opt in, read only, no keys, no accounts. Every network call goes through an injected `Fetcher`, so the
 * analysis is pure and the tests never touch the network.
 */

import { hookPattern } from "@marketingagent/critique";
import { ProjectError } from "./project.js";

export type Fetcher = (
  url: string,
  headers: Record<string, string>,
) => Promise<{
  status: number;
  json(): Promise<unknown>;
}>;

export interface Item {
  source: string;
  title: string;
  url: string;
  /** What the item says beyond its title, when the source gives it. */
  text: string;
  /** Engagement in the source's own units, folded into one number: points + 2 x comments (or stars). */
  score: number;
  comments: number;
  date: string;
}

export interface SourceSpec {
  id: string;
  name: string;
  host: string;
  note: string;
}

export const SOURCES: readonly SourceSpec[] = [
  {
    id: "hackernews",
    name: "Hacker News",
    host: "hn.algolia.com",
    note: "stories, by relevance, with points and comments",
  },
  {
    id: "github",
    name: "GitHub",
    host: "api.github.com",
    note: "repositories, by stars. Unauthenticated: about 10 searches a minute",
  },
  {
    id: "reddit",
    name: "Reddit",
    host: "www.reddit.com",
    note: "public search. Reddit may refuse anonymous requests; that is reported, not worked around",
  },
];

export const USER_AGENT = "marketingagent-research/1 (open source, read only)";

const iso = (s: unknown) => (typeof s === "string" ? s.slice(0, 10) : "");
const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
const str = (s: unknown) => (typeof s === "string" ? s : "");
const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

export function parseHackerNews(body: unknown): Item[] {
  const hits = rec(body).hits;
  if (!Array.isArray(hits))
    throw new ProjectError(
      "research-failed",
      "Hacker News sent something that is not a result list.",
    );
  return hits
    .map((h) => {
      const x = rec(h);
      const id = str(x.objectID);
      const comments = num(x.num_comments);
      return {
        source: "hackernews",
        title: str(x.title),
        url: str(x.url) || `https://news.ycombinator.com/item?id=${id}`,
        text: str(x.story_text)
          .replace(/<[^>]+>/g, " ")
          .trim()
          .slice(0, 400),
        score: num(x.points) + 2 * comments,
        comments,
        date: iso(x.created_at),
      };
    })
    .filter((i) => i.title);
}

export function parseGitHub(body: unknown): Item[] {
  const items = rec(body).items;
  if (!Array.isArray(items))
    throw new ProjectError("research-failed", "GitHub sent something that is not a result list.");
  return items
    .map((r) => {
      const x = rec(r);
      return {
        source: "github",
        title: str(x.full_name),
        url: str(x.html_url),
        text: str(x.description).slice(0, 400),
        score: num(x.stargazers_count),
        comments: num(x.open_issues_count),
        date: iso(x.pushed_at),
      };
    })
    .filter((i) => i.title);
}

export function parseReddit(body: unknown): Item[] {
  const kids = rec(rec(body).data).children;
  if (!Array.isArray(kids))
    throw new ProjectError("research-failed", "Reddit sent something that is not a result list.");
  return kids
    .map((k) => {
      const x = rec(rec(k).data);
      const comments = num(x.num_comments);
      return {
        source: "reddit",
        title: str(x.title),
        url: `https://www.reddit.com${str(x.permalink)}`,
        text: str(x.selftext).slice(0, 400),
        score: num(x.score) + 2 * comments,
        comments,
        date:
          typeof x.created_utc === "number"
            ? new Date(x.created_utc * 1000).toISOString().slice(0, 10)
            : "",
      };
    })
    .filter((i) => i.title);
}

export function sourceUrl(id: string, topic: string, limit: number): string {
  const q = encodeURIComponent(topic);
  if (id === "hackernews")
    return `https://hn.algolia.com/api/v1/search?query=${q}&tags=story&hitsPerPage=${limit}`;
  if (id === "github")
    return `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${limit}`;
  if (id === "reddit")
    return `https://www.reddit.com/search.json?q=${q}&sort=top&t=year&limit=${limit}`;
  throw new ProjectError(
    "usage",
    `Unknown source "${id}". Sources: ${SOURCES.map((s) => s.id).join(", ")}, or --paste <file>.`,
  );
}

export interface SourceReport {
  source: string;
  ok: boolean;
  count: number;
  /** Why it failed, in words the owner can act on. */
  problem?: string;
}

/** Reads each source in turn. One source failing never stops the others, and never throws. */
export async function readSources(
  topic: string,
  ids: string[],
  limit: number,
  fetcher: Fetcher,
): Promise<{ items: Item[]; reports: SourceReport[] }> {
  if (topic.trim().length < 2)
    throw new ProjectError(
      "usage",
      'Say what to look up, for example research "habit tracker app".',
    );
  const items: Item[] = [];
  const reports: SourceReport[] = [];
  for (const id of ids) {
    try {
      const res = await fetcher(sourceUrl(id, topic.trim(), limit), {
        "user-agent": USER_AGENT,
        accept: "application/json",
      });
      if (res.status === 429 || res.status === 403) {
        reports.push({
          source: id,
          ok: false,
          count: 0,
          problem: `${id} refused the request (HTTP ${res.status}): it limits anonymous reads. Try again later, or paste what you see with --paste.`,
        });
        continue;
      }
      if (res.status !== 200) {
        reports.push({
          source: id,
          ok: false,
          count: 0,
          problem: `${id} answered HTTP ${res.status}.`,
        });
        continue;
      }
      const body = await res.json();
      const got =
        id === "hackernews"
          ? parseHackerNews(body)
          : id === "github"
            ? parseGitHub(body)
            : parseReddit(body);
      items.push(...got);
      reports.push({ source: id, ok: true, count: got.length });
    } catch (error) {
      reports.push({
        source: id,
        ok: false,
        count: 0,
        problem: `${id}: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  return { items, reports };
}

/**
 * Pasted text: one post per block, blocks separated by a blank line. A first line of the form
 * `source | score | comments` is optional; without it the block is one item from "pasted" with no score.
 * This is how posts from X, LinkedIn or Instagram come in without logging in to anything.
 */
export function parsePasted(text: string): Item[] {
  return text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      const meta = lines[0]?.match(/^([A-Za-z][\w .-]{0,24})\s*\|\s*(\d+)\s*(?:\|\s*(\d+))?\s*$/);
      const body = (meta ? lines.slice(1) : lines).join("\n").trim();
      const title = (body.split("\n")[0] ?? "").slice(0, 200);
      const comments = meta?.[3] ? Number(meta[3]) : 0;
      return {
        source: meta?.[1]?.trim().toLowerCase() ?? "pasted",
        title,
        url: "",
        text: body.slice(0, 400),
        score: meta ? Number(meta[2]) + 2 * comments : 0,
        comments,
        date: "",
      };
    })
    .filter((i) => i.title);
}

const STOP = new Set(
  "a an and are as at be but by for from has have how i if in into is it its just my no not of on or our so that the their them then there these they this to up us was we were what when where which who why will with you your about can do does get got more most new one out over than too use using very via vs".split(
    " ",
  ),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .match(/[a-z][a-z0-9'-]{2,}/g) ?? [];

export interface Analysis {
  /** How many items and from where: a small sample proves nothing, and the report says so. */
  sample: { items: number; bySource: Record<string, number> };
  top: Item[];
  /** Words and word pairs that recur in the best performing titles and nowhere near as much in the rest. */
  terms: { term: string; inTop: number; inRest: number }[];
  /** How each kind of opening performed: what share of items, and the average score. */
  openings: { pattern: string; items: number; averageScore: number }[];
  titles: {
    withNumber: { items: number; averageScore: number };
    withoutNumber: { items: number; averageScore: number };
    questions: number;
  };
  /** In plain words, what the numbers allow and do not allow. */
  reading: string[];
}

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;

export function analyze(items: Item[]): Analysis {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const cut = Math.max(1, Math.ceil(sorted.length / 4));
  const top = sorted.slice(0, cut);
  const rest = sorted.slice(cut);
  const bySource: Record<string, number> = {};
  for (const i of items) bySource[i.source] = (bySource[i.source] ?? 0) + 1;

  const count = (list: Item[]) => {
    const m = new Map<string, number>();
    for (const i of list) {
      const w = words(i.source === "github" ? `${i.title} ${i.text}` : i.title).filter(
        (x) => !STOP.has(x),
      );
      const seen = new Set<string>();
      for (let k = 0; k < w.length; k += 1) {
        seen.add(w[k] as string);
        if (k + 1 < w.length) seen.add(`${w[k]} ${w[k + 1]}`);
      }
      for (const t of seen) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return m;
  };
  const inTop = count(top);
  const inRest = count(rest);
  const terms = [...inTop.entries()]
    .filter(([, n]) => n >= 2)
    .map(([term, n]) => ({ term, inTop: n, inRest: inRest.get(term) ?? 0 }))
    .filter((t) => t.inTop / top.length > t.inRest / Math.max(1, rest.length))
    .sort((a, b) => b.inTop - a.inTop || a.inRest - b.inRest || a.term.localeCompare(b.term))
    .slice(0, 12);

  const byPattern = new Map<string, number[]>();
  // a repository name is not a headline: how titles open and whether they carry a number only mean something for posts
  const posts = items.filter((i) => i.source !== "github");
  for (const i of posts) {
    const p = hookPattern(i.title);
    byPattern.set(p, [...(byPattern.get(p) ?? []), i.score]);
  }
  const openings = [...byPattern.entries()]
    .map(([pattern, s]) => ({ pattern, items: s.length, averageScore: avg(s) }))
    .sort((a, b) => b.averageScore - a.averageScore || a.pattern.localeCompare(b.pattern));

  const withN = posts.filter((i) => /\d/.test(i.title));
  const without = posts.filter((i) => !/\d/.test(i.title));
  const titles = {
    withNumber: { items: withN.length, averageScore: avg(withN.map((i) => i.score)) },
    withoutNumber: { items: without.length, averageScore: avg(without.map((i) => i.score)) },
    questions: posts.filter((i) => /\?\s*$/.test(i.title)).length,
  };

  const reading: string[] = [];
  if (items.length < 20)
    reading.push(
      `Only ${items.length} items: treat every pattern below as a hint to test, not a finding.`,
    );
  if (posts.length >= 8 && titles.withNumber.items >= 3 && titles.withoutNumber.items >= 3)
    reading.push(
      titles.withNumber.averageScore > titles.withoutNumber.averageScore
        ? `Titles with a number averaged ${titles.withNumber.averageScore} against ${titles.withoutNumber.averageScore} without.`
        : `Titles with a number did not do better here (${titles.withNumber.averageScore} against ${titles.withoutNumber.averageScore}).`,
    );
  reading.push(
    "Engagement follows who posted and when as much as what was said. Use this to choose what to test; the goal's bets are the test.",
  );
  return { sample: { items: items.length, bySource }, top, terms, openings, titles, reading };
}

export interface ResearchDoc {
  schema: 1;
  topic: string;
  date: string;
  sources: SourceReport[];
  analysis: Analysis;
  items: Item[];
}

export function buildResearch(
  topic: string,
  date: string,
  items: Item[],
  sources: SourceReport[],
): ResearchDoc {
  return { schema: 1, topic, date, sources, analysis: analyze(items), items };
}

export function researchSummary(doc: ResearchDoc): string {
  const a = doc.analysis;
  const lines = [
    `${doc.topic}: ${a.sample.items} items (${
      Object.entries(a.sample.bySource)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ") || "none"
    })`,
  ];
  for (const s of doc.sources) if (!s.ok) lines.push(`  ${s.problem}`);
  if (a.top.length) {
    lines.push("what did best:");
    for (const i of a.top.slice(0, 5)) lines.push(`  ${i.score}  ${i.title}  [${i.source}]`);
  }
  if (a.terms.length)
    lines.push(
      `words in the best titles: ${a.terms
        .slice(0, 8)
        .map((t) => t.term)
        .join(", ")}`,
    );
  if (a.openings.length)
    lines.push(
      `openings: ${a.openings.map((o) => `${o.pattern} ${o.averageScore} (${o.items})`).join(", ")}`,
    );
  lines.push(...a.reading.map((r) => `note: ${r}`));
  return lines.join("\n");
}

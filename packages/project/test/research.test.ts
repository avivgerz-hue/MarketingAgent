import { describe, expect, it } from "vitest";
import {
  analyze,
  buildResearch,
  type Fetcher,
  type Item,
  parseGitHub,
  parseHackerNews,
  parsePasted,
  parseReddit,
  readSources,
  researchSummary,
  sourceUrl,
  USER_AGENT,
} from "../src/index.js";

const HN = {
  hits: [
    {
      objectID: "1",
      title: "Show HN: I built a habit tracker in 3 days",
      url: "https://a.example",
      points: 120,
      num_comments: 40,
      created_at: "2026-11-02T10:00:00Z",
      story_text: "<p>hi</p>",
    },
    {
      objectID: "2",
      title: "Why habit apps fail",
      points: 10,
      num_comments: 2,
      created_at: "2026-10-01T10:00:00Z",
    },
    { objectID: "3", title: "" },
  ],
};
const GH = {
  items: [
    {
      full_name: "a/habits",
      html_url: "https://github.com/a/habits",
      description: "tracker",
      stargazers_count: 900,
      open_issues_count: 4,
      pushed_at: "2026-12-01T00:00:00Z",
    },
  ],
};
const RD = {
  data: {
    children: [
      {
        data: {
          title: "How do you keep a streak?",
          permalink: "/r/x/1",
          score: 50,
          num_comments: 20,
          created_utc: 1767225600,
          selftext: "tips",
        },
      },
    ],
  },
};

const fake = (
  table: Record<string, { status: number; body?: unknown } | Error>,
): { f: Fetcher; calls: { url: string; headers: Record<string, string> }[] } => {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  return {
    calls,
    f: async (url, headers) => {
      calls.push({ url, headers });
      const key = Object.keys(table).find((k) => url.includes(k));
      const r = key ? table[key] : undefined;
      if (!r) throw new Error("no such fake");
      if (r instanceof Error) throw r;
      return { status: r.status, json: async () => r.body };
    },
  };
};

describe("research reader", () => {
  it("turns each source's answer into items and folds engagement into one score", () => {
    const hn = parseHackerNews(HN);
    expect(hn).toHaveLength(2);
    expect(hn[0]).toMatchObject({
      source: "hackernews",
      score: 200,
      comments: 40,
      date: "2026-11-02",
      text: "hi",
    });
    expect(hn[1]?.url).toBe("https://news.ycombinator.com/item?id=2");
    expect(parseGitHub(GH)[0]).toMatchObject({ title: "a/habits", score: 900 });
    expect(parseReddit(RD)[0]).toMatchObject({
      score: 90,
      date: "2026-01-01",
      url: "https://www.reddit.com/r/x/1",
    });
    expect(() => parseHackerNews({})).toThrow(/result list/);
  });

  it("reads each source, sends the polite user agent, and one failure does not stop the rest", async () => {
    const { f, calls } = fake({
      "hn.algolia": { status: 200, body: HN },
      "api.github": { status: 403 },
      "reddit.com": new Error("network down"),
    });
    const r = await readSources("habit tracker", ["hackernews", "github", "reddit"], 10, f);
    expect(r.items).toHaveLength(2);
    expect(r.reports.map((x) => [x.source, x.ok])).toEqual([
      ["hackernews", true],
      ["github", false],
      ["reddit", false],
    ]);
    expect(r.reports[1]?.problem).toMatch(/refused.*--paste/);
    expect(r.reports[2]?.problem).toMatch(/network down/);
    expect(calls.every((c) => c.headers["user-agent"] === USER_AGENT)).toBe(true);
    expect(calls[0]?.url).toContain("query=habit%20tracker");
  });

  it("refuses an empty topic and an unknown source", async () => {
    await expect(readSources(" ", ["github"], 5, fake({}).f)).rejects.toThrow(/look up/);
    expect(() => sourceUrl("tiktok", "x", 5)).toThrow(/Unknown source/);
    const r = await readSources("x y", ["tiktok"], 5, fake({}).f);
    expect(r.reports[0]?.ok).toBe(false);
  });

  it("brings in pasted posts, with or without a score line", () => {
    const items = parsePasted(
      "X | 340 | 25\nWe stopped using spreadsheets for habits.\nSecond line\n\nLinkedIn | 12\nHow I got 100 customers\n\nA plain post with no numbers\n\n\n",
    );
    expect(items.map((i) => [i.source, i.score, i.comments])).toEqual([
      ["x", 390, 25],
      ["linkedin", 12, 0],
      ["pasted", 0, 0],
    ]);
    expect(items[0]?.title).toBe("We stopped using spreadsheets for habits.");
    expect(parsePasted("   \n\n  ")).toEqual([]);
  });

  it("finds what the best titles share, says how sure it is, and is deterministic", () => {
    const mk = (title: string, score: number): Item => ({
      source: "hackernews",
      title,
      url: "",
      text: "",
      score,
      comments: 0,
      date: "",
    });
    const items = [
      mk("I built a habit tracker in 3 days", 500),
      mk("I built a budget app in 5 days", 400),
      mk("Why habit apps fail", 20),
      mk("Habit tracking thoughts", 10),
      mk("A note on productivity", 8),
      mk("Another note on lists", 6),
      mk("Planner review", 5),
      mk("Is journaling worth it?", 4),
    ];
    const a = analyze(items);
    expect(a.top.map((i) => i.score)).toEqual([500, 400]);
    expect(a.terms.map((t) => t.term)).toContain("built");
    expect(a.titles.withNumber.averageScore).toBeGreaterThan(a.titles.withoutNumber.averageScore);
    expect(a.titles.questions).toBe(1);
    expect(a.reading[0]).toMatch(/Only 8 items/);
    expect(analyze(items)).toEqual(a);
    const doc = buildResearch("habits", "2026-12-21", items, [
      { source: "hackernews", ok: true, count: 8 },
    ]);
    expect(researchSummary(doc)).toContain("what did best");
    expect(analyze([]).sample.items).toBe(0);
  });
});

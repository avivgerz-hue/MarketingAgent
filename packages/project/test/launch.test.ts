import { describe, expect, it } from "vitest";
import {
  CHANNELS,
  checkLaunch,
  emptyContext,
  exportLaunch,
  type LaunchKit,
  resolveChannel,
  scaffoldLaunch,
} from "../src/index.js";

const CTX = {
  ...emptyContext("Streakly"),
  promise: "Never lose your streak again.",
  proof: ["40,000 weekly users"],
  cta: "Start free",
  avoid: ["revolutionary"],
};

function filled(places: string[]): LaunchKit {
  const kit = scaffoldLaunch("Streakly", places, { link: "https://streakly.example", ctx: CTX });
  kit.hooks = [
    "You forgot again.",
    "40,000 people kept their streak.",
    "Never lose a streak again.",
  ];
  for (const ch of kit.channels)
    for (const s of ch.slots) {
      const link = s.link === "required" ? " https://streakly.example" : "";
      s.text = `${s.id} on ${ch.id}: keeps your streak alive.${link}`;
    }
  return kit;
}

describe("launch kit", () => {
  it("knows common places by name or alias and treats any other as generic", () => {
    expect(resolveChannel("Twitter").id).toBe("x");
    expect(resolveChannel("HN").id).toBe("hackernews");
    expect(resolveChannel("Product Hunt").id).toBe("producthunt");
    const odd = resolveChannel("Founders Slack #wins");
    expect(odd.id).toBe("founders-slack-wins");
    expect(odd.slots[0]?.max).toBe(600);
    expect(CHANNELS.length).toBeGreaterThanOrEqual(14);
  });

  it("scaffolds the default five, drops repeats, carries the context and a thumbnail command", () => {
    const kit = scaffoldLaunch("Streakly", [], { ctx: CTX });
    expect(kit.channels.map((c) => c.id)).toEqual([
      "x",
      "threads",
      "hackernews",
      "reddit",
      "linkedin",
    ]);
    expect(scaffoldLaunch("S", ["x", "twitter", "my list"]).channels.map((c) => c.id)).toEqual([
      "x",
      "my-list",
    ]);
    expect(kit.context.cta).toBe("Start free");
    expect(kit.channels[0]?.thumbnail).toContain("--aspect 16:9");
    expect(kit.channels[0]?.slots.every((s) => s.text === "")).toBe(true);
  });

  it("an empty kit fails on every empty slot and on the hooks", () => {
    const rules = checkLaunch(scaffoldLaunch("Streakly", ["x", "email"])).map((p) => p.rule);
    expect(rules.filter((r) => r === "launch-empty")).toHaveLength(5);
    expect(rules).toContain("launch-hooks");
  });

  it("a written kit passes, with different words per place", () => {
    const kit = filled(["x", "hackernews", "email", "my newsletter"]);
    expect(checkLaunch(kit).filter((p) => p.severity === "error")).toEqual([]);
  });

  it("enforces limits, links, tags, hype, asks, emoji and long dashes", () => {
    const kit = filled(["x", "hackernews"]);
    const x = kit.channels[0];
    const hn = kit.channels[1];
    if (!x || !hn) throw new Error("channels");
    x.slots[0]!.text = `${"a ".repeat(150)}https://streakly.example`;
    x.slots[1]!.text = "See https://streakly.example #a #b #c";
    hn.slots[0]!.text = "A revolutionary tracker \u2014 please upvote \u{1F680}";
    const found = new Set(checkLaunch(kit).map((p) => `${p.channel}/${p.slot}:${p.rule}`));
    for (const k of [
      "x/post:launch-length",
      "x/reply:launch-link",
      "x/reply:launch-hashtags",
      "hackernews/title:launch-hype",
      "hackernews/title:launch-ask",
      "hackernews/title:launch-emoji",
      "hackernews/title:launch-dash",
      "hackernews/title:context-avoid",
    ])
      expect(found, k).toContain(k);
  });

  it("flags numbers that are not in the proof or facts, and accepts ones that are", () => {
    const kit = filled(["threads"]);
    const t = kit.channels[0]?.slots[0];
    if (!t) throw new Error("slot");
    t.text = "40,000 weekly users and 3x faster.";
    const nums = checkLaunch(kit).filter((p) => p.rule === "launch-number");
    expect(nums.map((p) => p.message)).toEqual([expect.stringContaining("number 3")]);
    kit.facts = ["3x faster setup"];
    expect(checkLaunch(kit).filter((p) => p.rule === "launch-number")).toEqual([]);
  });

  it("refuses the same words in two places", () => {
    const kit = filled(["x", "threads"]);
    const same = "A habit tracker that keeps your streak alive for busy parents.";
    for (const ch of kit.channels)
      for (const s of ch.slots)
        s.text = s.link === "required" ? `${same} https://streakly.example` : same;
    kit.channels[1]!.slots[0]!.text = kit.channels[0]!.slots[1]!.text;
    expect(checkLaunch(kit).some((p) => p.rule === "launch-duplicate")).toBe(true);
  });

  it("exports readable text with every place and thumbnail command", () => {
    const text = exportLaunch(filled(["x", "email"]));
    expect(text).toContain("## X");
    expect(text).toContain("### Subject");
    expect(text).toContain("thumb-email.png");
    expect(text).not.toContain("\u2014");
  });
});

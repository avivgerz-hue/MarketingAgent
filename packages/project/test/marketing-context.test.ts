import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addLearning,
  analyzeBrief,
  applyContext,
  avoidedWords,
  CONTEXT_FILE,
  checkConcepts,
  checkContext,
  emptyContext,
  findContextFile,
  intake,
  normalizeContext,
  readContext,
  scaffoldConcepts,
  writeContext,
} from "../src/index.js";

const FULL = {
  ...emptyContext("Streakly"),
  product: {
    name: "Streakly",
    category: "habit tracker app",
    oneLiner: "Tracks daily habits and keeps your streak alive.",
  },
  audience: { who: "busy parents", pain: "they forget habits", desire: "a calm routine" },
  promise: "Never lose your streak again.",
  proof: ["40,000 weekly users"],
  tone: "calm" as const,
  platforms: ["tiktok"],
  cta: "Start free",
  avoid: ["revolutionary"],
};

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-context-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("marketing context", () => {
  it("an empty context reports every required field and a full one is clean", () => {
    const fields = checkContext(emptyContext())
      .filter((i) => i.severity === "error")
      .map((i) => i.field);
    expect(fields).toEqual([
      "product.name",
      "product.oneLiner",
      "audience.who",
      "audience.pain",
      "promise",
      "cta",
    ]);
    expect(checkContext(FULL)).toEqual([]);
  });

  it("flags vague words and a long call to action", () => {
    const bad = {
      ...FULL,
      promise: "A revolutionary way to track habits.",
      cta: "Click here to sign up today for free",
    };
    const found = checkContext(bad).map((i) => `${i.severity}:${i.field}`);
    expect(found).toContain("warning:promise");
    expect(found).toContain("error:cta");
  });

  it("loads an older or hand written file, dropping what it cannot read", () => {
    const ctx = normalizeContext({
      product: { name: " Acme " },
      tone: "loud",
      proof: ["a", 3, ""],
      avoid: ["Synergy"],
    });
    expect(ctx.product.name).toBe("Acme");
    expect(ctx.tone).toBe("");
    expect(ctx.proof).toEqual(["a"]);
    expect(ctx.avoid).toEqual(["synergy"]);
    expect(() => normalizeContext([])).toThrow();
  });

  it("round trips through a file and is found from a folder below it", async () => {
    await writeContext(join(work, CONTEXT_FILE), FULL);
    const deep = join(work, "films", "one");
    await mkdir(deep, { recursive: true });
    const file = findContextFile(deep);
    expect(file).toBe(join(work, CONTEXT_FILE));
    expect(await readContext(file as string)).toEqual(FULL);
    await writeFile(join(work, CONTEXT_FILE), "{ nope");
    await expect(readContext(join(work, CONTEXT_FILE))).rejects.toThrow(/Could not read/);
  });

  it("adds a dated learning and refuses an empty one", () => {
    const next = addLearning(FULL, " number hook won ", "2026-12-21");
    expect(next.learnings).toEqual([{ date: "2026-12-21", note: "number hook won" }]);
    expect(FULL.learnings).toEqual([]);
    expect(() => addLearning(FULL, "  ", "2026-12-21")).toThrow();
  });

  it("matches whole words only", () => {
    expect(avoidedWords({ avoid: ["fast"] }, "Fast and free")).toEqual(["fast"]);
    expect(avoidedWords({ avoid: ["fast"] }, "breakfast fasten")).toEqual([]);
  });

  it("intake stops asking what the context already answers", () => {
    const brief = "a launch video";
    const before = intake(brief).questions.map((q) => q.id);
    expect(before).toEqual(["audience", "platform", "tone"]);
    const after = intake(brief, FULL);
    expect(after.questions).toEqual([]);
    expect(after.analysis.subject.name).toBe("Streakly");
    expect(after.analysis.aspects).toEqual(["9:16"]);
    expect(after.analysis.tone).toBe("calm");
    expect(after.analysis.audience).toBe("busy parents");
    expect(after.analysis.context?.cta).toBe("Start free");
  });

  it("the brief wins over the context", () => {
    const a = applyContext(
      analyzeBrief("a premium YouTube launch video for Acme, aimed at founders"),
      FULL,
    );
    expect(a.subject.name).toBe("Acme");
    expect(a.tone).toBe("premium");
    expect(a.aspects).toEqual(["16:9"]);
    expect(a.audience).toContain("founders");
  });

  it("the concept check refuses a word the context says never to say", () => {
    const doc = scaffoldConcepts("a 30 second launch video for Streakly", 3, FULL);
    const first = doc.concepts[0];
    if (!first) throw new Error("no concept");
    first.logline = "A revolutionary habit tracker that saves every busy parent's week.";
    const hits = checkConcepts(doc).filter((p) => p.rule === "context-avoid");
    expect(hits.map((p) => p.concept)).toEqual([first.id]);
  });
});

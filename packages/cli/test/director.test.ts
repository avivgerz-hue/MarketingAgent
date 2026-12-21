import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine, Runner } from "@marketingagent/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Deps, type IO, main } from "../src/index.js";

function capture(cwd: string) {
  let out = "";
  let err = "";
  const io: IO = {
    stdout: {
      write: (t) => {
        out += t;
      },
    },
    stderr: {
      write: (t) => {
        err += t;
      },
    },
    cwd,
    env: {},
  };
  return { io, out: () => out, err: () => err };
}

const engine = {
  id: "fake",
  name: "Fake",
  probe: async () => ({ id: "fake", name: "Fake", available: true, issues: [] }),
  fingerprint: async () => "fake",
} as unknown as RenderEngine;

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-director-cli-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

const deps = (): Deps => ({
  engine,
  runner: (async () => {
    throw new Error("no tools needed");
  }) as unknown as Runner,
  tmpDir: work,
});

const BRIEF = "a 30 second launch video for Streakly, a habit tracker app";

async function run(args: string[]) {
  const c = capture(work);
  const code = await main([...args, "--json"], c.io, deps());
  return {
    code,
    doc: JSON.parse(c.out()) as {
      ok: boolean;
      data: Record<string, any>;
      error?: { code: string; message: string };
    },
  };
}

describe("intake", () => {
  it("prints the decisions, at most three questions with defaults, and the one line", async () => {
    const { code, doc } = await run(["intake", BRIEF]);
    expect(code).toBe(0);
    expect(doc.data.analysis.subject.name).toBe("Streakly");
    expect(doc.data.questions.length).toBeLessThanOrEqual(3);
    expect(doc.data.questions.every((q: { default: string }) => q.default.length > 0)).toBe(true);
    expect(doc.data.justMakeIt).toMatch(/^Making a 30 s product-launch film for Streakly/);
  });
});

describe("concepts", () => {
  it("scaffolds, refuses an empty scaffold, and will not pick an unfinished concept", async () => {
    const file = join(work, "concepts.json");
    const made = await run(["concepts", BRIEF, "--out", file]);
    expect(made.code).toBe(0);
    expect(JSON.parse(await readFile(file, "utf8")).concepts.length).toBe(3);
    const checked = await run(["concepts", "--check", file]);
    expect(checked.code).toBe(1);
    expect(checked.doc.error?.code).toBe("concepts-incomplete");
    const picked = await run([
      "concepts",
      file,
      "--pick",
      "scroll-stopper",
      "--dir",
      join(work, "film"),
    ]);
    expect(picked.code).toBe(2);
    expect(picked.doc.error?.message).toContain("not finished");
  });

  it("picks a finished concept into a project whose video.json is valid", async () => {
    const file = join(work, "concepts.json");
    await run(["concepts", BRIEF, "--out", file]);
    const doc = JSON.parse(await readFile(file, "utf8"));
    const c = doc.concepts[0];
    c.title = "The broken chain";
    c.logline =
      "Everyone starts a habit on Monday and loses it by Thursday; Streakly makes the chain visible.";
    c.metaphor = "A chain of lit links that snaps and re-forms.";
    c.hook.text = "Your streak broke. Again.";
    const [first] = c.scenes;
    first.params = { title: "Your **streak** broke. Again.", tone: "ground" };
    first.template = "hero-title";
    for (const s of c.scenes.slice(1)) {
      const copy = {
        title: `Scene ${s.id}`,
        headline: `Scene ${s.id}`,
        statement: `Scene ${s.id}`,
      };
      s.params = Object.fromEntries(
        Object.entries(s.params).map(([k, v]) => [
          k,
          typeof v === "string" && k in copy ? copy[k as keyof typeof copy] : v,
        ]),
      );
    }
    await writeFile(file, JSON.stringify(doc));
    const dir = join(work, "film");
    const picked = await run([
      "concepts",
      file,
      "--pick",
      "problem-first",
      "--dir",
      dir,
      "--force",
    ]);
    expect(picked.code).toBe(0);
    const video = JSON.parse(await readFile(join(dir, "video.json"), "utf8"));
    expect(video.meta.genre).toBe("product-launch");
    expect(video.scenes.length).toBe(c.scenes.length);
    expect(video.scenes[0].params.title).toContain("streak");
    expect(JSON.parse(await readFile(file, "utf8")).chosen).toBe("problem-first");
  });
});

describe("goal week", () => {
  const at = (day: string) => ["--today", day];

  it("plans, records results and repeats what worked", async () => {
    await run([
      "goal",
      "init",
      "signups",
      "--target",
      "100",
      "--by",
      "2027-03-31",
      ...at("2026-12-21"),
    ]);
    const first = await run(["goal", "week", "--add", ...at("2026-12-21")]);
    expect(first.code).toBe(0);
    expect(first.doc.data.added).toEqual(["b1", "b2"]);
    await run(["goal", "bet", "start", "b1", ...at("2026-12-22")]);
    await run(["goal", "bet", "results", "b1", "--views", "1200", "--signups", "6"]);
    await run([
      "goal",
      "bet",
      "end",
      "b1",
      "--result",
      "worked",
      "--note",
      "6 signups",
      ...at("2026-12-29"),
    ]);
    const next = await run(["goal", "week", ...at("2026-12-29")]);
    expect(next.doc.data.plan.bets[0]).toMatchObject({
      role: "repeat",
      format: "chat-story",
      channel: "x",
    });
    expect(next.doc.data.added).toEqual([]);
    const page = await readFile(join(work, "week.md"), "utf8");
    expect(page).toContain("5 signups per 1000 views");
  });

  it("refuses a channel it does not know", async () => {
    await run(["goal", "init", "signups", "--target", "100", "--by", "2027-03-31"]);
    const bad = await run(["goal", "week", "--channels", "myspace"]);
    expect(bad.code).toBe(2);
    expect(bad.doc.error?.message).toContain("myspace");
  });
});

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileFilm } from "@marketingagent/compiler";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  analyzeBrief,
  animaticGraph,
  type ConceptsDoc,
  checkConcepts,
  conceptToVideo,
  intake,
  loadProject,
  makeVariants,
  retimeToVoice,
  scaffoldConcepts,
  scoreVariant,
  storyboardFrames,
} from "../src/index.js";

const BRIEF = "a 30 second launch video for Streakly, a habit tracker app";
let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-director-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("the brief", () => {
  it("reads what a one line brief says and decides the rest", () => {
    const a = analyzeBrief(BRIEF);
    expect(a.subject).toEqual({ name: "Streakly", category: "habit tracker app" });
    expect(a.genre).toBe("product-launch");
    expect(a.duration).toBe(30);
    expect(a.aspects).toEqual(["16:9", "9:16"]);
    expect(a.stated).toEqual(expect.arrayContaining(["genre", "duration", "name"]));
  });

  it("reads platform, length and tone words", () => {
    const a = analyzeBrief("a playful 15 second TikTok for Moxie, a snack brand");
    expect(a.duration).toBe(15);
    expect(a.aspects).toEqual(["9:16"]);
    expect(a.platform).toBe("tiktok");
    expect(a.tone).toBe("playful");
    expect(a.pack).toBeTruthy();
    expect(analyzeBrief("explain how compound interest works in a minute").genre).toBe("explainer");
  });

  it("asks at most three questions, each with a default, and only about what it does not know", () => {
    const r = intake(BRIEF);
    expect(r.questions.length).toBeLessThanOrEqual(3);
    for (const q of r.questions) {
      expect(q.default.length).toBeGreaterThan(3);
      expect(q.question.endsWith("?")).toBe(true);
    }
    expect(r.justMakeIt).toContain("Streakly");
    expect(r.justMakeIt).toContain("30 s");
    const full = intake(
      "a bold 30 second TikTok launch for Streakly, made for busy founders and teams",
    );
    expect(full.questions.map((q) => q.id)).not.toContain("platform");
    expect(full.questions.map((q) => q.id)).not.toContain("tone");
  });

  it("refuses an empty brief", () => {
    expect(() => analyzeBrief("  ")).toThrow(/empty/);
  });
});

describe("concepts", () => {
  const doc = scaffoldConcepts(BRIEF);

  it("scaffolds three different directions with real structure from the playbook", () => {
    expect(doc.concepts.map((c) => c.id)).toEqual([
      "problem-first",
      "scroll-stopper",
      "transformation",
    ]);
    expect(new Set(doc.concepts.map((c) => c.pack)).size).toBe(3);
    for (const c of doc.concepts) {
      expect(c.scenes[0]?.beat).toBe("hook");
      expect(c.scenes.at(-1)?.beat).toBe("cta");
      expect(Math.round(c.scenes.reduce((n, s) => n + s.seconds, 0))).toBe(30);
      expect(c.energy.length).toBeGreaterThan(4);
      expect(c.hookOptions.length).toBeGreaterThan(0);
    }
    // a feed genre gets the scroll stopper: story formats for the hook and the problem
    const stopper = doc.concepts[1];
    expect(stopper?.id).toBe("scroll-stopper");
    expect(stopper?.scenes.find((s) => s.beat === "hook")?.template).toBe("chat-story");
    expect(stopper?.scenes.find((s) => s.beat === "problem")?.template).toBe("notification-pile");
    // the transformation turns the problem into a comparison; the bold claim drops it
    expect(doc.concepts[2]?.scenes.find((s) => s.beat === "problem")?.template).toBe("comparison");
    const four = scaffoldConcepts(BRIEF, 4);
    expect(four.concepts[3]?.id).toBe("bold-claim");
    expect(four.concepts[3]?.scenes.some((s) => s.beat === "problem")).toBe(false);
  });

  it("refuses to call an empty scaffold finished", () => {
    const rules = checkConcepts(doc).map((p) => p.rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        "concept-title",
        "concept-logline",
        "concept-metaphor",
        "concept-hook",
        "concept-example-copy",
      ]),
    );
  });

  const filled = (): ConceptsDoc => {
    const copy = structuredClone(doc);
    const words = [
      [
        "The broken chain",
        "Everyone starts a habit on Monday and loses it by Thursday; Streakly turns one tap into a chain you will not break.",
        "You broke your streak. Again.",
        "A chain of lit links that snaps and re-forms.",
      ],
      [
        "Day one, day one hundred",
        "A habit is a calendar that fills with color, one tap at a time, until the page glows.",
        "Day 1. Day 100.",
        "A calendar grid that lights up square by square.",
      ],
      [
        "Twenty one days",
        "One bold number and one tap get a person from zero to a habit in twenty one days.",
        "21 days. One tap.",
        "A counter ticking from 1 to 21 over a button.",
      ],
    ] as const;
    copy.concepts.forEach((c, i) => {
      const [title, logline, hook, metaphor] = words[i] as readonly [
        string,
        string,
        string,
        string,
      ];
      c.title = title;
      c.logline = logline;
      c.hook.text = hook;
      c.metaphor = metaphor;
      c.scenes.forEach((s, k) => {
        s.line = `Scene ${k} of ${i} speaks`;
      });
    });
    return copy;
  };

  it("catches the template's example copy left in a scene and a hook that is not in the first scene", () => {
    const problems = checkConcepts(filled());
    expect(problems.some((p) => p.rule === "concept-example-copy")).toBe(true);
    expect(problems.some((p) => p.rule === "concept-hook-scene")).toBe(true);
  });

  it("catches three directions that are one direction", () => {
    const copy = filled();
    for (const c of copy.concepts) {
      c.hook.text = "Meet Streakly";
      c.logline = copy.concepts[0]?.logline ?? "";
    }
    const rules = checkConcepts(copy).map((p) => p.rule);
    expect(rules).toContain("concepts-alike");
  });

  it("turns a concept into a valid video.json with voice lines, music and transitions", () => {
    const concept = doc.concepts[0];
    if (!concept) throw new Error("no concept");
    concept.scenes.forEach((s) => {
      s.line = "Words spoken here.";
    });
    const video = conceptToVideo(doc, concept);
    const parsed = parseVideo(video);
    expect(parsed.ok).toBe(true);
    expect(video.scenes[0]?.start).toBe(0);
    expect(video.scenes.length).toBe(concept.scenes.length);
    expect(video.audio?.voice?.lines?.length).toBe(concept.scenes.length);
    expect(video.style.pack).toBe(concept.pack);
    // each scene begins a half second before the last one ends
    const second = video.scenes[1];
    expect(Number(second?.start ?? 0)).toBeCloseTo(Number(video.scenes[0]?.duration ?? 0) - 0.5, 2);
  });
});

describe("retiming to the voice", () => {
  it("starts each scene just before its line and holds the last", () => {
    const video = parseVideo({
      schema: 1,
      meta: { id: "x", fps: 30, aspects: ["16:9"], seed: 1 },
      style: { pack: "swiss-minimal" },
      scenes: [
        { id: "a", template: "hero-title", params: { title: "A" } },
        { id: "b", template: "hero-title", params: { title: "B" } },
        {
          id: "c",
          template: "cta-end-card",
          params: { headline: "C", action: "Go", url: "x.app" },
        },
      ],
    });
    if (!video.ok) throw new Error("bad video");
    const lines = [
      { id: "a", start: 0.2, end: 3.0 },
      { id: "b", start: 3.8, end: 7.0 },
      { id: "c", start: 7.8, end: 10.5 },
    ];
    const { scenes } = retimeToVoice(video.video, lines, { lead: 0.3, overlap: 0.5, hold: 3 });
    expect(scenes.map((s) => s.start)).toEqual([0, 3.5, 7.5]);
    expect(scenes[0]?.duration).toBeCloseTo(4.0, 3);
    expect(Number(scenes[2]?.start ?? 0) + Number(scenes[2]?.duration ?? 0)).toBeCloseTo(13.5, 3);
  });
});

describe("the animatic", () => {
  it("burns beats, hit points and scene names into the picture", async () => {
    const dir = join(work, "film");
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "video.json"),
      JSON.stringify({
        schema: 1,
        meta: { id: "x", fps: 30, aspects: ["16:9"], seed: 1 },
        style: { pack: "swiss-minimal" },
        markers: { tempo: { bpm: 120, offset: 0, beatsPerBar: 4 }, hits: { logo: 3.0 } },
        scenes: [{ id: "intro", template: "hero-title", params: { title: "Hi" }, duration: 4 }],
      }),
    );
    const project = await loadProject(dir);
    const film = compileFilm({
      video: project.video,
      aspect: "16:9",
      shortSide: 480,
      fps: 12,
      readAsset: project.readAsset,
    });
    const graph = animaticGraph(film);
    expect(graph.startsWith("[0:v]")).toBe(true);
    expect(graph.endsWith("[out]")).toBe(true);
    expect(graph).toContain("mod(t-0.0000+0.50000,0.50000)");
    expect(graph).toContain("red@0.9");
    expect(graph).toContain("between(t,3.000,3.150)");
    expect(graph).toContain("text='intro'");
    expect(animaticGraph(film, false)).not.toContain("drawtext");
  });
});

describe("storyboard frames and variants", () => {
  it("picks six to nine moments, the hook twice", () => {
    const doc = scaffoldConcepts(BRIEF);
    const concept = doc.concepts[0];
    if (!concept) throw new Error("no concept");
    const fps = 15;
    let at = 0;
    const scenes = concept.scenes.map((s, i) => {
      const startFrame = Math.round(at * fps);
      at += s.seconds;
      return {
        id: s.id,
        timing: {
          startFrame,
          endFrame: Math.round(at * fps),
          start: startFrame / fps,
          duration: s.seconds,
        },
        highlights: { settled: i === 0 ? 1.2 : 1.0 },
      };
    });
    const picks = storyboardFrames({ scenes, fps }, concept);
    expect(picks.length).toBeGreaterThanOrEqual(6);
    expect(picks.length).toBeLessThanOrEqual(9);
    expect(picks.filter((p) => p.scene === "hook").length).toBe(2);
    expect(picks.map((p) => p.frame)).toEqual([...picks.map((p) => p.frame)].sort((a, b) => a - b));
  });

  it("makes different variants of a hook scene and scores them", async () => {
    const dir = join(work, "film2");
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "video.json"),
      JSON.stringify({
        schema: 1,
        meta: { id: "x", fps: 30, aspects: ["16:9"], seed: 1, genre: "product-launch" },
        style: { pack: "soft-gradient-saas" },
        scenes: [
          {
            id: "hook",
            template: "hero-title",
            params: { title: "Your **streak** broke. Again.", tone: "ground" },
            start: 0,
            duration: 3.5,
            transitionOut: { type: "push", duration: 0.5 },
          },
          {
            id: "next",
            template: "hero-title",
            params: { title: "Meet **Streakly**" },
            start: 3,
            duration: 3.5,
          },
        ],
      }),
    );
    const project = await loadProject(dir);
    const variants = makeVariants(project, "hook", 4, 3);
    expect(variants.length).toBe(4);
    expect(variants[0]?.label).toBe("as is");
    expect(new Set(variants.map((v) => v.label)).size).toBe(4);
    expect(new Set(variants.map((v) => v.id)).size).toBe(4);
    expect(makeVariants(project, "hook", 4, 3).map((v) => v.label)).toEqual(
      variants.map((v) => v.label),
    );
    for (const v of variants) {
      const score = scoreVariant(project, v);
      expect(score.score).toBeGreaterThan(0);
      expect(score.score).toBeLessThanOrEqual(100);
      expect(score.checkErrors).toBe(0);
    }
    expect(() => makeVariants(project, "nope", 3)).toThrow(/no scene/);
  });
});

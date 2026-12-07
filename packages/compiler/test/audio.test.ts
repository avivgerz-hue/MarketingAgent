import { lintSources } from "@marketingagent/lint";
import type { VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  buildStitchedProject,
  type CaptionFile,
  compileFilm,
  hasErrors,
  planSegments,
  sfxEvents,
} from "../src/index.js";
import { film, noAssets } from "./fixtures.js";

const cue = (id: string, start: number, words: string[], step = 0.3) => ({
  id,
  start,
  end: start + words.length * step + 0.4,
  text: words.join(" "),
  lines: [
    words.map((text, i) => ({ text, start: start + i * step, end: start + i * step + step * 0.8 })),
  ],
});

function captions(overrides: Partial<Record<string, string[]>> = {}): CaptionFile {
  return {
    version: 1,
    aspect: "16:9",
    maxCharsPerLine: 42,
    maxLines: 2,
    cues: [
      cue("c1", 0.5, overrides.c1 ?? ["One", "idea."]),
      cue("c2", 4.8, overrides.c2 ?? ["Then", "another."]),
      cue("c3", 7.6, overrides.c3 ?? ["The", "point."]),
    ],
  };
}

const compile = (video: VideoJson, withCaptions?: CaptionFile) =>
  compileFilm({
    video,
    aspect: "16:9",
    shortSide: 540,
    fps: 15,
    readAsset: noAssets,
    captions: withCaptions,
  });

describe("burned in captions", () => {
  it("are one overlay scene spanning the film, compiled without errors", () => {
    const result = compile(film(), captions());
    expect(result.captions).toBeDefined();
    expect(hasErrors(result.diagnostics)).toBe(false);
    expect(result.captionCues).toHaveLength(3);
    expect(compile(film()).captions).toBeUndefined();
  });

  it("can be switched off in video.json", () => {
    const video = film();
    video.captions = { enabled: false };
    expect(compile(video, captions()).captions).toBeUndefined();
  });

  it("light up words at the times the voice speaks them", () => {
    const result = compile(film(), captions());
    const plan = result.captions?.plan({ id: "k", offsetSec: 0, durationSec: 12 });
    const layer = plan?.layers.find((l) => l.id === "c1");
    const highlight = layer?.during?.find((a) => a.preset === "highlight");
    expect(highlight?.unit).toBe("words");
    expect(highlight?.times?.map((t) => Number(t.toFixed(2)))).toEqual([0.5, 0.8]);
    expect(highlight?.to?.color).toBe("#ff5a2c".replace("#ff5a2c", result.style.colors.accent));
    // the cue arrives just before its first word and leaves at its end
    expect(layer?.in?.at).toBeCloseTo(0.46, 2);
    expect(layer?.out?.at).toBeLessThan(0.5 + 2 * 0.3 + 0.4);
  });

  it("has a static style with no highlight", () => {
    const video = film();
    video.captions = { style: "static" };
    const plan = compile(video, captions()).captions?.plan({
      id: "k",
      offsetSec: 0,
      durationSec: 12,
    });
    expect(plan?.layers.every((l) => !l.during || l.during.length === 0)).toBe(true);
  });

  it("sit in the lower third, and inside the social area on 9:16", () => {
    const wide = compile(film(), captions());
    const tall = compileFilm({
      video: film(),
      aspect: "9:16",
      shortSide: 540,
      fps: 15,
      readAsset: noAssets,
      captions: captions(),
    });
    expect(hasErrors(wide.diagnostics)).toBe(false);
    expect(hasErrors(tall.diagnostics)).toBe(false);
    expect(tall.captions).toBeDefined();
  });

  it("are mounted above every segment they touch, and only those", () => {
    const result = compile(film(), captions({}));
    const segments = planSegments(result);
    const project = buildStitchedProject(
      result,
      segments.map((s) => s.spec),
    );
    const mounted = [...project.files.keys()].filter((k) => /^compositions\/k\d+\.html$/.test(k));
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(segments.length + 1);
    const index = String(project.files.get("index.html"));
    expect(index).toContain('data-track-index="1"');
    const html = Object.fromEntries(
      [...project.files].filter(([k]) => k.endsWith(".html")).map(([k, v]) => [k, String(v)]),
    );
    expect(lintSources(html).findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(String(project.files.get(mounted[0] as string))).toContain("#root");
    expect(String(project.files.get(mounted[0] as string))).not.toContain("background: #");
  });

  it("only change the clips they overlap: moving one cue re-renders only its segments", () => {
    const a = compile(film(), captions());
    const b = compile(film(), captions({ c2: ["Then", "something", "else."] }));
    const keysA = planSegments(a).map((s) => s.key);
    const keysB = planSegments(b).map((s) => s.key);
    const changed = keysA.filter((k, i) => k !== keysB[i]).length;
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(keysA.length);
    expect(planSegments(compile(film())).map((s) => s.key)).not.toEqual(keysA);
  });
});

describe("a count animation hides its line until it starts", () => {
  it("is masked, so the number does not sit below its row before it counts", () => {
    const video = film();
    video.scenes[0]?.layers?.push({
      id: "n",
      component: "title",
      props: { text: "{n}" },
      in: { preset: "count", at: 1, duration: 0.5, count: { from: 0, to: 40 } },
    });
    const plan = compile(video).scenes[0]?.plan({ id: "x", offsetSec: 0, durationSec: 3.2 });
    expect(plan?.layers.find((l) => l.id === "n")?.in?.mask).toBe(true);
  });
});

describe("sound effect events", () => {
  function eventsFor(mutate: (video: VideoJson) => void) {
    const video = film();
    mutate(video);
    return sfxEvents(compile(video));
  }

  it("lists transitions and named hits on the film clock", () => {
    const events = eventsFor(() => undefined);
    const transitions = events.filter((e) => e.kind === "transition");
    expect(transitions.map((e) => e.style)).toEqual(["push", "wipe"]);
    expect(transitions[0]?.t).toBeGreaterThan(2);
    const hit = events.find((e) => e.kind === "hit");
    expect(hit).toMatchObject({ name: "drop", t: 2, importance: 1 });
    expect([...events].sort((a, b) => a.t - b.t)).toEqual(events);
  });

  it("makes one tick per step a counter really takes", () => {
    const events = eventsFor((video) =>
      video.scenes[0]?.layers?.push({
        id: "n",
        component: "title",
        props: { text: "{n}" },
        in: { preset: "count", at: 1, duration: 0.6, count: { from: 0, to: 3 } },
      }),
    );
    expect(events.find((e) => e.kind === "counter")).toMatchObject({ steps: 3, duration: 0.6 });
  });

  it("calls long, fast character reveals typing, and short words not", () => {
    const events = eventsFor((video) => {
      video.scenes[0]?.layers?.push(
        {
          id: "type",
          component: "text",
          props: { text: "npm install marketingagent" },
          in: { preset: "rise", unit: "chars", at: 0.5, duration: 0.3, stagger: 0.05 },
        },
        {
          id: "short",
          component: "text",
          props: { text: "puzzle." },
          in: { preset: "rise", unit: "chars", at: 0.5, duration: 0.3, stagger: 0.05 },
        },
      );
    });
    expect(events.filter((e) => e.kind === "typing").map((e) => e.ref)).toEqual(["one/type"]);
  });

  it("gives pops and icons their own kinds and weighs titles above shapes", () => {
    const events = eventsFor((video) =>
      video.scenes[0]?.layers?.push(
        { id: "ic", component: "icon", props: { name: "check" }, in: { preset: "pop", at: 1 } },
        {
          id: "bar",
          component: "shape",
          props: { kind: "rect", fill: "ink" },
          in: { preset: "grow", at: 1 },
        },
      ),
    );
    const byRef = new Map(events.map((e) => [e.ref, e]));
    expect(byRef.get("one/ic")?.kind).toBe("icon");
    expect(byRef.get("one/headline")?.importance).toBeGreaterThan(
      byRef.get("one/bar")?.importance ?? 1,
    );
  });
});

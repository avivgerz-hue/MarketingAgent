import { describe, expect, it } from "vitest";
import {
  beatTime,
  canonicalJson,
  hashOf,
  resolveLocalTime,
  resolveMarker,
  resolveTiming,
  TimingError,
  toFrame,
  type VideoJson,
} from "../src/index.js";
import { sampleVideo } from "./fixtures.js";

const scene = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  duration: 3,
  layers: [{ id: "bg", component: "background" as const, props: {} }],
  ...extra,
});

function film(scenes: unknown[], markers?: VideoJson["markers"]): VideoJson {
  return { ...sampleVideo(), markers, scenes } as VideoJson;
}

describe("frames", () => {
  it("rounds to the nearest frame without floating point surprises", () => {
    expect(toFrame(0.1, 30)).toBe(3);
    expect(toFrame(1 / 3, 30)).toBe(10);
    expect(toFrame(2.5, 24)).toBe(60);
  });
});

describe("markers", () => {
  const markers = sampleVideo().markers;

  it("resolves words, beats, bars and hits with offsets", () => {
    expect(resolveMarker({ word: 2 }, markers, [])).toBeCloseTo(0.7);
    expect(resolveMarker({ word: 2, edge: "end", offset: 0.1 }, markers, [])).toBeCloseTo(1.3);
    expect(resolveMarker({ beat: 4 }, markers, [])).toBeCloseTo(2);
    expect(resolveMarker({ bar: 2 }, markers, [])).toBeCloseTo(4);
    expect(resolveMarker({ hit: "drop", offset: -0.5 }, markers, [])).toBeCloseTo(2.5);
  });

  it("prefers an explicit beat list and falls through to tempo", () => {
    const mixed = { beats: [0, 0.4, 1.1], tempo: { bpm: 60, offset: 2 } };
    expect(beatTime(mixed, 1, [])).toBe(0.4);
    expect(beatTime(mixed, 3, [])).toBe(5);
  });

  it("explains a missing marker and how to fix it", () => {
    expect(() => resolveMarker({ word: 9 }, markers, ["scenes", 0])).toThrow(
      /Word 9 does not exist/,
    );
    expect(() => resolveMarker({ hit: "nope" }, markers, [])).toThrow(/Known hits: drop/);
    expect(() => resolveMarker({ beat: 1 }, undefined, [])).toThrow(/no tempo/);
  });
});

describe("resolveTiming", () => {
  it("places scenes back to back and quantizes to frames", () => {
    const timing = resolveTiming(film([scene("a"), scene("b")]), 30);
    expect(timing.scenes.map((s) => [s.startFrame, s.endFrame])).toEqual([
      [0, 90],
      [90, 180],
    ]);
    expect(timing.totalFrames).toBe(180);
    expect(timing.duration).toBe(6);
    expect(timing.transitions).toEqual([]);
  });

  it("pulls the next scene back by the transition duration so they overlap", () => {
    const timing = resolveTiming(
      film([
        scene("a", { transitionOut: { type: "push", direction: "left", duration: 0.5 } }),
        scene("b"),
      ]),
      30,
    );
    expect(timing.scenes[1]?.startFrame).toBe(75);
    expect(timing.transitions).toHaveLength(1);
    expect(timing.transitions[0]).toMatchObject({
      fromId: "a",
      toId: "b",
      type: "push",
      startFrame: 75,
      endFrame: 90,
      frames: 15,
      direction: "left",
    });
    expect(timing.totalFrames).toBe(75 + 90);
  });

  it("uses the incoming scene's transition when both sides define one, and a default duration", () => {
    const timing = resolveTiming(
      film([
        scene("a", { transitionOut: { type: "wipe", duration: 0.5 } }),
        scene("b", { transitionIn: { type: "dissolve", duration: 0.4 } }),
      ]),
      30,
    );
    expect(timing.transitions[0]).toMatchObject({ type: "dissolve", frames: 12 });
    const defaulted = resolveTiming(
      film([scene("a"), scene("b", { transitionIn: { type: "cover" } })]),
      30,
    );
    expect(defaulted.transitions[0]?.seconds).toBeCloseTo(0.6);
  });

  it("anchors scenes to word, beat, bar and hit markers", () => {
    const timing = resolveTiming(
      film(
        [
          { id: "a", end: { beat: 4 }, layers: scene("x").layers },
          { id: "b", start: { beat: 4 }, end: { bar: 2 }, layers: scene("x").layers },
          {
            id: "c",
            start: { bar: 2 },
            end: { hit: "drop", offset: 2 },
            layers: scene("x").layers,
          },
        ],
        sampleVideo().markers,
      ),
      30,
    );
    expect(timing.scenes.map((s) => [s.start, s.end])).toEqual([
      [0, 2],
      [2, 4],
      [4, 5],
    ]);
  });

  it("supports durations in beats and bars and edges of other scenes", () => {
    const timing = resolveTiming(
      film(
        [
          { id: "a", duration: { bars: 1 }, layers: scene("x").layers },
          {
            id: "b",
            start: { scene: "a", edge: "end" },
            duration: { beats: 2 },
            layers: scene("x").layers,
          },
        ],
        sampleVideo().markers,
      ),
      30,
    );
    expect(timing.scenes.map((s) => s.duration)).toEqual([2, 1]);
  });

  it("rejects overlap without a transition, gaps, and mismatched transition lengths", () => {
    expect(() => resolveTiming(film([scene("a"), scene("b", { start: 2 })]), 30)).toThrow(
      /with no transition/,
    );
    expect(() => resolveTiming(film([scene("a"), scene("b", { start: 3.5 })]), 30)).toThrow(/gap/);
    expect(() =>
      resolveTiming(
        film([
          scene("a", { transitionOut: { type: "push", duration: 0.5 } }),
          scene("b", { start: 2.2 }),
        ]),
        30,
      ),
    ).toThrow(/0.5 s long but the scenes overlap/);
    expect(() =>
      resolveTiming(
        film([scene("a"), scene("b", { start: 3, transitionIn: { type: "push" } })]),
        30,
      ),
    ).toThrow(/needs the scenes to overlap/);
  });

  it("rejects forward scene references, empty scenes and a wrong meta duration", () => {
    expect(() =>
      resolveTiming(
        film([
          { id: "a", start: { scene: "b", edge: "end" }, duration: 1, layers: scene("x").layers },
          scene("b"),
        ]),
        30,
      ),
    ).toThrow(/not defined before/);
    expect(() => resolveTiming(film([{ id: "a", layers: scene("x").layers }]), 30)).toThrow(
      /no length/,
    );
    expect(() =>
      resolveTiming(film([{ id: "a", start: 0, end: 0, layers: scene("x").layers }]), 30),
    ).toThrow(/not after it starts/);
    const wrong = film([scene("a")]);
    wrong.meta.duration = 5;
    expect(() => resolveTiming(wrong, 30)).toThrow(/meta.duration is 5/);
    const right = film([scene("a")]);
    right.meta.duration = 3;
    expect(resolveTiming(right, 30).duration).toBe(3);
  });

  it("carries the error path so an author can find the problem", () => {
    try {
      resolveTiming(film([scene("a"), scene("b", { start: 2 })]), 30);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(TimingError);
      expect((error as TimingError).path).toEqual(["scenes", 1, "start"]);
      expect((error as TimingError).fix).toContain("transitionIn");
    }
  });

  it("works at other frame rates", () => {
    const timing = resolveTiming(film([scene("a")]), 15);
    expect(timing.totalFrames).toBe(45);
    expect(timing.scenes[0]?.end).toBe(3);
  });
});

describe("local time", () => {
  const scene0 = {
    id: "a",
    index: 0,
    start: 2,
    end: 5,
    duration: 3,
    startFrame: 60,
    endFrame: 150,
    frames: 90,
  };
  it("resolves seconds, fromEnd and markers relative to the scene", () => {
    const markers = sampleVideo().markers;
    expect(resolveLocalTime(0.4, scene0, markers, [])).toBe(0.4);
    expect(resolveLocalTime({ fromEnd: 0.5 }, scene0, markers, [])).toBe(2.5);
    expect(resolveLocalTime({ fromEnd: 1, offset: -0.25 }, scene0, markers, [])).toBe(1.75);
    expect(resolveLocalTime({ beat: 5 }, scene0, markers, [])).toBeCloseTo(0.5);
  });
});

describe("hashing", () => {
  it("is stable under key order and ignores undefined", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
    expect(hashOf({ a: 1, b: 2 })).toBe(hashOf({ b: 2, a: 1 }));
    expect(hashOf({ a: 1 })).not.toBe(hashOf({ a: 2 }));
    expect(hashOf(new Uint8Array([1, 2, 3]))).toHaveLength(64);
  });
});

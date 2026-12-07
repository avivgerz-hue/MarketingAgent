import { TEXT_ANIMATORS } from "@marketingagent/motion";
import { type Layer, TEXT_ANIMATOR_IDS, type VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { buildMotion, compileFilm, hasErrors } from "../src/index.js";
import { noAssets } from "./fixtures.js";

const film = (animator: string, slot: "in" | "during", pack: string): VideoJson => {
  const base = { preset: "animate", animator, at: 0.3 } as Record<string, unknown>;
  if (animator === "counter-roll") base.count = { from: 0, to: 120 };
  if (animator === "scale-punch") base.times = [0.5, 1];
  const text = animator === "counter-roll" ? "{n} users" : "Make it move";
  const layer = {
    id: "line",
    component: animator === "word-carousel" ? "list" : "title",
    props:
      animator === "word-carousel"
        ? { items: ["One", "Two", "Three"], stack: true, role: "headline" }
        : { text, role: "headline" },
    layout: { box: { col: 1, span: 12, row: 4, rows: 4 } },
    ...(slot === "in" ? { in: base } : { in: { preset: "fade", at: 0 }, during: [base] }),
  } as Layer;
  return {
    schema: 1,
    meta: { id: "an", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 1 },
    style: { pack },
    scenes: [
      {
        id: "s",
        duration: 5,
        layers: [{ id: "bg", component: "background", props: {} } as Layer, layer],
      },
    ],
  };
};

describe("the kinetic typography library, compiled", () => {
  it("the schema and the library list the same animators", () => {
    expect(Object.keys(TEXT_ANIMATORS).sort()).toEqual([...TEXT_ANIMATOR_IDS].sort());
  });

  it("every animator compiles in every aspect without an error or a failed animation", () => {
    for (const meta of Object.values(TEXT_ANIMATORS)) {
      const slot = meta.slots.includes("in") ? "in" : "during";
      for (const aspect of ["16:9", "9:16", "1:1"] as const) {
        const compiled = compileFilm({
          video: film(meta.id, slot, "soft-gradient-saas"),
          aspect,
          shortSide: 540,
          fps: 15,
          readAsset: noAssets,
        });
        expect(hasErrors(compiled.diagnostics), `${meta.id} ${aspect}`).toBe(false);
        const motion = buildMotion(compiled).scenes[0];
        expect(motion?.failures, `${meta.id} ${aspect}`).toEqual([]);
        expect(motion?.conflicts, `${meta.id} ${aspect}`).toEqual([]);
      }
    }
  });

  it("the pack sets how long it takes and how far apart the pieces start", () => {
    const timing = (pack: string) => {
      const motion = buildMotion(
        compileFilm({
          video: film("cascade", "in", pack),
          aspect: "16:9",
          shortSide: 540,
          fps: 15,
          readAsset: noAssets,
        }),
      );
      const anim = motion.scenes[0]?.layers.find((l) => l.id === "line")?.animations[0];
      return { duration: anim?.duration ?? 0, stagger: anim?.stagger ?? 0 };
    };
    const calm = timing("cinematic-dark");
    const snappy = timing("neo-brutalist");
    expect(calm.duration).toBeGreaterThan(snappy.duration);
    expect(calm.stagger).toBeGreaterThan(snappy.stagger);
  });

  it("an animator that reads as it plays is readable before it ends", () => {
    const motion = buildMotion(
      compileFilm({
        video: film("typewriter", "in", "soft-gradient-saas"),
        aspect: "16:9",
        shortSide: 540,
        fps: 15,
        readAsset: noAssets,
      }),
    );
    const anim = motion.scenes[0]?.layers.find((l) => l.id === "line")?.animations[0];
    expect(anim?.readyAt).toBeLessThan(anim?.finish ?? 0);
  });

  it("an unknown animator says what to do", () => {
    const video = film("cascade", "in", "soft-gradient-saas");
    const layer = (video.scenes[0] as { layers: { in?: { animator?: string } }[] }).layers[1];
    if (layer?.in) delete layer.in.animator;
    const compiled = compileFilm({
      video,
      aspect: "16:9",
      shortSide: 540,
      fps: 15,
      readAsset: noAssets,
    });
    expect(compiled.diagnostics.some((d) => /animators list/.test(d.message))).toBe(true);
  });
});

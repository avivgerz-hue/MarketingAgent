import { loadStylePack } from "@marketingagent/scenes";
import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { accentWords, buildMotion, compileFilm } from "../src/index.js";
import { noAssets } from "./fixtures.js";

const compile = (video: VideoJson) =>
  compileFilm({ video, aspect: "16:9", shortSide: 540, fps: 15, readAsset: noAssets });

const title = (id: string, text: string, at: number, row: number, extra = {}): Layer =>
  ({
    id,
    component: "title",
    props: { text, role: "display" },
    layout: { box: { col: 1, span: 12, row, rows: 3 } },
    in: { preset: "pop", at, duration: 0.4 },
    ...extra,
  }) as Layer;

const film = (layers: Layer[], pack: string, extra = {}): VideoJson => ({
  schema: 1,
  meta: { id: "tech", fps: 30, aspects: ["16:9"], seed: 1 },
  style: { pack },
  scenes: [
    {
      id: "only",
      duration: 5,
      layers: [{ id: "bg", component: "background", props: {} } as Layer, ...layers],
      ...extra,
    },
  ],
});

const scene = (v: VideoJson) => buildMotion(compile(v)).scenes[0];
const entry = (s: ReturnType<typeof scene>, id: string) =>
  s?.layers.find((l) => l.id === id)?.animations.find((a) => a.slot === "in");

describe("R1 techniques", () => {
  it("every pack states its techniques", () => {
    for (const id of [
      "cinematic-dark",
      "neo-brutalist",
      "y2k-chrome",
      "swiss-minimal",
      "playful-cartoon",
    ]) {
      const t = loadStylePack(id).motion.techniques;
      expect(t.follow).toBeGreaterThan(0);
      expect(t.accentBeat).toBeGreaterThanOrEqual(1);
      expect(t.protection).toBeGreaterThanOrEqual(0);
    }
  });

  it("lead and follow: two heroes that start together are staggered by the pack", () => {
    const layers = [title("big", "The big one", 0.2, 1), title("second", "Second", 0.2, 6)];
    const s = scene(film(layers, "neo-brutalist"));
    const choreo = compile(film(layers, "neo-brutalist")).scenes[0]?.choreography;
    const follow = loadStylePack("neo-brutalist").motion.techniques.follow;
    const a = entry(s, "big");
    const b = entry(s, "second");
    expect(a?.at).toBeCloseTo(0.2, 3);
    expect(b?.at).toBeCloseTo(0.2 + follow, 3);
    expect(choreo?.techniques?.second?.follow?.leader).toBe("big");
  });

  it("lead and follow can be turned off per scene, and leaves apart starts alone", () => {
    const layers = [title("big", "The big one", 0.2, 1), title("second", "Second", 0.2, 6)];
    const off = scene(film(layers, "neo-brutalist", { choreography: { follow: false } }));
    expect(entry(off, "second")?.at).toBeCloseTo(0.2, 3);
    const apart = [title("big", "The big one", 0.2, 1), title("second", "Second", 1.2, 6)];
    expect(entry(scene(film(apart, "neo-brutalist")), "second")?.at).toBeCloseTo(1.2, 3);
  });

  it("emphasis beat: the accent words swell after the line lands, in packs that use it", () => {
    const layers = [title("h", "Find the **slow** part", 0.2, 3)];
    const s = scene(film(layers, "playful-cartoon"));
    const beat = s?.layers
      .find((l) => l.id === "h")
      ?.animations.find((a) => a.preset === "highlight");
    expect(beat).toBeDefined();
    expect(beat?.at).toBeGreaterThan(0.6);
    const none = scene(film(layers, "swiss-minimal"));
    expect(
      none?.layers.find((l) => l.id === "h")?.animations.some((a) => a.preset === "highlight"),
    ).toBe(false);
  });

  it("a line that stands a long time gets its accent in the middle of the wait", () => {
    const layers = [title("h", "Find the **slow** part", 0.2, 3)];
    const accentAt = (duration: number) => {
      const video = film(layers, "playful-cartoon");
      (video.scenes[0] as { duration: number }).duration = duration;
      return scene(video)
        ?.layers.find((l) => l.id === "h")
        ?.animations.find((a) => a.preset === "highlight")?.at as number;
    };
    const short = accentAt(3);
    const long = accentAt(6);
    expect(short).toBeLessThan(1.5);
    expect(long).toBeGreaterThan(short + 1.5);
    expect(long).toBeLessThan(4);
  });

  it("finds the accent words the way the renderer counts them", () => {
    expect(accentWords("Find the **slow part** now")).toEqual({ only: [2, 3], total: 5 });
    // Punctuation against a marked word does not unmark it; a half marked word stays unmarked.
    expect(accentWords("Plan the **week**, not the **day**.")).toEqual({ only: [2, 5], total: 6 });
    expect(accentWords("It is **un**true")).toEqual({ only: [], total: 3 });
    expect(accentWords("No accent")).toEqual({ only: [], total: 2 });
    expect(accentWords("Broken **marker")).toEqual({ only: [], total: 0 });
  });

  it("text protection draws a glow only in packs that protect text", () => {
    const layers = [title("h", "Readable on chrome", 0.2, 3)];
    const html = (pack: string) =>
      compile(film(layers, pack))
        .scenes.map((s) =>
          s.composition({ id: "s0", offsetSec: 0, durationSec: s.timing.duration }),
        )
        .join("");
    expect(html("y2k-chrome")).toContain("text-shadow:0 0 0.12em");
    expect(html("swiss-minimal")).not.toContain("text-shadow:0 0 0.12em");
  });
});

describe("R2 craft: breath, tidy exits, eased camera", () => {
  const still = (pack: string, extra = {}) =>
    film([title("head", "A still headline", 0.2, 3, { id: "head" })], pack, {
      duration: 8,
      ...extra,
    });
  const bumps = (s: ReturnType<typeof scene>) =>
    s?.layers.find((l) => l.id === "head")?.animations.filter((a) => a.preset === "bump") ?? [];

  it("every pack states its craft", () => {
    for (const id of ["swiss-minimal", "neo-brutalist", "terminal-code", "cinematic-dark"]) {
      const craft = loadStylePack(id).motion.craft;
      expect(craft.tidyExits).toBe(true);
      expect(craft.breath).toBeGreaterThanOrEqual(1);
    }
  });

  it("a scene that would hold still gets a swell on its lead, where the pack asks for it", () => {
    expect(bumps(scene(still("neo-brutalist"))).length).toBeGreaterThan(1);
    expect(bumps(scene(still("cinematic-dark"))).length).toBe(0);
  });

  it("a scene that keeps moving gets none", () => {
    const busy = film(
      [
        title("head", "A moving headline", 0.2, 3, {
          during: [
            { preset: "bump", at: 2, duration: 0.5 },
            { preset: "bump", at: 4, duration: 0.5 },
            { preset: "bump", at: 6, duration: 0.5 },
          ],
        }),
      ],
      "neo-brutalist",
      { duration: 8 },
    );
    expect(bumps(scene(busy)).length).toBe(3);
  });

  it("an exit never starts before its entrance has finished", () => {
    const early = film(
      [
        title("head", "Leaves too early", 0.2, 3, {
          in: { preset: "pop", at: 0.2, duration: 1.2 },
          out: { preset: "fade", at: 0.6, duration: 0.4 },
        }),
      ],
      "swiss-minimal",
      { duration: 4 },
    );
    const s = scene(early);
    const inn = entry(s, "head");
    const out = s?.layers.find((l) => l.id === "head")?.animations.find((a) => a.slot === "out");
    expect(out?.at ?? 0).toBeGreaterThanOrEqual((inn?.finish ?? 0) - 0.001);
  });

  it("a fast linear camera move is eased", () => {
    const moved = film([title("head", "Camera move", 0.2, 3)], "swiss-minimal", {
      duration: 4,
      camera: { moves: [{ at: 0, duration: 1.2, to: { zoom: 1.3 }, ease: "drift" }] },
    });
    const move = scene(moved)?.camera[0];
    expect(move?.ease).toBe("inOut");
  });
});

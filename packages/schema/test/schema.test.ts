import { describe, expect, it } from "vitest";
import { formatIssues, parseVideo, videoJsonSchema } from "../src/index.js";
import { sampleVideo } from "./fixtures.js";

describe("parseVideo", () => {
  it("accepts a valid film", () => {
    const result = parseVideo(sampleVideo());
    expect(result.ok).toBe(true);
  });

  it("fills the background props default", () => {
    const video = sampleVideo();
    const result = parseVideo(video);
    if (!result.ok) throw new Error("expected ok");
    expect(result.video.scenes[0]?.layers?.[0]?.props).toEqual({});
  });

  it("reports unknown keys with their path", () => {
    const video = sampleVideo() as unknown as { meta: Record<string, unknown> };
    video.meta.fpz = 30;
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((i) => i.path === "meta" && /fpz/.test(i.message))).toBe(true);
  });

  it("reports a wrong enum value inside a nested layer with a useful path", () => {
    const video = sampleVideo() as unknown as {
      scenes: { layers: { props: Record<string, unknown> }[] }[];
    };
    const layer = video.scenes[0]?.layers?.[1] as { props: Record<string, unknown> };
    layer.props.role = "huge";
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(formatIssues(result.issues)).toContain("scenes[0].layers[1].props.role");
  });

  it("picks the closest union branch for a bad time anchor", () => {
    const video = sampleVideo() as unknown as { scenes: { start?: unknown }[] };
    (video.scenes[1] as { start?: unknown }).start = { word: -1 };
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.length).toBeLessThan(5);
    expect(result.issues[0]?.path).toContain("scenes[1].start");
  });

  it("rejects duplicate scene ids, duplicate layer ids and end plus duration", () => {
    const video = sampleVideo();
    video.scenes[1]!.id = "hook";
    (video.scenes[0]?.layers?.[1] as { id: string }).id = "bg";
    video.scenes[0]!.end = 3;
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const text = formatIssues(result.issues);
    expect(text).toContain('Scene id "hook" is used twice');
    expect(text).toContain('Layer id "bg" is used twice');
    expect(text).toContain('Give "end" or "duration", not both');
  });

  it("requires path data for path shapes and rejects pixel based layout keys", () => {
    const video = sampleVideo();
    video.scenes[1]?.layers?.push({ id: "p", component: "shape", props: { kind: "path" } });
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    const pixels = sampleVideo() as unknown as { scenes: { layers: { layout?: unknown }[] }[] };
    (pixels.scenes[0]?.layers?.[1] as { layout?: unknown }).layout = { x: 120, y: 80 };
    expect(parseVideo(pixels).ok).toBe(false);
  });

  it("accepts a layout override for a single aspect", () => {
    const video = sampleVideo();
    (video.scenes[0]?.layers?.[1] as { layout?: unknown }).layout = {
      box: { col: 1, span: 6, row: 2, rows: 4 },
      at: { "9:16": { box: { span: 12 }, valign: "end" } },
    };
    expect(parseVideo(video).ok).toBe(true);
  });

  it("rejects an unknown component, a bad color and a bad id", () => {
    const a = sampleVideo() as unknown as { scenes: { layers: unknown[] }[] };
    a.scenes[0]?.layers?.push({ id: "x", component: "sparkle", props: {} });
    expect(parseVideo(a).ok).toBe(false);
    const b = sampleVideo();
    const bLayer = b.scenes[1]?.layers?.[1] as { props: { color?: string } };
    bLayer.props.color = "red";
    expect(parseVideo(b).ok).toBe(false);
    const c = sampleVideo();
    c.scenes[0]!.id = "Hook Scene";
    expect(parseVideo(c).ok).toBe(false);
  });
});

describe("JSON Schema", () => {
  it("describes the film and enumerates the vocabulary", () => {
    const schema = JSON.stringify(videoJsonSchema());
    for (const word of ["rise", "push", "9:16", "accent", "display", "fromEnd", "beatsPerBar"]) {
      expect(schema).toContain(word);
    }
    expect(videoJsonSchema().$id).toContain("video.schema.json");
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { genrePlaybookJsonSchema, stylePackJsonSchema } from "../src/index.js";

describe("committed JSON Schema files", () => {
  const read = (name: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../../schemas/${name}.schema.json`, import.meta.url)),
      "utf8",
    );

  it("match the zod definitions (run `pnpm --filter @marketingagent/schema schema` to update)", () => {
    expect(read("video")).toBe(`${JSON.stringify(videoJsonSchema(), null, 2)}\n`);
    expect(read("style-pack")).toBe(`${JSON.stringify(stylePackJsonSchema(), null, 2)}\n`);
    expect(read("genre-playbook")).toBe(`${JSON.stringify(genrePlaybookJsonSchema(), null, 2)}\n`);
  });
});

describe("audio and captions", () => {
  const withAudio = () => {
    const video = sampleVideo() as unknown as Record<string, unknown>;
    video.audio = {
      voice: { voice: "af_heart", lines: [{ id: "a", text: "Hello.", pauseAfter: 0.5 }] },
      music: {
        mood: "lo-fi",
        energy: [
          [0, 0.2],
          [10, 0.8],
        ],
        bpm: 90,
      },
      sfx: { density: "sparse" },
      master: { target: "social", duckDb: 9 },
      mix: "audio/mix.wav",
    };
    video.captions = { style: "word-highlight", position: "lower-third", highlight: "accent" };
    return video;
  };

  it("accepts a voiced, scored and captioned film", () => {
    expect(parseVideo(withAudio()).ok).toBe(true);
  });

  it("still accepts a film with only audio tracks, and one with none", () => {
    const video = sampleVideo() as unknown as Record<string, unknown>;
    video.audio = { tracks: [{ id: "m", kind: "music", src: "assets/m.mp3" }] };
    expect(parseVideo(video).ok).toBe(true);
    expect(parseVideo(sampleVideo()).ok).toBe(true);
  });

  it("refuses an unknown mood, density, target or caption position, with a path", () => {
    for (const [path, value, key] of [
      ["music", { mood: "polka" }, "music"],
      ["sfx", { density: "loud" }, "sfx"],
      ["master", { target: "cinema" }, "master"],
    ] as const) {
      const video = withAudio() as unknown as { audio: Record<string, unknown> };
      video.audio[key] = value;
      const result = parseVideo(video);
      expect(result.ok, path).toBe(false);
      if (!result.ok)
        expect(result.issues.some((i) => i.path.startsWith(`audio.${key}`))).toBe(true);
    }
    const video = withAudio() as unknown as { captions: Record<string, unknown> };
    video.captions.position = "top-left";
    expect(parseVideo(video).ok).toBe(false);
  });

  it("checks line speeds, an empty script and out of range energy", () => {
    const bad = (mutate: (audio: Record<string, any>) => void) => {
      const video = withAudio() as unknown as { audio: Record<string, any> };
      mutate(video.audio);
      return parseVideo(video).ok;
    };
    expect(bad((a) => (a.voice.lines[0].speed = 3))).toBe(false);
    expect(bad((a) => (a.voice.lines = []))).toBe(false);
    expect(
      bad(
        (a) =>
          (a.music.energy = [
            [0, 1.5],
            [5, 0.2],
          ]),
      ),
    ).toBe(false);
    expect(bad((a) => (a.music.energy = "arc"))).toBe(true);
    expect(bad((a) => (a.voice.lines[0].text = ""))).toBe(false);
  });

  it("knows the highlight animation and its times", () => {
    const video = sampleVideo() as unknown as {
      scenes: { layers: { during?: unknown[] }[] }[];
    };
    video.scenes[0]?.layers?.[1]?.during?.push?.({
      preset: "highlight",
      unit: "words",
      times: [0.5, 1],
    });
    if (!video.scenes[0]?.layers?.[1]?.during) {
      (video.scenes[0]?.layers?.[1] as { during?: unknown[] }).during = [
        { preset: "highlight", unit: "words", times: [0.5, 1] },
      ];
    }
    expect(parseVideo(video).ok).toBe(true);
  });
});

describe("what critique reads from video.json", () => {
  type Loose = {
    meta: Record<string, unknown>;
    scenes: ({ hold?: unknown; layers: { focus?: unknown }[] } & Record<string, unknown>)[];
  };
  it("accepts a genre, a deliberate hold and a focal layer", () => {
    const video = sampleVideo() as unknown as Loose;
    video.meta.genre = "product-launch";
    (video.scenes[0] as Loose["scenes"][number]).hold = true;
    ((video.scenes[0] as Loose["scenes"][number]).layers[1] as { focus?: unknown }).focus = true;
    expect(parseVideo(video).ok).toBe(true);
  });

  it("refuses a genre that has no playbook", () => {
    const video = sampleVideo() as unknown as Loose;
    video.meta.genre = "telenovela";
    expect(parseVideo(video).ok).toBe(false);
  });
});

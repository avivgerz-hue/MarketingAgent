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
    expect(result.video.scenes[0]?.layers[0]?.props).toEqual({});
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
    const layer = video.scenes[0]?.layers[1] as { props: Record<string, unknown> };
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
    video.scenes[0]!.layers[1]!.id = "bg";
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
    video.scenes[1]!.layers.push({ id: "p", component: "shape", props: { kind: "path" } });
    const result = parseVideo(video);
    expect(result.ok).toBe(false);
    const pixels = sampleVideo() as unknown as { scenes: { layers: { layout?: unknown }[] }[] };
    (pixels.scenes[0]!.layers[1] as { layout?: unknown }).layout = { x: 120, y: 80 };
    expect(parseVideo(pixels).ok).toBe(false);
  });

  it("accepts a layout override for a single aspect", () => {
    const video = sampleVideo();
    video.scenes[0]!.layers[1]!.layout = {
      box: { col: 1, span: 6, row: 2, rows: 4 },
      at: { "9:16": { box: { span: 12 }, valign: "end" } },
    };
    expect(parseVideo(video).ok).toBe(true);
  });

  it("rejects an unknown component, a bad color and a bad id", () => {
    const a = sampleVideo() as unknown as { scenes: { layers: unknown[] }[] };
    a.scenes[0]!.layers.push({ id: "x", component: "sparkle", props: {} });
    expect(parseVideo(a).ok).toBe(false);
    const b = sampleVideo();
    (b.scenes[1]!.layers[1] as { props: { color?: string } }).props.color = "red";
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
import { stylePackJsonSchema } from "../src/index.js";

describe("committed JSON Schema files", () => {
  const read = (name: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../../schemas/${name}.schema.json`, import.meta.url)),
      "utf8",
    );

  it("match the zod definitions (run `pnpm --filter @marketingagent/schema schema` to update)", () => {
    expect(read("video")).toBe(`${JSON.stringify(videoJsonSchema(), null, 2)}\n`);
    expect(read("style-pack")).toBe(`${JSON.stringify(stylePackJsonSchema(), null, 2)}\n`);
  });
});

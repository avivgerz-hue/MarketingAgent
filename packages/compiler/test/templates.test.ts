import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { listTemplates } from "@marketingagent/scenes";
import type { VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { compileFilm, hasErrors } from "../src/index.js";

// A 1 by 1 PNG, an SVG logo and some code stand in for the project's files.
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const demoManifest = readFileSync(
  fileURLToPath(new URL("../../scenes/test/fixtures/demo-manifest.json", import.meta.url)),
);
const read = (path: string): Uint8Array => {
  if (path.endsWith("manifest.json")) return demoManifest;
  if (path.endsWith(".svg")) {
    return new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>',
    );
  }
  if (path.endsWith(".ts")) return new TextEncoder().encode("export const a = 1;\n");
  if (path.endsWith(".csv")) return new TextEncoder().encode("a,b\nx,1\ny,2\n");
  if (path.endsWith("capture.json")) {
    return new TextEncoder().encode(
      JSON.stringify({ shots: [{ name: "home", file: "x.png", steps: [] }] }),
    );
  }
  return PNG;
};

function filmOf(templateId: string, params: unknown): VideoJson {
  return {
    schema: 1,
    meta: { id: "t", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 1 },
    style: { pack: "soft-gradient-saas" },
    scenes: [{ id: "scene", duration: 12, template: templateId, params: params as never }],
  };
}

describe("every template compiles in every aspect without errors", () => {
  for (const template of listTemplates()) {
    it(template.id, () => {
      for (const aspect of ["16:9", "9:16", "1:1"] as const) {
        const result = compileFilm({
          video: filmOf(template.id, template.example),
          aspect,
          shortSide: 540,
          fps: 15,
          readAsset: read,
        });
        const errors = result.diagnostics.filter((d) => d.severity === "error");
        expect(errors.map((d) => `${aspect} ${d.code}: ${d.message}`)).toEqual([]);
        expect(hasErrors(result.diagnostics)).toBe(false);
      }
    });
  }

  it("renders in several style packs, light and dark", () => {
    for (const pack of ["cinematic-dark", "neo-brutalist", "editorial-serif", "terminal-code"]) {
      for (const id of ["hero-title", "chart", "code-block", "diagram", "hook-card"]) {
        const template = listTemplates().find((t) => t.id === id);
        const video = filmOf(id, template?.example);
        video.style.pack = pack;
        const result = compileFilm({
          video,
          aspect: "16:9",
          shortSide: 540,
          fps: 15,
          readAsset: read,
        });
        const errors = result.diagnostics.filter((d) => d.severity === "error");
        expect(
          errors.map((d) => d.message),
          `${pack} ${id}`,
        ).toEqual([]);
      }
    }
  });
});

describe("platform and progress options", () => {
  it("warns about content under a platform's interface on 9:16", () => {
    const video = filmOf("hero-title", { title: "Low" });
    video.scenes = [
      {
        id: "scene",
        duration: 5,
        layers: [
          { id: "bg", component: "background", props: {} },
          {
            id: "low",
            component: "text",
            props: { text: "Bottom of the frame", fit: "shrink" },
            layout: { box: { col: 1, span: 12, row: 11, rows: 2 }, valign: "end" },
          },
        ],
      },
    ];
    const result = compileFilm({
      video,
      aspect: "9:16",
      shortSide: 540,
      fps: 15,
      readAsset: read,
      platforms: ["tiktok"],
    });
    expect(result.diagnostics.some((d) => d.code === "platform-ui")).toBe(true);
    const plain = compileFilm({ video, aspect: "9:16", shortSide: 540, fps: 15, readAsset: read });
    expect(plain.diagnostics.some((d) => d.code === "platform-ui")).toBe(false);
  });

  it("builds an overlay scene for a progress bar even without captions", () => {
    const video = filmOf("hero-title", { title: "Hi" });
    video.progress = { position: "top" };
    const result = compileFilm({ video, aspect: "9:16", shortSide: 540, fps: 15, readAsset: read });
    expect(result.captions?.id).toBe("captions");
    expect(hasErrors(result.diagnostics)).toBe(false);
  });

  it("says which unit an animation cannot find on a composite", () => {
    const video = filmOf("hero-title", { title: "Hi" });
    video.scenes = [
      {
        id: "scene",
        duration: 5,
        layers: [
          { id: "bg", component: "background", props: {} },
          {
            id: "d",
            component: "device",
            props: { kind: "laptop" },
            in: { preset: "pop", unit: "labels" },
          },
        ],
      },
    ];
    const result = compileFilm({ video, aspect: "16:9", shortSide: 540, fps: 15, readAsset: read });
    expect(result.diagnostics.some((d) => d.code === "no-units")).toBe(true);
  });
});

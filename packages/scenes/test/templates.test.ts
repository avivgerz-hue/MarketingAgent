import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";
import { type Layer, LayerSchema, type VideoJson } from "@marketingagent/schema";
import { describe, expect, it, vi } from "vitest";
import {
  describeTemplate,
  expandVideo,
  GENRES,
  getTemplate,
  listGenres,
  listPlatforms,
  listTemplates,
  loadGenre,
  makeFormatter,
  parseCsv,
  planGenre,
  readSvgMark,
  tokenizeCode,
  validateGenre,
  zonesHit,
} from "../src/index.js";

// A PNG with a real screenshot's size (header only) stands in for a screenshot.
function pngHeader(width: number, height: number): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const body = Buffer.concat([Buffer.from("IHDR"), ihdr]);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(13, 0);
  head.write("IHDR", 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Uint8Array.from(
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), head.subarray(0, 4), body, crc]),
  );
}
const PNG = pngHeader(1280, 800);
const demoManifest = readFileSync(
  fileURLToPath(new URL("./fixtures/demo-manifest.json", import.meta.url)),
);

const noFiles = (path: string): Uint8Array => {
  if (path.endsWith("manifest.json")) return demoManifest;
  if (path.endsWith(".png")) return PNG;
  if (path.endsWith(".ts")) return new TextEncoder().encode("export const a = 1;\n");
  throw new Error(`no such file: ${path}`);
};

const wrap = (scenes: VideoJson["scenes"]): VideoJson => ({
  schema: 1,
  meta: { id: "t", fps: 30, aspects: ["16:9"], seed: 1 },
  style: { pack: "swiss-minimal" },
  scenes,
});

describe("scene templates", () => {
  it("has a template for every genre, with unique ids", () => {
    const ids = listTemplates().map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const genre of GENRES) {
      expect(listTemplates(genre).length, genre).toBeGreaterThan(0);
    }
    expect(ids.length).toBeGreaterThanOrEqual(35);
  });

  it("expands every example into layers the schema accepts", () => {
    for (const template of listTemplates()) {
      const out = expandVideo(
        wrap([{ id: "s", duration: 6, template: template.id, params: template.example as never }]),
        noFiles,
      );
      expect(
        out.diagnostics.map((d) => d.message),
        template.id,
      ).toEqual([]);
      const layers = out.video.scenes[0]?.layers ?? [];
      expect(layers.length, template.id).toBeGreaterThan(1);
      for (const layer of layers) {
        const parsed = LayerSchema.safeParse(layer);
        expect(parsed.success, `${template.id}/${(layer as Layer).id}`).toBe(true);
      }
      const ids = layers.map((l) => l.id);
      expect(new Set(ids).size, `${template.id} layer ids`).toBe(ids.length);
    }
  });

  it("describes params as JSON Schema", () => {
    const info = describeTemplate(
      getTemplate("hero-title") as NonNullable<ReturnType<typeof getTemplate>>,
    );
    expect(JSON.stringify(info.params)).toContain("eyebrow");
  });

  it("reports unknown templates and bad params without throwing", () => {
    const unknown = expandVideo(wrap([{ id: "s", duration: 3, template: "hero-titel" }]));
    expect(unknown.diagnostics[0]?.code).toBe("unknown-template");
    expect(unknown.diagnostics[0]?.fix).toContain("hero-title");
    const bad = expandVideo(
      wrap([{ id: "s", duration: 3, template: "hero-title", params: { titel: "x" } }]),
    );
    expect(bad.diagnostics[0]?.code).toBe("bad-template-params");
    expect(bad.video.scenes[0]?.layers?.length).toBe(1);
  });

  it("lets the scene's own camera and fields win", () => {
    const camera = { moves: [{ at: 0, duration: 1, to: { zoom: 1.1 } }] };
    const out = expandVideo(
      wrap([{ id: "s", duration: 3, template: "hero-title", params: { title: "Hi" }, camera }]),
    );
    expect(out.video.scenes[0]?.camera).toEqual(camera);
    expect(out.video.scenes[0]?.template).toBeUndefined();
  });
});

describe("genre playbooks", () => {
  it("has all eight, valid and cross checked", () => {
    expect(listGenres().sort()).toEqual([...GENRES].sort());
    for (const id of listGenres()) expect(validateGenre(id), id).toEqual([]);
  });

  it("plans a film that adds up to the length asked for", () => {
    for (const id of listGenres()) {
      const playbook = loadGenre(id);
      for (const total of playbook.durations.allowed) {
        const plan = planGenre(id, total);
        expect(Math.abs(plan.total - total), `${id} ${total}`).toBeLessThan(total * 0.12);
        for (const scene of plan.scenes) expect(scene.seconds).toBeGreaterThan(0);
      }
    }
  });

  it("a beat that says one thing gets one scene, however long the film", () => {
    for (const id of listGenres()) {
      const playbook = loadGenre(id);
      const longest = Math.max(...playbook.durations.allowed);
      const plan = planGenre(id, longest);
      for (const beat of playbook.beats.filter((b) => b.maxScenes !== undefined)) {
        const n = plan.scenes.filter((s) => s.beat === beat.id).length;
        expect(n, `${id} ${beat.id}`).toBeLessThanOrEqual(beat.maxScenes as number);
      }
    }
    const explainer = planGenre("explainer", 120);
    expect(explainer.scenes.filter((s) => s.beat === "next")).toHaveLength(1);
    expect(explainer.scenes.filter((s) => s.beat === "question")).toHaveLength(1);
  });

  it("never plans more scenes for a beat than the content has items", () => {
    const free = planGenre("vertical-short", 60);
    expect(free.scenes.filter((s) => s.beat === "points").length).toBeGreaterThan(3);
    const plan = planGenre("vertical-short", 60, { items: { points: 3 } });
    expect(plan.scenes.filter((s) => s.beat === "points")).toHaveLength(3);
    // The time a capped beat cannot hold goes to the beats that can; what is left is a shorter
    // film and a note, never a repeated card.
    expect(plan.total).toBeLessThanOrEqual(60);
    // A capped scene is held to what its content can fill, not stretched to the end of its range.
    const stretch = loadGenre("vertical-short").pacing.deadAirSeconds + 4.5;
    for (const sc of plan.scenes.filter((x) => x.beat === "points"))
      expect(sc.seconds).toBeLessThanOrEqual(stretch + 1e-9);
    for (const s of plan.scenes) {
      const range = loadGenre("vertical-short").beats.find((b) => b.id === s.beat)?.seconds;
      expect(s.seconds).toBeLessThanOrEqual((range as [number, number])[1] + 1e-9);
    }
  });

  it("enough items keeps the length, and an unknown beat is reported", () => {
    const plan = planGenre("vertical-short", 30, { items: { points: 20, nope: 2 } });
    expect(Math.abs(plan.total - 30)).toBeLessThan(0.2);
    expect(plan.notes.join(" ")).toContain('"nope" is not a beat');
  });
});

describe("data helpers", () => {
  it("reads CSV with quotes and numbers", () => {
    const rows = parseCsv('name,value\n"Smith, J",1200\nLee,3.5\n');
    expect(rows).toEqual([
      { name: "Smith, J", value: 1200 },
      { name: "Lee", value: 3.5 },
    ]);
  });

  it("formats numbers for people", () => {
    const f = makeFormatter({ kind: "bar", format: "compact" }, [1200, 48200]);
    expect(f(48200)).toBe("48.2K");
    expect(f(2_400_000_000)).toBe("2.4B");
    const c = makeFormatter({ kind: "bar", format: "currency", currency: "$" }, [12, 36]);
    expect(c(36)).toBe("$36");
    const p = makeFormatter({ kind: "bar", format: "percent", decimals: 1 }, [4.5]);
    expect(p(4.5)).toBe("4.5%");
    const n = makeFormatter({ kind: "bar" }, [1234567]);
    expect(n(1234567)).toBe("1,234,567");
  });

  it("colors a whole line however slow the machine is", () => {
    // The highlighter has a time limit by default. Make every look at the clock cost a second.
    let now = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => {
      now += 1000;
      return now;
    });
    try {
      const line = tokenizeCode("const a = 1; // hi", "ts").lines[0] ?? [];
      expect(line.map((t) => t.category)).toContain("comment");
    } finally {
      clock.mockRestore();
    }
  });

  it("highlights code into categories, and falls back to plain text", () => {
    const ts = tokenizeCode("const a = 1; // hi", "ts");
    expect(ts.known).toBe(true);
    const cats = ts.lines[0]?.map((t) => t.category) ?? [];
    expect(cats).toContain("keyword");
    expect(cats).toContain("comment");
    const plain = tokenizeCode("whatever", "klingon");
    expect(plain.known).toBe(false);
    expect(plain.lines[0]?.[0]?.category).toBe("plain");
  });

  it("turns an SVG into path data and a viewBox", () => {
    const mark = readSvgMark(
      '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="10"/><rect x="1" y="2" width="4" height="5"/></svg>',
    );
    expect(mark?.parts.length).toBe(2);
    expect(mark?.viewBox).toEqual([0, 0, 48, 48]);
    expect(readSvgMark("<svg></svg>")).toBeUndefined();
  });
});

describe("platform safe zones", () => {
  it("knows the three platforms and flags content under their interface", () => {
    expect(listPlatforms().sort()).toEqual(["reels", "shorts", "tiktok"]);
    // The bottom caption area of a 1080 by 1920 frame.
    const hit = zonesHit({ x: 100, y: 1600, w: 600, h: 200 }, 1080, 1920, "tiktok");
    expect(hit.map((z) => z.id)).toContain("caption-area");
    // A card in the middle of the safe area touches nothing.
    expect(zonesHit({ x: 140, y: 500, w: 560, h: 400 }, 1080, 1920, "tiktok")).toEqual([]);
    // Scales with the canvas: the same card at 540 pixels wide.
    expect(zonesHit({ x: 70, y: 250, w: 280, h: 200 }, 540, 960, "tiktok")).toEqual([]);
  });
});

describe("holdBeats", () => {
  it("gives a long scene a beat every few seconds and a short one none", async () => {
    const { holdBeats } = await import("../src/templates/kit.js");
    expect(holdBeats(undefined, 3)).toEqual([]);
    expect(holdBeats(3, 3.2)).toEqual([]);
    const beats = holdBeats(8, 3.2);
    expect(beats).toEqual([3.2, 5.6]);
    for (const t of beats) expect(t).toBeLessThanOrEqual(8 - 1.2);
  });
});

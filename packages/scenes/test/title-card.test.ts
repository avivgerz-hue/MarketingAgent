import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintSources } from "@marketingagent/lint";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildTitleCard,
  escapeHtml,
  minimumHoldSec,
  ProjectError,
  writeProject,
} from "../src/index.js";

const text = (value: string | Uint8Array | undefined): string =>
  typeof value === "string" ? value : new TextDecoder().decode(value);

describe("title card", () => {
  it("produces a root, one scene, the motion runtime and two fonts", () => {
    const { files } = buildTitleCard({ title: "Acme", tagline: "Hello there" });
    expect([...files.keys()].sort()).toEqual([
      "assets/fonts/bricolage-grotesque-700.woff2",
      "assets/fonts/inter-500.woff2",
      "assets/ma-motion.js",
      "compositions/title.html",
      "index.html",
    ]);
  });

  it("registers a timeline for the root and the scene under literal ids", () => {
    const { files } = buildTitleCard({ title: "Acme" });
    expect(text(files.get("index.html"))).toContain('window.__timelines["main"]');
    expect(text(files.get("compositions/title.html"))).toContain(
      'window.__timelines["main-title"]',
    );
  });

  it("passes our own linter with no findings, so the product obeys its rules", () => {
    const { files } = buildTitleCard({ title: "Acme", tagline: "Hello there" });
    const sources: Record<string, string> = {};
    for (const [path, content] of files) {
      if (path.endsWith(".html")) sources[path] = text(content);
    }
    expect(lintSources(sources).findings).toEqual([]);
  });

  it("is deterministic: the same parameters give byte identical files", () => {
    const a = buildTitleCard({ title: "Acme", tagline: "x" }).files;
    const b = buildTitleCard({ title: "Acme", tagline: "x" }).files;
    expect([...a.keys()]).toEqual([...b.keys()]);
    for (const [path, content] of a) expect(text(content)).toBe(text(b.get(path)));
  });

  it("escapes title and tagline", () => {
    const { files } = buildTitleCard({ title: '<img src=x onerror="a">', tagline: "a & b" });
    const html = text(files.get("compositions/title.html"));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("a &amp; b");
  });

  it("uses the given canvas size, fps and duration", () => {
    const { files, width, height, fps, durationSec } = buildTitleCard({
      title: "Acme",
      width: 1080,
      height: 1920,
      fps: 24,
      durationSec: 6,
    });
    expect({ width, height, fps, durationSec }).toEqual({
      width: 1080,
      height: 1920,
      fps: 24,
      durationSec: 6,
    });
    const index = text(files.get("index.html"));
    expect(index).toContain('data-width="1080"');
    expect(index).toContain('data-height="1920"');
    expect(index).toContain('data-fps="24"');
    expect(index).toContain('data-duration="6"');
  });

  it("rejects an empty title and a duration too short to read", () => {
    expect(() => buildTitleCard({ title: "  " })).toThrow(/needs a title/);
    expect(() => buildTitleCard({ title: "Acme", durationSec: 2 })).toThrow(/at least/);
  });

  it("lets the supporting line sit still long enough to read twice (quality bar)", () => {
    const tagline = "Animated video from a prompt";
    const plan = buildTitleCard({ title: "Acme", tagline });
    const words = tagline.split(" ").length;
    expect(plan.durationSec - plan.textSettledAtSec).toBeGreaterThanOrEqual(minimumHoldSec(words));
  });

  it("computes the reading hold: two reads at 3.3 words per second, never under 1.5 seconds", () => {
    expect(minimumHoldSec(1)).toBe(0.8);
    expect(minimumHoldSec(2)).toBe(1.5);
    expect(minimumHoldSec(5)).toBeCloseTo(3.03, 2);
    expect(minimumHoldSec(10)).toBeCloseTo(6.06, 2);
  });

  it("bundles real woff2 fonts and the runtime", () => {
    const { files } = buildTitleCard({ title: "Acme" });
    for (const path of [
      "assets/fonts/bricolage-grotesque-700.woff2",
      "assets/fonts/inter-500.woff2",
    ]) {
      const bytes = files.get(path) as Uint8Array;
      expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("wOF2");
    }
    expect(text(files.get("assets/ma-motion.js"))).toContain("MA");
  });
});

describe("writeProject", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("writes nested files", async () => {
    dir = await mkdtemp(join(tmpdir(), "ma-scenes-"));
    const written = await writeProject(dir, new Map([["a/b/c.txt", "hello"]]));
    expect(written).toEqual(["a/b/c.txt"]);
    expect(await readFile(join(dir, "a/b/c.txt"), "utf8")).toBe("hello");
  });

  it("refuses paths that escape the project folder", async () => {
    dir = await mkdtemp(join(tmpdir(), "ma-scenes-"));
    await expect(writeProject(dir, new Map([["../evil.txt", "x"]]))).rejects.toThrow(ProjectError);
  });
});

describe("escapeHtml", () => {
  it("escapes the five dangerous characters", () => {
    expect(escapeHtml(`<a href="x" t='y'>&`)).toBe(
      "&lt;a href=&quot;x&quot; t=&#39;y&#39;&gt;&amp;",
    );
  });
});

import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseVideo, type VideoJson } from "@marketingagent/schema";
import { afterAll, describe, expect, it } from "vitest";
import {
  applyPatch,
  diffJson,
  diffVersions,
  EDIT_ENTRIES,
  EditError,
  makeEditContext,
  normalize,
  planEdit,
  readIndex,
  restoreVersion,
  runGuard,
  sceneHashes,
  splitRequest,
  syncVersions,
  understand,
} from "../src/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function load(name: string): { video: VideoJson; read: (p: string) => Uint8Array } {
  const dir = join(root, "examples", name);
  const parsed = parseVideo(JSON.parse(readFileSync(join(dir, "video.json"), "utf8")));
  if (!parsed.ok) throw new Error(`${name}: ${parsed.issues[0]?.message}`);
  return { video: parsed.video, read: (p) => readFileSync(join(dir, p)) };
}

// Four real films: templates with voice, hand built layers with voice, silent layers, silent short
const FIXTURES = [
  "streakly-launch",
  "launch-30s",
  "budget-launch-saas",
  "hello",
  "vertical-short-flagship",
].map((name) => ({ name, ...load(name) }));

function plan(fixture: { video: VideoJson; read: (p: string) => Uint8Array }, request: string) {
  return planEdit(fixture.video, request, {
    readAsset: fixture.read,
    context: (v) => makeEditContext(v, { readAsset: fixture.read }),
    hashes: (v, aspect) => sceneHashes(v, aspect, fixture.read),
  });
}

// a film that already carries style overrides, for the edits that undo or carry them
const styled = (() => {
  const base = FIXTURES[0] as (typeof FIXTURES)[number];
  return {
    name: "streakly-styled",
    read: base.read,
    video: plan(base, "make it punchier and make the text bigger").video,
  };
})();
const ALL_FIXTURES = [...FIXTURES, styled];

describe("patches", () => {
  const a = {
    x: 1,
    nested: { list: [1, 2, 3], keep: "same" },
    gone: true,
    scenes: [
      { id: "a", n: 1 },
      { id: "b", n: 2 },
    ],
  };
  const b = {
    x: 2,
    nested: { list: [1, 2, 4], keep: "same" },
    added: { y: 1 },
    scenes: [
      { id: "a", n: 1 },
      { id: "b", n: 3 },
    ],
  };

  it("round trips: the patch from a to b applied to a gives b", () => {
    const ops = diffJson(a, b);
    expect(applyPatch(a, ops)).toEqual(b);
    expect(ops.map((o) => `${o.op} ${o.path}`)).toEqual(
      expect.arrayContaining(["replace /x", "remove /gone", "add /added", "replace /scenes/1/n"]),
    );
  });

  it("is empty for equal documents and does not touch its input", () => {
    expect(diffJson(a, structuredClone(a))).toEqual([]);
    const copy = structuredClone(a);
    applyPatch(a, diffJson(a, b));
    expect(a).toEqual(copy);
  });

  it("replaces a list of scenes whose ids changed, and still round trips", () => {
    const c = { scenes: [{ id: "b" }, { id: "a" }, { id: "c" }] };
    const d = { scenes: [{ id: "a" }, { id: "b" }] };
    expect(applyPatch(c, diffJson(c, d))).toEqual(d);
  });

  it("escapes slashes in keys", () => {
    const x = { "a/b": 1 };
    const y = { "a/b": 2 };
    expect(diffJson(x, y)[0]?.path).toBe("/a~1b");
    expect(applyPatch(x, diffJson(x, y))).toEqual(y);
  });
});

describe("versions", () => {
  const dirs: string[] = [];
  const project = () => {
    const dir = mkdtempSync(join(tmpdir(), "ma-versions-"));
    dirs.push(dir);
    copyFileSync(join(root, "examples/hello/video.json"), join(dir, "video.json"));
    return dir;
  };
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });

  it("records the first version, then one per change, and none when nothing changed", () => {
    const dir = project();
    expect(syncVersions(dir)).toEqual({ version: 1, created: true });
    expect(syncVersions(dir)).toEqual({ version: 1, created: false });
    const video = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    video.meta.seed = 99;
    writeFileSync(join(dir, "video.json"), JSON.stringify(video));
    expect(syncVersions(dir)).toEqual({ version: 2, created: true });
    const index = readIndex(dir);
    expect(index?.head).toBe(2);
    expect(index?.versions[1]?.ops).toEqual([{ op: "replace", path: "/meta/seed", value: 99 }]);
    expect(index?.versions[1]?.label).toBe("changed meta");
    expect(existsSync(join(dir, ".marketingagent/versions/v0002.json"))).toBe(true);
  });

  it("restores an old version as a new one and keeps unsaved changes", () => {
    const dir = project();
    syncVersions(dir);
    const video = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    video.meta.seed = 5;
    writeFileSync(join(dir, "video.json"), JSON.stringify(video));
    syncVersions(dir, { label: "seed five", source: "edit", request: "try another take" });
    video.meta.seed = 6;
    writeFileSync(join(dir, "video.json"), JSON.stringify(video));
    const result = restoreVersion(dir, 1);
    expect(result).toEqual({ restored: 1, version: 4, savedBefore: 3 });
    expect(JSON.parse(readFileSync(join(dir, "video.json"), "utf8")).meta.seed).toBe(7);
    const index = readIndex(dir);
    expect(index?.versions.map((v) => v.source)).toEqual(["init", "edit", "manual", "restore"]);
    expect(index?.versions[1]?.request).toBe("try another take");
  });

  it("diffs two versions into fields and scenes", () => {
    const dir = project();
    syncVersions(dir);
    const video = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    video.scenes[0].duration = 4;
    video.scenes.splice(2, 1);
    writeFileSync(join(dir, "video.json"), JSON.stringify(video));
    syncVersions(dir);
    const diff = diffVersions(dir, 1, 2);
    expect(diff.equal).toBe(true);
    expect(diff.scenes.changed).toEqual(["say"]);
    expect(diff.scenes.removed.length).toBe(1);
    expect(diff.summary.join(" ")).toContain("scene say");
  });

  it("refuses an unknown version", () => {
    const dir = project();
    syncVersions(dir);
    expect(() => restoreVersion(dir, 9)).toThrow(/no version 9/);
  });
});

describe("understanding a request", () => {
  it("tidies words and splits at connectors, never inside quotes", () => {
    expect(normalize("  Please, make it PUNCHIER!  ")).toBe("make it punchier");
    expect(splitRequest("switch to Retro Synthwave and make it vertical")).toEqual([
      "switch to Retro Synthwave",
      "make it vertical",
    ]);
    expect(splitRequest('new CTA "Try it free and fast", then louder voice')).toEqual([
      'new CTA "Try it free and fast"',
      "louder voice",
    ]);
  });

  it("has a lot of entries, each with an id, examples and a unique name", () => {
    expect(EDIT_ENTRIES.length).toBeGreaterThanOrEqual(45);
    const ids = EDIT_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EDIT_ENTRIES) {
      expect(e.examples.length, e.id).toBeGreaterThan(0);
      expect(e.does.length, e.id).toBeGreaterThan(20);
      expect(e.does, e.id).not.toContain("\u2014");
    }
  });

  it("says what it could not do and what is close", () => {
    const f = FIXTURES[0] as (typeof FIXTURES)[number];
    const ctx = makeEditContext(f.video, { readAsset: f.read });
    try {
      understand("make it taste like purple", f.video, ctx);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EditError);
      expect((error as EditError).code).toBe("no-match");
    }
  });
});

describe("every vocabulary entry", () => {
  const cases = EDIT_ENTRIES.flatMap((entry) =>
    (entry.tryOn ?? entry.examples).map((request) => [entry.id, request] as const),
  );

  it.each(cases)(
    '%s: "%s" works, stays valid and keeps the change guard',
    (id, request) => {
      const refusals: string[] = [];
      for (const fixture of ALL_FIXTURES) {
        try {
          const result = plan(fixture, request);
          // routed to the entry it is an example of
          expect(result.steps[0]?.entry, `${request} on ${fixture.name}`).toBe(id);
          expect(parseVideo(result.video).ok).toBe(true);
          expect(result.ops.length).toBeGreaterThan(0);
          expect(result.guard.violations).toEqual([]);
          // the patch applied to the original gives the result
          expect(applyPatch(fixture.video, result.ops)).toEqual(result.video);
          if (result.guard.allowed !== "all") {
            // a narrow edit leaves most of the film's pictures alone
            for (const scene of result.guard.changed) expect(result.guard.allowed).toContain(scene);
          }
          return;
        } catch (error) {
          if (error instanceof EditError && error.code === "refused") {
            refusals.push(`${fixture.name}: ${error.message}`);
            continue;
          }
          throw error;
        }
      }
      expect.fail(`"${request}" was refused by every fixture:\n${refusals.join("\n")}`);
    },
    120_000,
  );
});

describe("the change guard", () => {
  const streakly = FIXTURES[0] as (typeof FIXTURES)[number];
  const launch = FIXTURES[1] as (typeof FIXTURES)[number];

  it("keeps every scene's hash for edits that only touch sound", () => {
    for (const request of [
      "louder voice",
      "change the music mood to lo-fi",
      "more sound effects",
      "captions at the top",
    ]) {
      const r = plan(launch, request);
      expect(r.guard.changed, request).toEqual([]);
      expect(r.guard.unchanged.length, request).toBe(launch.video.scenes.length);
    }
  });

  it("changes only the closing scene for a new CTA", () => {
    const r = plan(streakly, 'new CTA "Start free today"');
    expect(r.guard.changed).toEqual(["cta"]);
    expect(r.guard.unchanged).toHaveLength(streakly.video.scenes.length - 1);
    const cta = r.video.scenes.find((s) => s.id === "cta");
    expect(JSON.stringify(cta?.params)).toContain("Start free today");
  });

  it("changes only the named scene when one scene's length changes", () => {
    const r = plan(launch, "give the close 1.5 more seconds");
    expect(r.guard.changed).toEqual(["close"]);
  });

  it("stops a plan that changes a scene it did not name", () => {
    const sneaky = structuredClone(launch.video);
    const last = sneaky.scenes[sneaky.scenes.length - 1];
    if (!last) throw new Error("fixture has no scenes");
    last.duration = 9;
    const report = runGuard(launch.video, sneaky, [], (v, a) => sceneHashes(v, a, launch.read));
    expect(report.violations.map((v) => v.scene)).toEqual([last.id]);
    expect(report.violations[0]?.reason).toMatch(/edited but the request did not name it/);
    expect(
      runGuard(launch.video, sneaky, [last.id], (v, a) => sceneHashes(v, a, launch.read))
        .violations,
    ).toEqual([]);
  });

  it("flags a scene whose own settings did not change but whose picture did", () => {
    const moved = structuredClone(launch.video);
    moved.style = { ...moved.style, overrides: { colors: { accent: "#ff0000" } } };
    const report = runGuard(launch.video, moved, [], (v, a) => sceneHashes(v, a, launch.read));
    expect(report.violations.length).toBeGreaterThan(0);
    expect(report.violations[0]?.reason).toMatch(/picture changed/);
  });
});

describe("requests together", () => {
  const streakly = FIXTURES[0] as (typeof FIXTURES)[number];

  it("switch to Retro Synthwave and make it vertical", () => {
    const r = plan(streakly, "switch to Retro Synthwave and make it vertical");
    expect(r.steps.map((s) => s.entry)).toEqual(["switch-pack", "vertical"]);
    expect(r.video.style.pack).toBe("retro-synthwave");
    expect(r.video.meta.aspects).toEqual(["9:16"]);
    expect(r.video.meta.size).toEqual({ width: 1080, height: 1920 });
  });

  it("carries an earlier pace through a pack switch as a ratio", () => {
    const punchy = plan(streakly, "make it punchier");
    const carried = planEdit(punchy.video, "switch to Retro Synthwave", {
      readAsset: streakly.read,
      context: (v) => makeEditContext(v, { readAsset: streakly.read }),
      hashes: (v, a) => sceneHashes(v, a, streakly.read),
    });
    const pack = makeEditContext(carried.video, { readAsset: streakly.read });
    const base = pack.styleOf({ ...carried.video, style: { pack: "retro-synthwave" } });
    const ratio =
      (carried.video.style.overrides?.motion?.duration?.base ?? 0) / base.motion.duration.base;
    expect(ratio).toBeCloseTo(0.8, 1);
  });

  it("refuses an edit that would change nothing", () => {
    const once = plan(streakly, "remove the music");
    const again = () =>
      planEdit(once.video, "remove the music", {
        readAsset: streakly.read,
        context: (v) => makeEditContext(v, { readAsset: streakly.read }),
        hashes: (v, a) => sceneHashes(v, a, streakly.read),
      });
    expect(again).toThrow(EditError);
  });
});

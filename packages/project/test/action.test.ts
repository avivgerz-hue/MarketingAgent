import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileFilm, hasErrors } from "@marketingagent/compiler";
import { parseVideo } from "@marketingagent/schema";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  ACTION_FILE,
  actionWorkflow,
  badgeSvg,
  initAction,
  initProject,
  ProjectError,
  setEndCard,
  writeBadge,
} from "../src/index.js";

const dirs: string[] = [];
function temp(): string {
  const d = mkdtempSync(join(tmpdir(), "ma-action-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("the release workflow", () => {
  const wf = parse(actionWorkflow({})) as {
    on: { push: { tags: string[] } };
    permissions: Record<string, string>;
    jobs: {
      film: { steps: { uses?: string; run?: string; if?: string; env?: Record<string, string> }[] };
    };
  };

  it("runs on release tags and can be started by hand", () => {
    expect(wf.on.push.tags).toEqual(["v*"]);
    expect(Object.keys(wf.on)).toContain("workflow_dispatch");
  });

  it("asks for nothing but the right to attach a file to a release", () => {
    expect(wf.permissions).toEqual({ contents: "write" });
  });

  it("reads no secrets: the only credential is the run's own token", () => {
    const text = actionWorkflow({});
    expect(text).not.toMatch(/secrets\./);
    expect(text.match(/\$\{\{[^}]*\}\}/g)).toEqual(["${{ github.token }}"]);
  });

  it("uses pinned major versions of its actions and makes both films", () => {
    const uses = wf.jobs.film.steps.map((s) => s.uses).filter(Boolean);
    expect(uses).toEqual([
      "actions/checkout@v4",
      "actions/setup-node@v4",
      "actions/upload-artifact@v4",
    ]);
    const run = wf.jobs.film.steps.map((s) => s.run ?? "").join("\n");
    expect(run).toContain("repo . --dir");
    expect(run).toContain("--aspect 16:9");
    expect(run).toContain("--aspect 9:16");
    expect(run).toContain("--no-voice");
  });

  it("only attaches to a release when it was started by a tag", () => {
    const attach = wf.jobs.film.steps.find((s) => s.run?.includes("gh release upload"));
    expect(attach?.if).toBe("startsWith(github.ref, 'refs/tags/')");
  });

  it("takes the version, the length and the credit card as options", () => {
    const text = actionWorkflow({ ref: "v0.9.0", length: 45, madeWith: false });
    expect(text).toContain("MA_REF: v0.9.0");
    expect(text).toContain("--length 45");
    expect(text).toContain("--no-made-with");
  });

  it("writes the file once and needs --force to replace it", async () => {
    const dir = temp();
    const first = await initAction({ dir });
    expect(first).toMatchObject({ file: ACTION_FILE, created: true });
    expect(existsSync(join(dir, ACTION_FILE))).toBe(true);
    await expect(initAction({ dir })).rejects.toThrow(ProjectError);
    const again = await initAction({ dir, force: true, ref: "v1.0.0" });
    expect(again.created).toBe(false);
    expect(readFileSync(join(dir, ACTION_FILE), "utf8")).toContain("MA_REF: v1.0.0");
  });
});

describe("the badge and the credit card", () => {
  it("is a static SVG with its own text and no outside address", () => {
    const svg = badgeSvg();
    expect(svg).toContain("<title>made with MarketingAgent</title>");
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    expect(svg).not.toMatch(/<script|<image|href=/);
  });

  it("gives the Markdown and HTML to paste, with a path from the README", async () => {
    const dir = temp();
    const out = await writeBadge(join(dir, "docs", "made-with.svg"), dir);
    expect(out.markdown).toBe(
      "[![Made with MarketingAgent](docs/made-with.svg)](https://github.com/avivgerz-hue/MarketingAgent)",
    );
    expect(readFileSync(out.svg, "utf8")).toContain("<svg");
  });

  it("adds the credit card at the end, once, and takes it out again", async () => {
    const dir = join(temp(), "p");
    await initProject("Client film", dir);
    const before = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    const added = await setEndCard(dir, true);
    expect(added.changed).toBe(true);
    expect((await setEndCard(dir, true)).changed).toBe(false);
    const raw = JSON.parse(readFileSync(join(dir, "video.json"), "utf8"));
    expect(raw.scenes.at(-1)).toMatchObject({ id: "made-with", template: "made-with" });
    const parsed = parseVideo(raw);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
    const film = compileFilm({
      video: parsed.video,
      aspect: "16:9",
      shortSide: 360,
      fps: 15,
      readAsset: (p) => readFileSync(join(dir, p)),
    });
    expect(hasErrors(film.diagnostics)).toBe(false);
    expect((await setEndCard(dir, false)).changed).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, "video.json"), "utf8"))).toEqual(before);
  });

  it("is off by default: a new project has no credit", async () => {
    const dir = join(temp(), "p");
    await initProject("Client film", dir);
    expect(readFileSync(join(dir, "video.json"), "utf8")).not.toContain("made-with");
  });

  it("says when there is no project", async () => {
    await expect(setEndCard(temp(), true)).rejects.toThrow(/no video.json/);
    writeFileSync(join(temp(), "x"), "");
  });
});

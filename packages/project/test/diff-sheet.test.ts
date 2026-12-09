import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderEngine, Runner, RunResult } from "@marketingagent/engine";
import { afterAll, describe, expect, it } from "vitest";
import { applyPatch, initProject, loadProject, renderDiffSheet } from "../src/index.js";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("renderDiffSheet", () => {
  it("keeps the left pictures when the right side renders into the same work folder", async () => {
    const dir = join(mkdtempSync(join(tmpdir(), "ma-diffsheet-")), "p");
    dirs.push(dir);
    await initProject("Diff film", dir);
    const project = await loadProject(dir);
    const to = applyPatch(project.video, [
      { op: "replace", path: "/style/pack", value: "retro-synthwave" },
    ]);

    // each render call writes frames whose bytes name the call, so the sheet's inputs show which side they came from
    let calls = 0;
    const engine = {
      id: "fake",
      name: "fake",
      lint: async () => ({
        engine: "fake",
        ok: true,
        errorCount: 0,
        warningCount: 0,
        findings: [],
      }),
      renderFrames: async (_dir: string, o: { outDir: string; endSec?: number; fps?: number }) => {
        calls += 1;
        mkdirSync(o.outDir, { recursive: true });
        const count = Math.ceil((o.endSec ?? 1) * (o.fps ?? 15));
        for (let i = 1; i <= count; i++)
          writeFileSync(join(o.outDir, `frame_${String(i).padStart(6, "0")}.png`), `call-${calls}`);
        return {
          dir: o.outDir,
          pattern: "frame_%06d.png",
          firstIndex: 1,
          frameCount: count,
          wallMs: 0,
          engineVersion: "fake",
        };
      },
    } as unknown as RenderEngine;

    const seen: string[] = [];
    const runner: Runner = async (command, args) => {
      args.forEach((a, i) => {
        if (args[i - 1] === "-i") seen.push(readFileSync(a, "utf8"));
      });
      return {
        command,
        args,
        code: 0,
        signal: null,
        stdout: "",
        stderr: "",
        durationMs: 0,
      } as RunResult;
    };

    const result = await renderDiffSheet(
      project,
      { engine, runner },
      { from: project.video, to, labels: ["v1", "v2"], output: join(dir, "diff.png") },
    );
    expect(calls).toBe(2);
    expect(result.rows.length).toBeGreaterThan(0);
    // tiles alternate left, right: the left ones come from the first render, the right ones from the second
    expect(seen.length).toBe(result.rows.length * 2);
    for (const [i, content] of seen.entries())
      expect(content, `tile ${i}`).toBe(i % 2 === 0 ? "call-1" : "call-2");
  });
});

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HyperFramesEngine, run } from "@marketingagent/engine";
import { critiqueFilm, loadProject } from "@marketingagent/project";
import { afterAll, describe, expect, it } from "vitest";

/**
 * The bad film museum. Every film in evals/bad is wrong in one specific way, and the critique has
 * to say so: the right rule, the right scene, the element when there is one, the frame, and a
 * fix. A message that does not name them is as bad as one that is missing.
 */

const root = fileURLToPath(new URL("../bad/", import.meta.url));
const only = process.env.MUSEUM_ONLY?.split(",");
const cases = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, d.name, "case.json")))
  .map((d) => d.name)
  .filter((id) => !only || only.includes(id));

interface Expectation {
  rule: string;
  severity: "error" | "warning";
  scene: string;
  layer?: string;
}
interface Case {
  id: string;
  stage: "plan" | "pixels" | "audio";
  aspect: "16:9" | "9:16" | "1:1";
  platforms?: string[];
  setupArgs?: string[];
  expect: Expectation[];
}

const temp: string[] = [];
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

describe("the bad film museum", () => {
  it("has at least 25 films", () => {
    expect(
      readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).length,
    ).toBeGreaterThanOrEqual(25);
  });

  for (const id of cases) {
    const spec = JSON.parse(readFileSync(join(root, id, "case.json"), "utf8")) as Case;
    // Chrome on macOS renders an image gradient with its own dithering, so the banding rule has nothing
    // to find in this one picture there. The rule is covered by unit tests on synthetic frames.
    const platformSkip = id === "banding" && process.platform === "darwin";
    it.skipIf(platformSkip)(
      `${id} fails with a specific, fixable message`,
      async () => {
        const dir = mkdtempSync(join(tmpdir(), `museum-${id}-`));
        temp.push(dir);
        cpSync(join(root, id), dir, { recursive: true });
        if (existsSync(join(dir, "setup.mjs"))) {
          const made = spawnSync("node", [join(dir, "setup.mjs"), dir, ...(spec.setupArgs ?? [])], {
            encoding: "utf8",
          });
          expect(made.status, made.stderr).toBe(0);
        }
        const project = await loadProject(dir);
        const result = await critiqueFilm(
          project,
          { engine: new HyperFramesEngine(), runner: run },
          {
            aspect: spec.aspect,
            render: spec.stage === "pixels",
            images: false,
            platforms: spec.platforms ?? [],
            outDir: join(dir, "critique"),
          },
        );
        for (const want of spec.expect) {
          const hits = result.findings.filter((f) => f.rule === want.rule);
          const hit =
            hits.find((f) => f.scene === want.scene && (!want.layer || f.layer === want.layer)) ??
            hits[0];
          expect(
            hit,
            `${id}: expected a ${want.rule} finding. Found: ${result.findings.map((f) => `${f.rule}(${f.scene}/${f.layer ?? ""})`).join(", ") || "nothing"}`,
          ).toBeDefined();
          if (!hit) continue;
          expect(hit.severity, `${id}: ${want.rule} severity`).toBe(want.severity);
          expect(hit.scene, `${id}: ${want.rule} scene`).toBe(want.scene);
          if (want.layer) expect(hit.layer, `${id}: ${want.rule} layer`).toBe(want.layer);
          expect(hit.message, `${id}: the message names the scene`).toContain(want.scene);
          expect(typeof hit.frame, `${id}: ${want.rule} gives a frame`).toBe("number");
          expect(hit.fix.length, `${id}: ${want.rule} says how to fix it`).toBeGreaterThan(15);
          expect(hit.message).not.toMatch(/undefined|NaN/);
          if (want.severity === "error")
            expect(result.pass, `${id}: an error fails the film`).toBe(false);
        }
      },
      240_000,
    );
  }
});

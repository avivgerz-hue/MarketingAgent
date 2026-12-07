#!/usr/bin/env node
/**
 * Runs the reference film in every style pack through `critique` (with its pictures) and prints
 * the measurements the style review is scored from. Output goes to /tmp/ma-rescore/<pack>/.
 *
 *   node scripts/rescore-packs.mjs [--only swiss-minimal,cinematic-dark]
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HyperFramesEngine, run } from "@marketingagent/engine";
import { critiqueFilm, loadProject } from "@marketingagent/project";
import { listStylePacks } from "@marketingagent/scenes";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.split(",") : undefined;
const services = { engine: new HyperFramesEngine(), runner: run };
const base = join(process.env.MA_RESCORE_DIR ?? tmpdir(), "ma-rescore");
const rows = [];
for (const pack of listStylePacks().filter((p) => !only || only.includes(p))) {
  const dir = join(base, pack);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const video = JSON.parse(readFileSync(join(root, "styles", "reference", "video.json"), "utf8"));
  video.style = { pack };
  video.meta.id = `reference-${pack}`;
  video.meta.genre = "product-launch";
  writeFileSync(join(dir, "video.json"), JSON.stringify(video, null, 2));
  const project = await loadProject(dir);
  const result = await critiqueFilm(project, services, {
    aspect: "16:9",
    outDir: join(dir, "critique"),
  });
  const m = result.metrics;
  rows.push({
    pack,
    score: result.maScore,
    errors: result.summary.errors,
    warnings: result.summary.warnings,
    contrast: m.minContrast,
    linear: m.linearShare,
    simul: m.maxSimultaneous,
    peak: `${m.peakConcurrent}/${m.concurrentLimit}`,
    energy: m.energyDistance,
  });
  console.log(
    `${pack.padEnd(20)} score ${result.maScore}  ${result.summary.errors} errors  ${result.summary.warnings} warnings  contrast ${m.minContrast}  linear ${m.linearShare}  peak ${m.peakConcurrent}/${m.concurrentLimit}`,
  );
  for (const f of result.findings)
    console.log(
      `    ${f.severity[0]} ${f.rule} ${f.scene ?? ""}/${f.layer ?? ""}: ${f.message.slice(0, 170)}`,
    );
}
writeFileSync(join(base, "summary.json"), JSON.stringify(rows, null, 1));

#!/usr/bin/env node
/**
 * The eval suite. For each brief it builds a film, checks it, scores and renders it, measures it
 * with the critique, and computes the MA Score from objective numbers only. Then it compares with
 * evals/baseline.json and fails when anything got worse beyond the documented tolerance.
 *
 *   pnpm eval                      the quick subset (8 briefs)
 *   pnpm eval --subset full        all 48 briefs
 *   pnpm eval --only a,b           named briefs
 *   pnpm eval:accept               raise the baseline to this run (never lowers a score)
 *   node evals/run.mjs --accept-new [--only ids]   record briefs that are not in the baseline yet, change nothing else
 *   node evals/run.mjs --accept --reuse-latest   accept the last run in evals/results/latest.json without rerunning
 *
 * See evals/README.md for the score and its weights.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { maScore, SCORE_WEIGHTS, subscores, TOLERANCES } from "@marketingagent/critique";
import { HyperFramesEngine, run } from "@marketingagent/engine";
import {
  buildMix,
  buildMusic,
  buildSfx,
  critiqueFilm,
  lintFilmWords,
  loadProject,
  snapCuts,
} from "@marketingagent/project";
import { buildVideo } from "./lib/build.mjs";
import { compareRun } from "./lib/ratchet.mjs";
import { buildFromSource } from "./lib/source.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const subset = option("subset") ?? "quick";
if (!["quick", "full"].includes(subset)) {
  console.error('--subset must be "quick" or "full".');
  process.exit(2);
}
const only = option("only")?.split(",");
const accept = flag("accept");
// adds briefs that have no baseline entry yet and changes nothing else, so new briefs can be recorded while old ones are being fixed
const acceptNew = flag("accept-new");
const noAudio = flag("no-audio");
const keep = flag("keep");
const reuse = flag("reuse-latest");
// The pipeline as it was before M8 (older composer, classic effects, the old builder's copy): for
// before and after numbers on the same machine. Never accepted into the baseline.
const legacy = process.env.MA_EVAL_LEGACY === "1";
if (legacy && accept) {
  console.error("A legacy run cannot be accepted into the baseline.");
  process.exit(2);
}
const baselineFile = join(root, "baseline.json");
const resultsDir = join(root, "results");

const briefs = readdirSync(join(root, "briefs"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(root, "briefs", f), "utf8")))
  .filter((b) => (only ? only.includes(b.id) : subset === "full" || b.quick));
if (briefs.length === 0) {
  console.error("No briefs matched.");
  process.exit(2);
}

const services = { engine: new HyperFramesEngine(), runner: run };
const work = join(process.env.MA_EVAL_DIR ?? tmpdir(), "ma-eval");
mkdirSync(work, { recursive: true });

/** The properties the brief asked for, checked against the finished film's motion data. */
function checkExpectations(brief, critique, motion) {
  const failures = [];
  const d = critique.metrics.duration;
  const [lo, hi] = brief.expect.durationSec;
  if (d < lo || d > hi) failures.push(`duration ${d} s is outside ${lo} to ${hi} s`);
  if (critique.aspect !== brief.expect.aspect)
    failures.push(`aspect ${critique.aspect}, wanted ${brief.expect.aspect}`);
  const layers = motion.scenes.flatMap((s) => s.layers);
  for (const need of brief.expect.mustHave) {
    const ok =
      need === "hook"
        ? motion.scenes[0]?.layers.some(
            (l) => l.readWords > 0 && l.animations.some((a) => a.slot === "in" && a.finish <= 3),
          )
        : need === "cta"
          ? !critique.findings.some((f) => f.rule === "missing-cta") &&
            motion.scenes
              .slice(-2)
              .flatMap((s) => s.layers)
              .some(
                (l) =>
                  l.text &&
                  /\b(try|start|get|follow|download|join|visit|free)\b|\.\w{2,4}\b|@/i.test(
                    l.text.value,
                  ),
              )
          : layers.some((l) => l.component === need);
    if (!ok) failures.push(`missing ${need}`);
  }
  return failures;
}

async function runBrief(brief) {
  const started = Date.now();
  const dir = join(work, brief.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const video = brief.source
    ? await buildFromSource(brief, dir)
    : buildVideo(brief, undefined, { legacy });
  writeFileSync(join(dir, "video.json"), `${JSON.stringify(video, null, 2)}\n`);
  let project = await loadProject(dir);
  const stages = {};
  const timed = async (name, fn) => {
    const t = Date.now();
    const result = await fn();
    stages[name] = Math.round(Date.now() - t);
    return result;
  };
  if (video.audio && !noAudio) {
    const music = await timed("music", () => buildMusic(project, services, { legacy }));
    project = music.project;
    // Every genre benefits from cuts that sit on the music's beats; a genre that cuts on the beat
    // is simply held to it harder by the critique.
    const snapped = await timed("snap", () => snapCuts(project, 0.3, true));
    project = snapped.project;
    await timed("sfx", () => buildSfx(project, services, { mode: legacy ? "classic" : "auto" }));
    await timed("mix", () => buildMix(project, services, { legacy }));
    project = await loadProject(dir);
  }
  const critique = await timed("critique", () =>
    critiqueFilm(project, services, {
      aspect: brief.aspect,
      images: false,
      mode: "animatic",
      outDir: join(dir, "critique"),
    }),
  );
  const motion = JSON.parse(readFileSync(join(dir, "critique", "motion.json"), "utf8"));
  const expectFailures = checkExpectations(brief, critique, motion);
  const metrics = { ...critique.metrics };
  delete metrics.audio;
  for (const k of ["duration", "scenes", "minContrastLayer", "stillSeconds", "peakAttention"])
    delete metrics[k];
  const score = maScore({
    ...metrics,
    checkErrors: metrics.checkErrors + expectFailures.length * 0,
  }).score;
  // what a viewer feels: the words and the pace (from the film), the sound (from the mix)
  const words = (() => {
    try {
      return lintFilmWords(project, brief.aspect, []);
    } catch {
      return { copy: [], pacing: [], firstTextAt: null };
    }
  })();
  const feel = subscores({
    firstTextAt: words.firstTextAt,
    copy: words.copy,
    pacing: words.pacing,
    findings: critique.findings,
    readingMargin: metrics.readingMargin,
    cutOnBeatMs: metrics.cutOnBeatMs,
    energyDistance: metrics.energyDistance,
    lufsOff: metrics.lufsOff,
    truePeakDb: metrics.truePeakDb,
    deep: critique.audioDeep,
    silentGaps: critique.metrics.audio?.silentGaps?.length ?? 0,
  });
  const findings = {};
  for (const f of critique.findings)
    findings[`${f.rule}:${f.severity}`] = (findings[`${f.rule}:${f.severity}`] ?? 0) + 1;
  const entry = {
    score,
    subscores: feel,
    metrics,
    expectFailures: expectFailures.length,
    ...(expectFailures.length ? { expectNotes: expectFailures } : {}),
    findings,
    durationSec: critique.metrics.duration,
  };
  if (!keep) rmSync(dir, { recursive: true, force: true });
  return { entry, secs: (Date.now() - started) / 1000, stages };
}

const latestFile = join(resultsDir, legacy ? "latest-legacy.json" : "latest.json");
const current = {};
const t0 = Date.now();
if (reuse) {
  if (!existsSync(latestFile)) {
    console.error("--reuse-latest needs evals/results/latest.json from an earlier run.");
    process.exit(2);
  }
  const earlier = JSON.parse(readFileSync(latestFile, "utf8"));
  for (const brief of briefs) {
    if (earlier.results[brief.id]) current[brief.id] = earlier.results[brief.id];
  }
}
for (const brief of reuse ? [] : briefs) {
  process.stdout.write(`${brief.id.padEnd(34)}`);
  try {
    const { entry, secs } = await runBrief(brief);
    current[brief.id] = entry;
    const e = entry.metrics;
    console.log(
      `score ${String(entry.score).padStart(5)}  hook ${String(entry.subscores.hook).padStart(5)} message ${String(entry.subscores.message).padStart(5)} rhythm ${String(entry.subscores.rhythm).padStart(5)} sound ${String(entry.subscores.sound).padStart(5)}  errors ${e.lintErrors + e.checkErrors}  warnings ${e.lintWarnings + e.checkWarnings}  ${secs.toFixed(0)} s${entry.expectFailures ? `  EXPECT: ${entry.expectNotes.join("; ")}` : ""}`,
    );
  } catch (error) {
    console.log("FAILED");
    console.error(`  ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exitCode = 1;
  }
}
const totalSec = Math.round((Date.now() - t0) / 1000);
mkdirSync(resultsDir, { recursive: true });
const summary = {
  version: 1,
  subset,
  briefs: Object.keys(current).length,
  seconds: totalSec,
  weights: SCORE_WEIGHTS,
  results: current,
};
if (!reuse) writeFileSync(latestFile, `${JSON.stringify(summary, null, 1)}\n`);
const scores = Object.values(current).map((e) => e.score);
console.log(
  `\n${scores.length} briefs in ${totalSec} s. Mean MA Score ${(scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length)).toFixed(1)}.`,
);

const mean = (key) =>
  (
    Object.values(current).reduce((n, e) => n + (e.subscores?.[key] ?? 0), 0) /
    Math.max(1, Object.keys(current).length)
  ).toFixed(1);
console.log(
  `Mean sub-scores${legacy ? " (legacy pipeline)" : ""}: hook ${mean("hook")}, message ${mean("message")}, rhythm ${mean("rhythm")}, sound ${mean("sound")}.`,
);

const baseline = existsSync(baselineFile)
  ? JSON.parse(readFileSync(baselineFile, "utf8"))
  : { version: 1, tolerances: TOLERANCES, briefs: {} };
const { regressions, fresh, improved } = compareRun(baseline.briefs, current);
if (fresh.length) console.log(`New briefs (not in the baseline): ${fresh.join(", ")}`);
if (improved.length)
  console.log(`Improved: ${improved.map((i) => `${i.id} ${i.was} to ${i.is}`).join(", ")}`);
if (regressions.length) {
  console.log("\nREGRESSIONS against evals/baseline.json:");
  for (const r of regressions)
    for (const g of r.regressions)
      console.log(`  ${r.id}: ${g.metric} was ${g.was}, now ${g.is} (tolerance ${g.tolerance})`);
}

if (acceptNew) {
  if (legacy) {
    console.error("A legacy run cannot be accepted into the baseline.");
    process.exit(1);
  }
  const next = { ...baseline, version: 1, tolerances: TOLERANCES, briefs: { ...baseline.briefs } };
  for (const id of fresh) next.briefs[id] = current[id];
  next.briefs = Object.fromEntries(
    Object.entries(next.briefs).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(baselineFile, `${JSON.stringify(next, null, 1)}\n`);
  console.log(
    `\nRecorded ${fresh.length} new briefs in evals/baseline.json. Existing entries are unchanged.`,
  );
  process.exit(0);
}
if (accept) {
  if (regressions.length) {
    console.error("\nRefusing to accept: the baseline only moves up. Fix the regressions first.");
    process.exit(1);
  }
  const next = { ...baseline, version: 1, tolerances: TOLERANCES, briefs: { ...baseline.briefs } };
  for (const [id, entry] of Object.entries(current)) next.briefs[id] = entry;
  next.briefs = Object.fromEntries(
    Object.entries(next.briefs).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(baselineFile, `${JSON.stringify(next, null, 1)}\n`);
  console.log(
    `\nBaseline updated: ${Object.keys(current).length} briefs written to evals/baseline.json.`,
  );
  process.exit(process.exitCode ?? 0);
}
if (regressions.length && !legacy) process.exit(1);

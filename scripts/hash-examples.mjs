#!/usr/bin/env node
/**
 * Perceptual hash regression for the example films. For each film it photographs the settled frame
 * of every scene and the middle of every transition (lossless, at draft size), and compares a 64
 * bit shape hash and a coarse color signature with evals/hashes.json. A few bits of difference is
 * noise; more is a change somebody did not mean.
 *
 *   node scripts/hash-examples.mjs --check [--only hello,launch-30s]
 *   node scripts/hash-examples.mjs --update [--only ...]     after a change that is meant
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMotion } from "@marketingagent/compiler";
import {
  colorDistance,
  colorSignature,
  decodeImage,
  dhash,
  hamming,
  stillTimes,
} from "@marketingagent/critique";
import { HyperFramesEngine, run } from "@marketingagent/engine";
import {
  compileProjectLoose,
  loadProject,
  modeSettings,
  renderFrameFiles,
} from "@marketingagent/project";

const root = fileURLToPath(new URL("..", import.meta.url));
const file = join(root, "evals", "hashes.json");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.split(",") : undefined;
const update = args.includes("--update");
export const LIMITS = { bits: 8, color: 2 };

const services = { engine: new HyperFramesEngine(), runner: run };
const films = readdirSync(join(root, "examples"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, "examples", d.name, "video.json")))
  .map((d) => d.name)
  .filter((n) => n !== "style-showcase")
  .filter((n) => !only || only.includes(n));

async function hashFilm(name) {
  const project = await loadProject(join(root, "examples", name));
  const aspect = project.video.meta.aspects[0];
  const settings = modeSettings("draft", project.video);
  const film = compileProjectLoose(project, aspect, settings);
  const motion = buildMotion(film);
  const fps = settings.fps;
  const wanted = [];
  for (const scene of motion.scenes) {
    const at = stillTimes(scene)[0] ?? scene.duration * 0.6;
    wanted.push({ label: scene.id, frame: Math.round((scene.start + at) * fps) });
  }
  for (const t of motion.transitions) {
    wanted.push({ label: `${t.from}>${t.to}`, frame: Math.round(((t.start + t.end) / 2) * fps) });
  }
  const last = Math.floor(motion.duration * fps) - 1;
  for (const w of wanted) w.frame = Math.max(0, Math.min(last, w.frame));
  const stills = await renderFrameFiles(project, services, {
    aspect,
    mode: "draft",
    frames: wanted.map((w) => w.frame),
  });
  try {
    const out = [];
    for (const w of wanted) {
      const image = await decodeImage(stills.files.get(w.frame), {
        workDir: join(project.paths.work, "hash"),
      });
      out.push({
        label: w.label,
        frame: w.frame,
        dhash: dhash(image),
        color: colorSignature(image),
      });
    }
    return { aspect, frames: out };
  } finally {
    await stills.cleanup();
    rmSync(join(project.paths.work, "hash"), { recursive: true, force: true });
  }
}

const current = {};
for (const name of films) {
  process.stdout.write(`${name.padEnd(30)}`);
  current[name] = await hashFilm(name);
  console.log(`${current[name].frames.length} frames`);
}

if (update) {
  const before = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : { version: 1, mode: "draft", films: {} };
  before.films = Object.fromEntries(
    Object.entries({ ...before.films, ...current }).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(file, `${JSON.stringify(before, null, 1)}\n`);
  console.log(`wrote ${Object.keys(current).length} films to evals/hashes.json`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(file, "utf8")).films;
let bad = 0;
for (const [name, now] of Object.entries(current)) {
  const was = baseline[name];
  if (!was) {
    console.log(`  ${name}: not in evals/hashes.json (run with --update)`);
    bad += 1;
    continue;
  }
  if (was.frames.length !== now.frames.length) {
    console.log(
      `  ${name}: ${now.frames.length} frames now, ${was.frames.length} in the baseline (the scenes changed)`,
    );
    bad += 1;
    continue;
  }
  now.frames.forEach((f, i) => {
    const b = was.frames[i];
    const bits = hamming(f.dhash, b.dhash);
    const color = colorDistance(f.color, b.color);
    if (bits > LIMITS.bits || color > LIMITS.color) {
      console.log(
        `  ${name} ${f.label} (frame ${f.frame}): ${bits} bits and ${color} color steps from the baseline (limits ${LIMITS.bits} and ${LIMITS.color})`,
      );
      bad += 1;
    }
  });
}
console.log(
  bad === 0
    ? "\nEvery frame matches its perceptual hash."
    : `\n${bad} frames changed. If that is meant, run: node scripts/hash-examples.mjs --update`,
);
process.exit(bad === 0 ? 0 : 1);

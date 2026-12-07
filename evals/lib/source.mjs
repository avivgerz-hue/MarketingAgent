/**
 * Briefs that start from real material instead of a campaign's copy: a captured sample app, or a
 * repository read by `repo`. Each returns the film's video.json and leaves its assets in the work
 * folder, so the rest of the run (sound, critique, scoring) is the same as for any other brief.
 */
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRepoFilm, captureFlow } from "@marketingagent/project";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** The voice needs a 350 MB model the evals do not use, so the script and its word times go. */
function silent(video) {
  const out = structuredClone(video);
  if (out.audio) delete out.audio.voice;
  if (out.markers) {
    delete out.markers.words;
    if (Object.keys(out.markers).length === 0) delete out.markers;
  }
  return out;
}

export async function buildFromSource(brief, dir) {
  const source = brief.source;
  const base = resolve(repoRoot, source.dir);
  if (source.kind === "capture-demo") {
    const video = JSON.parse(readFileSync(join(base, source.video), "utf8"));
    await captureFlow({
      target: join(base, source.target),
      flow: readFileSync(join(base, source.flow), "utf8"),
      projectDir: dir,
    });
    return silent(video);
  }
  if (source.kind === "repo") {
    const tmp = join(dir, "_repo");
    await buildRepoFilm({ source: base, dir: tmp, voice: false });
    const video = JSON.parse(readFileSync(join(tmp, "video.json"), "utf8"));
    if (existsSync(join(tmp, "assets")))
      cpSync(join(tmp, "assets"), join(dir, "assets"), { recursive: true });
    rmSync(tmp, { recursive: true, force: true });
    return silent(video);
  }
  throw new Error(`Unknown brief source "${source.kind}" in ${brief.id}.`);
}

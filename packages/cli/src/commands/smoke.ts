import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  EngineError,
  frameStats,
  type MediaInfo,
  PRODUCT,
  type Quality,
} from "@marketingagent/engine";
import { lintProject } from "@marketingagent/lint";
import { buildTitleCard, writeProject } from "@marketingagent/scenes";
import {
  boolOption,
  type CommandResult,
  type Deps,
  type IO,
  type OptionSpec,
  type ParsedArgs,
  stringOption,
  UsageError,
} from "../types.js";

export const SMOKE_OPTIONS: Record<string, OptionSpec> = {
  out: { type: "string", value: "<file.mp4>", description: "Where to write the smoke test video." },
  quality: {
    type: "string",
    value: "<draft|standard|high>",
    description: "Render quality. draft is 1280x720 and fast; the others are 1920x1080.",
  },
  keep: { type: "boolean", description: "Keep the generated project folder." },
};

interface SmokeCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export const SMOKE_TAGLINE = "Animated video from a prompt";
export const SMOKE_DURATION_SEC = 5;
export const SMOKE_FPS = 30;

function parseQuality(raw: string | undefined): Quality {
  if (raw === undefined) return "draft";
  if (raw === "draft" || raw === "standard" || raw === "high") return raw;
  throw new UsageError(`--quality must be draft, standard or high, got "${raw}"`);
}

/** Renders the title card through the whole toolchain, then checks the result. */
export async function runSmokeTest(args: ParsedArgs, io: IO, deps: Deps): Promise<CommandResult> {
  const quality = parseQuality(stringOption(args, "quality"));
  const keep = boolOption(args, "keep");
  const size = quality === "draft" ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
  const workDir = await mkdtemp(join(deps.tmpDir, `${PRODUCT.cli}-smoke-`));
  const projectDir = join(workDir, "project");
  const requested = stringOption(args, "out");
  // The default lives outside the work folder, which is deleted afterwards.
  const output = resolve(io.cwd, requested ?? join(deps.tmpDir, `${PRODUCT.cli}-smoke-test.mp4`));
  const checks: SmokeCheck[] = [];
  const started = Date.now();

  try {
    const plan = buildTitleCard({
      title: PRODUCT.name,
      tagline: SMOKE_TAGLINE,
      durationSec: SMOKE_DURATION_SEC,
      fps: SMOKE_FPS,
      ...size,
    });
    await writeProject(projectDir, plan.files);

    const ours = await lintProject(projectDir);
    checks.push({
      name: "project passes MarketingAgent lint",
      ok: ours.ok && ours.warningCount === 0,
      detail: `${ours.errorCount} errors, ${ours.warningCount} warnings in ${ours.filesScanned} files`,
    });
    const theirs = await deps.engine.lint(projectDir);
    checks.push({
      name: "project passes engine lint",
      ok: theirs.ok,
      detail: `${theirs.errorCount} errors, ${theirs.warningCount} warnings`,
    });
    if (!ours.ok || !theirs.ok)
      return finish(false, checks, started, output, undefined, keep, workDir);

    const rendered = await deps.engine.renderVideo(projectDir, {
      output,
      quality,
      fps: SMOKE_FPS,
      format: "mp4",
    });
    checks.push(...verifyMedia(rendered.media, size.width, size.height));

    const early = await frameStats(output, 0.1, deps.runner);
    const late = await frameStats(output, SMOKE_DURATION_SEC - 0.4, deps.runner);
    checks.push({
      name: "opens on an empty ground",
      ok: early.yMax < 70,
      detail: `brightest pixel at 0.1s is ${early.yMax} (must be under 70)`,
    });
    checks.push({
      name: "title is visible at the end",
      ok: late.yMax > 180,
      detail: `brightest pixel at ${late.timeSec.toFixed(1)}s is ${late.yMax} (must be over 180)`,
    });

    const ok = checks.every((check) => check.ok);
    return finish(ok, checks, started, output, rendered.media, keep, workDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const details = error instanceof EngineError ? error.details : undefined;
    checks.push({ name: "render pipeline ran", ok: false, detail: message });
    const result = await finish(false, checks, started, output, undefined, keep, workDir);
    return {
      ...result,
      error: { code: error instanceof EngineError ? error.code : "smoke-failed", message, details },
    };
  } finally {
    if (!keep)
      await rm(workDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
}

function verifyMedia(media: MediaInfo, width: number, height: number): SmokeCheck[] {
  const video = media.video;
  return [
    {
      name: "video stream is h264",
      ok: video?.codec === "h264",
      detail: video ? `codec ${video.codec}, ${video.pixelFormat}` : "no video stream",
    },
    {
      name: `size is ${width}x${height}`,
      ok: video?.width === width && video?.height === height,
      detail: video ? `${video.width}x${video.height}` : "no video stream",
    },
    {
      name: `runs ${SMOKE_DURATION_SEC} seconds at ${SMOKE_FPS} fps`,
      ok:
        Math.abs(media.durationSec - SMOKE_DURATION_SEC) < 0.1 &&
        Math.abs((video?.fps ?? 0) - SMOKE_FPS) < 0.01,
      detail: `${media.durationSec.toFixed(2)}s at ${(video?.fps ?? 0).toFixed(2)} fps${
        video?.frameCount ? `, ${video.frameCount} frames` : ""
      }`,
    },
  ];
}

async function finish(
  ok: boolean,
  checks: SmokeCheck[],
  started: number,
  output: string,
  media: MediaInfo | undefined,
  keep: boolean,
  workDir: string,
): Promise<CommandResult> {
  const lines = ["Smoke test", ""];
  for (const check of checks)
    lines.push(`${check.ok ? "[ok]  " : "[fail]"} ${check.name}: ${check.detail}`);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  lines.push("", ok ? `Smoke test passed in ${seconds}s.` : `Smoke test failed after ${seconds}s.`);
  if (ok) lines.push(`Video: ${output}`);
  if (keep) lines.push(`Project kept at: ${workDir}`);
  return {
    ok,
    data: {
      ok,
      output: ok ? output : undefined,
      media,
      checks,
      wallMs: Date.now() - started,
      ...(keep ? { projectDir: workDir } : {}),
    },
    text: lines.join("\n"),
    ...(ok
      ? {}
      : { error: { code: "smoke-failed", message: "One or more smoke test checks failed." } }),
  };
}

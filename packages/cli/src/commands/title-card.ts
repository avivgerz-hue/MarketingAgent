import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PRODUCT, type Quality } from "@marketingagent/engine";
import { buildTitleCard, MIN_TITLE_CARD_SEC, writeProject } from "@marketingagent/scenes";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";
import { formatCombined, lintAll } from "./lint.js";

export const RATIOS = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
} as const;

type RatioName = keyof typeof RATIOS;

function slug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 40) || "title-card";
}

export const titleCardCommand: Command = {
  name: "title-card",
  summary:
    "Build a title card project (one wordmark, one reveal), lint it, and optionally render it.",
  usage: `${PRODUCT.cli} title-card --title <text> [--tagline <text>] [--out <project-dir>] [--render <file.mp4>] [--ratio 16:9|9:16|1:1] [--duration <s>] [--quality draft|standard|high] [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    title: { type: "string", value: "<text>", description: "The wordmark. Required." },
    tagline: {
      type: "string",
      value: "<text>",
      description: "One short supporting line. Optional.",
    },
    out: {
      type: "string",
      value: "<dir>",
      description: "Project folder to write. Default: ./title-card-<title>.",
    },
    render: { type: "string", value: "<file.mp4>", description: "Also render to this file." },
    ratio: {
      type: "string",
      value: "<16:9|9:16|1:1>",
      description: "Canvas shape. Default: 16:9.",
    },
    duration: {
      type: "string",
      value: "<seconds>",
      description: `Length, at least ${MIN_TITLE_CARD_SEC}. Default: 5.`,
    },
    fps: { type: "string", value: "<n>", description: "Frames per second. Default: 30." },
    quality: {
      type: "string",
      value: "<draft|standard|high>",
      description: "Render quality. Default: standard.",
    },
    "no-strict": { type: "boolean", description: "Do not fail the render on engine lint errors." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const title = stringOption(args, "title");
    if (!title || title.trim() === "") throw new UsageError("--title is required.");
    const ratioRaw = stringOption(args, "ratio") ?? "16:9";
    if (!(ratioRaw in RATIOS)) {
      throw new UsageError(`--ratio must be 16:9, 9:16 or 1:1, got "${ratioRaw}"`);
    }
    const qualityRaw = stringOption(args, "quality") ?? "standard";
    if (!["draft", "standard", "high"].includes(qualityRaw)) {
      throw new UsageError(`--quality must be draft, standard or high, got "${qualityRaw}"`);
    }
    const duration = numberOption(args, "duration") ?? 5;
    if (duration < MIN_TITLE_CARD_SEC) {
      throw new UsageError(
        `--duration must be at least ${MIN_TITLE_CARD_SEC} seconds so the text can be read.`,
      );
    }

    const tagline = stringOption(args, "tagline");
    const plan = buildTitleCard({
      title,
      ...(tagline ? { tagline } : {}),
      durationSec: duration,
      fps: numberOption(args, "fps") ?? 30,
      ...RATIOS[ratioRaw as RatioName],
    });
    const projectDir = resolve(io.cwd, stringOption(args, "out") ?? `title-card-${slug(title)}`);
    await mkdir(projectDir, { recursive: true });
    await writeProject(projectDir, plan.files);

    const lint = await lintAll(projectDir, deps.engine);
    const lines = [`Wrote project: ${projectDir}`];
    if (!lint.ok || lint.marketingagent.warningCount > 0) lines.push(formatCombined(lint));
    if (!lint.ok) {
      return {
        ok: false,
        data: { projectDir, lint },
        text: lines.join("\n"),
        error: { code: "lint-failed", message: "The generated project has lint errors." },
      };
    }

    const renderTo = stringOption(args, "render");
    if (!renderTo) {
      lines.push(`Lint passed. Render it with: ${PRODUCT.cli} render ${projectDir} -o video.mp4`);
      return {
        ok: true,
        data: { projectDir, lint, plan: summarize(plan) },
        text: lines.join("\n"),
      };
    }

    const output = resolve(io.cwd, renderTo);
    const rendered = await deps.engine.renderVideo(projectDir, {
      output,
      quality: qualityRaw as Quality,
      fps: plan.fps,
      format: "mp4",
      strict: !boolOption(args, "no-strict"),
    });
    const video = rendered.media.video;
    lines.push(
      `Rendered ${rendered.output}`,
      `${rendered.media.durationSec.toFixed(2)}s, ${video ? `${video.width}x${video.height} at ${video.fps.toFixed(2)} fps` : "no video"}, ${(rendered.media.sizeBytes / 1024).toFixed(0)} KB, in ${(rendered.wallMs / 1000).toFixed(1)}s`,
      `Look at it: ${PRODUCT.cli} frames ${output} --count 8 --sheet ${join(projectDir, "renders", "sheet.png")}`,
    );
    return {
      ok: true,
      data: { projectDir, lint, plan: summarize(plan), render: rendered },
      text: lines.join("\n"),
    };
  },
};

function summarize(plan: ReturnType<typeof buildTitleCard>) {
  return {
    width: plan.width,
    height: plan.height,
    fps: plan.fps,
    durationSec: plan.durationSec,
    textSettledAtSec: plan.textSettledAtSec,
  };
}

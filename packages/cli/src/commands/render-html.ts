import { join, resolve } from "node:path";
import { type OutputFormat, PRODUCT, type Quality } from "@marketingagent/engine";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";
import { formatCombined, lintAll } from "./lint.js";

const QUALITIES = ["draft", "standard", "high"] as const;
const FORMATS = ["mp4", "webm", "gif"] as const;

function pick<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  name: string,
): T | undefined {
  if (raw === undefined) return undefined;
  if ((allowed as readonly string[]).includes(raw)) return raw as T;
  throw new UsageError(`--${name} must be one of ${allowed.join(", ")}, got "${raw}"`);
}

export const renderHtmlCommand: Command = {
  name: "render-html",
  summary:
    "Lint a raw HTML composition folder, then render it to a video file. For video.json projects use render.",
  usage: `${PRODUCT.cli} render-html <project-dir> [-o <file>] [--quality draft|standard|high] [--fps <n>] [--format mp4|webm|gif] [--workers <n|auto>] [--start <s>] [--end <s>] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    output: {
      type: "string",
      short: "o",
      value: "<file>",
      description: "Output file. Default: <project>/renders/video.<format>.",
    },
    quality: { type: "string", value: "<draft|standard|high>", description: "Default: standard." },
    fps: { type: "string", value: "<n>", description: "Frames per second." },
    format: { type: "string", value: "<mp4|webm|gif>", description: "Default: mp4." },
    workers: {
      type: "string",
      value: "<n|auto>",
      description: "Parallel browser workers. Use 1 on weak machines.",
    },
    start: { type: "string", value: "<seconds>", description: "Render only from this time." },
    end: { type: "string", value: "<seconds>", description: "Render only up to this time." },
    "no-strict": { type: "boolean", description: "Do not fail on engine lint errors." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const format = pick<OutputFormat>(stringOption(args, "format"), FORMATS, "format") ?? "mp4";
    const quality =
      pick<Quality>(stringOption(args, "quality"), QUALITIES, "quality") ?? "standard";
    const workersRaw = stringOption(args, "workers");
    const workers =
      workersRaw === undefined || workersRaw === "auto" ? workersRaw : Number(workersRaw);
    if (typeof workers === "number" && !(Number.isInteger(workers) && workers >= 1)) {
      throw new UsageError(`--workers must be a whole number of at least 1 or "auto"`);
    }
    const output = resolve(
      io.cwd,
      stringOption(args, "output") ?? join(dir, "renders", `video.${format}`),
    );

    const lint = await lintAll(dir, deps.engine);
    if (!lint.ok) {
      return {
        ok: false,
        data: { lint },
        text: `${formatCombined(lint)}\n\nNot rendering until lint passes.`,
        error: { code: "lint-failed", message: "The project has lint errors." },
      };
    }

    const result = await deps.engine.renderVideo(dir, {
      output,
      quality,
      format,
      ...(workers !== undefined ? { workers: workers as number | "auto" } : {}),
      ...(numberOption(args, "fps") !== undefined ? { fps: numberOption(args, "fps") } : {}),
      ...(numberOption(args, "start") !== undefined
        ? { startSec: numberOption(args, "start") }
        : {}),
      ...(numberOption(args, "end") !== undefined ? { endSec: numberOption(args, "end") } : {}),
      strict: !boolOption(args, "no-strict"),
    });
    const video = result.media.video;
    const text = [
      `Rendered ${result.output}`,
      `${result.media.durationSec.toFixed(2)}s, ${video ? `${video.width}x${video.height} at ${video.fps.toFixed(2)} fps` : "no video"}, ${(result.media.sizeBytes / 1024).toFixed(0)} KB, in ${(result.wallMs / 1000).toFixed(1)}s`,
      "Look at it before you hand it over: marketingagent frames <file> --at 0.5,2,4 --sheet sheet.png",
    ].join("\n");
    return { ok: true, data: { lint, render: result }, text };
  },
};

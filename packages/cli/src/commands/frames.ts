import { mkdtemp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { contactSheet, extractFrames, PRODUCT, probeMedia } from "@marketingagent/engine";
import {
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

export function parseTimes(raw: string): number[] {
  const times = raw.split(",").map((part) => Number(part.trim()));
  if (times.length === 0 || times.some((t) => !Number.isFinite(t) || t < 0)) {
    throw new UsageError(`--at must be comma separated seconds, for example 0.5,2,4. Got "${raw}"`);
  }
  return times;
}

export const framesCommand: Command = {
  name: "frames",
  summary:
    "Extract frames from a video as PNGs, optionally tiled into one contact sheet, to look at.",
  usage: `${PRODUCT.cli} frames <video> [--at <s,s,...> | --count <n>] [--out <dir>] [--sheet <file.png>] [--width <px>] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    at: { type: "string", value: "<s,s,...>", description: "Times in seconds." },
    count: {
      type: "string",
      value: "<n>",
      description: "Evenly spaced frames across the video. Default: 6.",
    },
    out: {
      type: "string",
      value: "<dir>",
      description: "Folder for the PNGs. Default: a temp folder.",
    },
    sheet: {
      type: "string",
      value: "<file.png>",
      description: "Also write all frames tiled into one image.",
    },
    width: { type: "string", value: "<px>", description: "Scale frames to this width." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const video = resolve(io.cwd, args.positionals[0] ?? "");
    const info = await probeMedia(video, deps.runner);
    const atRaw = stringOption(args, "at");
    const count = numberOption(args, "count") ?? 6;
    if (!Number.isInteger(count) || count < 1)
      throw new UsageError("--count must be a whole number of at least 1");
    // Evenly spaced inside the video, never exactly on the last frame boundary.
    const times =
      atRaw !== undefined
        ? parseTimes(atRaw)
        : Array.from({ length: count }, (_, i) =>
            Number((((i + 0.5) / count) * info.durationSec).toFixed(3)),
          );
    const outDir = resolve(
      io.cwd,
      stringOption(args, "out") ?? (await mkdtemp(join(deps.tmpDir, `${PRODUCT.cli}-frames-`))),
    );
    const width = numberOption(args, "width");
    const sheetPath = stringOption(args, "sheet");

    const frames = await extractFrames(video, times, outDir, { width, runner: deps.runner });
    let sheet: string | undefined;
    if (sheetPath) {
      const out = resolve(io.cwd, sheetPath);
      await contactSheet(video, times, out, join(outDir, "sheet-tiles"), {
        tileWidth: width ?? 480,
        columns: Math.min(3, times.length),
        runner: deps.runner,
      });
      sheet = out;
    }
    const text = [
      `${frames.length} frame${frames.length === 1 ? "" : "s"} from ${video} (${info.durationSec.toFixed(2)}s)`,
      ...frames.map((f) => `  ${f.timeSec}s  ${f.path}`),
      ...(sheet ? [`Contact sheet: ${sheet}`] : []),
    ].join("\n");
    return {
      ok: true,
      data: { video, durationSec: info.durationSec, frames, contactSheet: sheet },
      text,
    };
  },
};

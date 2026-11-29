import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { CaptureError, capture } from "@marketingagent/project";
import { type Command, type CommandResult, stringOption, UsageError } from "../types.js";

export const captureCommand: Command = {
  name: "capture",
  summary:
    "Capture real screenshots of a web app (a URL, a dev server or a static folder) by driving it with a list of steps.",
  usage: `${PRODUCT.cli} capture <spec.json> [--out <folder>] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    out: {
      type: "string",
      value: "<folder>",
      description: "Where the PNGs and capture.json go, inside the project. Default: captures.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const [file] = args.positionals as [string];
    const path = resolve(io.cwd, file);
    let spec: unknown;
    try {
      spec = JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      throw new UsageError(`Could not read the spec "${file}": ${(error as Error).message}`);
    }
    try {
      const out = stringOption(args, "out");
      const result = await capture(spec, { projectDir: io.cwd, ...(out ? { outDir: out } : {}) });
      const text = [
        `Captured ${result.files.length} screen${result.files.length === 1 ? "" : "s"} at ${result.manifest.viewport.width}x${result.manifest.viewport.height} @${result.manifest.scale}x:`,
        ...result.manifest.shots.map(
          (s) =>
            `  ${s.name}: ${s.file} (${s.steps.length} target${s.steps.length === 1 ? "" : "s"})`,
        ),
        `Manifest: ${result.manifestPath}`,
        'Use it in a scene: { "template": "app-shot", "params": { "capture": "captures/capture.json", "shot": "<name>" } }',
      ].join("\n");
      return { ok: true, text, data: result.manifest };
    } catch (error) {
      if (error instanceof CaptureError) {
        return {
          ok: false,
          text: error.message,
          error: { code: "capture-failed", message: error.message },
        };
      }
      throw error;
    }
  },
};

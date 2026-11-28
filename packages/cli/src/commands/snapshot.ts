import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { type Command, type CommandResult, stringOption } from "../types.js";
import { parseTimes } from "./frames.js";

export const snapshotCommand: Command = {
  name: "snapshot",
  summary: "Capture PNG frames of a project at given times, before rendering, to look at.",
  usage: `${PRODUCT.cli} snapshot <project-dir> --at <s,s,...> [--out <dir>] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    at: { type: "string", value: "<s,s,...>", description: "Times in seconds. Required." },
    out: { type: "string", value: "<dir>", description: "Folder for the PNGs." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const at = stringOption(args, "at");
    if (at === undefined) {
      return {
        ok: false,
        text: "snapshot needs --at, for example --at 0.5,2,4",
        error: { code: "usage", message: "--at is required" },
      };
    }
    const out = stringOption(args, "out");
    const result = await deps.engine.snapshot(dir, {
      atSec: parseTimes(at),
      ...(out ? { outDir: resolve(io.cwd, out) } : {}),
    });
    const text = [
      `${result.frames.length} frames captured`,
      ...result.frames.map((f) => `  ${f.timeSec}s  ${f.path}`),
      ...(result.contactSheet ? [`Contact sheet: ${result.contactSheet}`] : []),
    ].join("\n");
    return { ok: true, data: result, text };
  },
};

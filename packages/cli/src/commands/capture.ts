import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { CaptureError, CaptureFlowError, capture, captureFlow } from "@marketingagent/project";
import { type Command, type CommandResult, stringOption, UsageError } from "../types.js";

export const captureCommand: Command = {
  name: "capture",
  summary:
    "Drive a web app (a URL, localhost or a static folder) through a flow and save screenshots, element boxes, typing and scrolls for a demo scene.",
  usage: `${PRODUCT.cli} capture <url|folder> --flow <flow.yaml> [--name <name>] [--out <folder>] [--json]
  ${PRODUCT.cli} capture <spec.json> [--out <folder>] [--json]   (the older shot list, for the app-shot template)`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    flow: {
      type: "string",
      value: "<flow.yaml>",
      description: "The steps to perform: goto, click, hover, type, select, press, scroll, wait.",
    },
    name: {
      type: "string",
      value: "<name>",
      description: "Capture name (the folder under assets/capture). Default: the flow's name.",
    },
    out: {
      type: "string",
      value: "<folder>",
      description: "Where the files go, inside the project. Default: assets/capture/<name>.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const [target] = args.positionals as [string];
    const flowFile = stringOption(args, "flow");
    const out = stringOption(args, "out");
    if (!flowFile) {
      // The older form: a JSON list of shots.
      const path = resolve(io.cwd, target);
      let spec: unknown;
      try {
        spec = JSON.parse(readFileSync(path, "utf8"));
      } catch (error) {
        throw new UsageError(
          `Give a --flow file for a URL or folder, or a JSON shot list. Could not read "${target}": ${(error as Error).message}`,
        );
      }
      try {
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
    }
    let flowText: string;
    try {
      flowText = readFileSync(resolve(io.cwd, flowFile), "utf8");
    } catch (error) {
      throw new UsageError(`Could not read the flow "${flowFile}": ${(error as Error).message}`);
    }
    const asJson = args.values.json === true;
    try {
      const name = stringOption(args, "name");
      const result = await captureFlow({
        target,
        flow: flowText,
        projectDir: io.cwd,
        ...(out ? { outDir: out } : {}),
        ...(name ? { name } : {}),
        log: asJson ? () => {} : (line) => io.stderr.write(`${line}\n`),
      });
      const m = result.manifest;
      const t = m.privacy.totals;
      const dirRel = result.dir.startsWith(io.cwd)
        ? result.dir.slice(io.cwd.length + 1)
        : result.dir;
      const text = [
        `Captured "${m.name}": ${m.screens.length} screens, ${m.steps.length} steps at ${m.viewport.width}x${m.viewport.height} @${m.scale}x, in ${dirRel}/`,
        ...m.steps.map(
          (s) =>
            `  ${String(s.index + 1).padStart(2)} ${s.action}${s.auto ? " (added)" : ""}${s.selector ? ` ${s.selector}` : ""}${s.typing ? ` (${s.typing.frames.length - 1} typing frames)` : ""}${s.scroll ? ` ${s.scroll.fromY} to ${s.scroll.toY} px${s.scroll.page ? ", full page captured" : ""}` : ""}`,
        ),
        `Privacy: fresh profile, nothing kept. Blurred ${t.email} email, ${t.phone} phone, ${t.key} key and ${t.selector} listed element${t.selector === 1 ? "" : "s"}${m.privacy.autoBlur ? "" : " (automatic blur is off)"}.`,
        ...m.privacy.blurred.map(
          (b) =>
            `  ${b.screen}: ${b.email} email, ${b.phone} phone, ${b.key} key, ${b.selector} listed`,
        ),
        `Manifest: ${dirRel}/manifest.json`,
        `Use it: { "template": "demo", "params": { "capture": "${dirRel}/manifest.json" } }`,
      ].join("\n");
      return { ok: true, text, data: { ...m, dir: dirRel } };
    } catch (error) {
      if (error instanceof CaptureFlowError) {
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

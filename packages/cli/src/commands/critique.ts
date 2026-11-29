import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { listPlatforms } from "@marketingagent/scenes";
import {
  boolOption,
  type Command,
  type CommandResult,
  stringOption,
  UsageError,
} from "../types.js";
import {
  type Aspect,
  checkRubric,
  critiqueFilm,
  formatFinding,
  imagesToOpen,
  loadProject,
  ProjectError,
  RUBRIC,
} from "./project-api.js";
import { aspectsFrom, progressSink } from "./video.js";

export const critiqueCommand: Command = {
  name: "critique",
  summary:
    "Look at the film like a post production house: motion and pixel lint, onion skin strips, motion graphs, attention maps, a timeline, the audio, and a rubric to fill in.",
  usage: `${PRODUCT.cli} critique [project-dir] [--scene <id>] [--aspect 16:9|9:16|1:1|all] [--out <folder>] [--no-render] [--no-images] [--animatic] [--platform tiktok|reels|shorts|all] [--verify] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    scene: {
      type: "string",
      value: "<scene id>",
      description: "Draw the strip, graph and attention tiles of this scene only.",
    },
    aspect: {
      type: "string",
      value: "<16:9|9:16|1:1|all>",
      description: "Which shape. all means every aspect in meta.aspects. Default: the first one.",
    },
    out: {
      type: "string",
      value: "<folder>",
      description:
        "Where to write. Default: critique/ in the project (critique/<aspect>/ for several).",
    },
    "no-images": {
      type: "boolean",
      description: "Measure and lint only: do not draw the pictures (for evals and scripts).",
    },
    "no-render": {
      type: "boolean",
      description: "Measure only what can be read from the animation plans. No pictures.",
    },
    platform: {
      type: "string",
      value: "<tiktok|reels|shorts|all>",
      description:
        "On 9:16, the platforms whose interface zones to keep clear (default: all three).",
    },
    verify: {
      type: "boolean",
      description:
        "Check the rubric you filled in in critique.json: every score, frames for scores under 9, every image opened. Prints the average.",
    },
    animatic: {
      type: "boolean",
      description: "Render the preview at 270p and 10 fps: much faster, less detail.",
    },
    style: {
      type: "string",
      value: "<pack>",
      description:
        "Critique with this style pack instead of the one in video.json. Nothing is saved.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const project = await loadProject(dir, { pack: stringOption(args, "style") });
    const json = boolOption(args, "json");
    const critiqueDir = stringOption(args, "out")
      ? resolve(io.cwd, stringOption(args, "out") as string)
      : join(dir, "critique");

    if (boolOption(args, "verify")) {
      const file = join(critiqueDir, "critique.json");
      if (!existsSync(file)) {
        throw new ProjectError(
          "usage",
          `There is no ${file}. Run \`${PRODUCT.cli} critique\` first.`,
        );
      }
      const data = JSON.parse(readFileSync(file, "utf8")) as Awaited<
        ReturnType<typeof critiqueFilm>
      >;
      const check = checkRubric(data.rubric, imagesToOpen(data));
      const text = check.ok
        ? `Rubric complete. Average ${check.average?.toFixed(2)} over ${RUBRIC.length} dimensions. MA Score ${data.maScore}. ${data.summary.errors} errors, ${data.summary.warnings} warnings.`
        : `Rubric incomplete:\n${check.problems.map((p) => `  ${p}`).join("\n")}`;
      return {
        ok: check.ok,
        text,
        data: { ...check, maScore: data.maScore, summary: data.summary },
      };
    }

    const platformArg = stringOption(args, "platform");
    const platforms = platformArg
      ? platformArg === "all"
        ? listPlatforms()
        : platformArg.split(",")
      : undefined;
    for (const name of platforms ?? []) {
      if (!listPlatforms().includes(name)) {
        throw new UsageError(
          `Unknown platform "${name}". Use ${listPlatforms().join(", ")} or all.`,
        );
      }
    }
    const aspects: Aspect[] = aspectsFrom(args, project);
    const results = [];
    for (const aspect of aspects) {
      results.push(
        await critiqueFilm(
          project,
          { engine: deps.engine, runner: deps.runner, onProgress: progressSink(io, json) },
          {
            aspect,
            scene: stringOption(args, "scene"),
            outDir: aspects.length > 1 ? join(critiqueDir, aspect.replace(":", "x")) : critiqueDir,
            render: !boolOption(args, "no-render"),
            mode: boolOption(args, "animatic") ? "animatic" : "draft",
            images: !boolOption(args, "no-images"),
            platforms,
          },
        ),
      );
    }
    const lines: string[] = [];
    for (const r of results) {
      lines.push(
        `${r.aspect}: ${r.pass ? "no errors" : "ERRORS"} (${r.summary.errors} errors, ${r.summary.warnings} warnings, ${r.summary.info} notes). MA Score ${r.maScore}. ${r.outDir}`,
      );
      for (const f of r.findings.slice(0, 40)) lines.push(`  ${formatFinding(f)}`);
      if (r.findings.length > 40)
        lines.push(`  ... and ${r.findings.length - 40} more in critique.json`);
      lines.push(
        "  Open every image below, then fill in the rubric in critique.json and run critique --verify:",
      );
      for (const image of imagesToOpen(r)) lines.push(`    ${join(r.outDir, image)}`);
    }
    return {
      ok: results.every((r) => r.pass),
      text: lines.join("\n"),
      data: { critiques: results },
    };
  },
};

import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { buildLogo, type LogoStyle, ProjectError } from "@marketingagent/project";
import {
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

const STYLES = [
  "auto",
  "stroke",
  "assemble",
  "mask",
  "glitch",
  "turn",
  "particles",
  "sweep",
  "morph",
];

export const logoCommand: Command = {
  name: "logo",
  summary:
    "Animate a logo: pick the reveal that fits an SVG (draw on, assemble, morph, light sweep, mask), add a 5 second sting with the sonic logo on the hit and a 2 second outro.",
  usage: `${PRODUCT.cli} logo <logo.svg|png|jpg|webp> [--text <name>] [--tagline <line>] [--url <where>] [--style auto|stroke|assemble|mask|morph|sweep|glitch|turn|particles] [--sting <s>] [--outro <s>] [--colors file|ink] [--json]
  ${PRODUCT.cli} logo --text <name>     (a wordmark, no file)`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    text: { type: "string", value: "<name>", description: "A wordmark, beside the mark or alone." },
    tagline: {
      type: "string",
      value: "<line>",
      description: "A line under the logo in the sting.",
    },
    url: { type: "string", value: "<where>", description: "Where to go, in the outro." },
    style: {
      type: "string",
      value: "<reveal>",
      description: "Force a reveal. Default auto: chosen from the logo's shape.",
    },
    sting: {
      type: "string",
      value: "<seconds>",
      description: "Length of the sting. 0 leaves it out. Default 5.",
    },
    outro: {
      type: "string",
      value: "<seconds>",
      description: "Length of the outro. 0 leaves it out. Default 2.",
    },
    colors: {
      type: "string",
      value: "<file|ink>",
      description:
        "file keeps the logo's own colors; ink draws it in the pack's ink. Default: file for a multi-color logo.",
    },
    id: { type: "string", value: "<prefix>", description: "Scene id prefix. Default logo." },
  },
  async run(args, io): Promise<CommandResult> {
    const file = args.positionals[0];
    const style = stringOption(args, "style") ?? "auto";
    if (!STYLES.includes(style))
      throw new UsageError(`--style is one of ${STYLES.join(", ")}, not "${style}".`);
    const colors = stringOption(args, "colors");
    if (colors && colors !== "file" && colors !== "ink")
      throw new UsageError("--colors is file or ink.");
    try {
      const result = await buildLogo({
        projectDir: io.cwd,
        ...(file ? { file: resolve(io.cwd, file) } : {}),
        text: stringOption(args, "text"),
        tagline: stringOption(args, "tagline"),
        url: stringOption(args, "url"),
        ...(style !== "auto" ? { style: style as LogoStyle } : {}),
        sting: numberOption(args, "sting"),
        outro: numberOption(args, "outro"),
        colors: colors as "file" | "ink" | undefined,
        id: stringOption(args, "id"),
      });
      const a = result.analysis;
      const text = [
        `${result.created ? "Made a project and added" : "Added"} ${result.scenes.join(" and ")}.`,
        `  the logo: ${a.kind}${a.kind === "vector" ? `, ${a.parts} piece${a.parts === 1 ? "" : "s"}, ${a.separate} separate, ${a.colors} color${a.colors === 1 ? "" : "s"}${a.gradient ? ", gradient" : ""}${a.lineArt ? ", line art" : ""}` : ""}`,
        `  the reveal: ${result.style} (${result.reason})`,
        ...(result.hit > 0
          ? [
              `  the sonic logo lands at ${result.hit.toFixed(2)} s (markers.hits.logo); run sfx to place it`,
            ]
          : []),
        ...result.warnings.map((w) => `  note: ${w}`),
        "Next: check, render --draft, sheet --at <times> to see the reveal, then voice or music if the film has sound.",
      ].join("\n");
      return { ok: true, text, data: result };
    } catch (error) {
      if (error instanceof ProjectError)
        return {
          ok: false,
          text: error.message,
          error: { code: error.code, message: error.message },
        };
      throw error;
    }
  },
};

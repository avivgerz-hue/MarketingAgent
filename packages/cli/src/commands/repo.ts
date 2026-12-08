import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { buildRepoFilm, ProjectError } from "@marketingagent/project";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

export const repoCommand: Command = {
  name: "repo",
  summary:
    "Make a launch film from a repository: reads the README, manifest, license, release notes, git history and pictures, writes the brief, picks a concept and fills it with the project's own code and output. Gives a 30 second film and a 15 second vertical short.",
  usage: `${PRODUCT.cli} repo <folder|github-url> [--dir <project>] [--length 30] [--short-length 15] [--no-made-with] [--no-voice] [--pack <id>] [--help-cmd "<command>"] [--no-capture] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    dir: {
      type: "string",
      value: "<project>",
      description:
        "Where the film project goes. Default: <repo>-film. The short is in <project>/short.",
    },
    length: { type: "string", value: "<seconds>", description: "Length of the film. Default 30." },
    "short-length": {
      type: "string",
      value: "<seconds>",
      description: "Length of the vertical short. Default 15.",
    },
    "no-made-with": {
      type: "boolean",
      description: `Leave out the closing "Made with ${PRODUCT.name}" card.`,
    },
    "no-voice": { type: "boolean", description: "Write no voice script (a silent, scored film)." },
    pack: {
      type: "string",
      value: "<id>",
      description: "A style pack instead of the one the concept chose.",
    },
    "help-cmd": {
      type: "string",
      value: "<command>",
      description:
        "Run this command in the repository and show its output in the film (for example `node bin/tool.js --help`). It runs the repository's code, so it is opt in.",
    },
    "no-capture": {
      type: "boolean",
      description: "Do not open the repository's own web page in a browser.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const [source] = args.positionals as [string];
    const length = numberOption(args, "length");
    const shortLength = numberOption(args, "short-length");
    for (const [flag, value] of [
      ["--length", length],
      ["--short-length", shortLength],
    ] as const)
      if (value !== undefined && (value < 10 || value > 120))
        throw new UsageError(`${flag} is between 10 and 120 seconds.`);
    const dir = stringOption(args, "dir");
    const pack = stringOption(args, "pack");
    const helpCmd = stringOption(args, "help-cmd");
    try {
      const result = await buildRepoFilm({
        source: /^(https?:\/\/|git@)/.test(source) ? source : resolve(io.cwd, source),
        ...(dir ? { dir: resolve(io.cwd, dir) } : { dir: undefined }),
        length,
        shortLength,
        madeWith: !boolOption(args, "no-made-with"),
        voice: !boolOption(args, "no-voice"),
        pack,
        helpCommand: helpCmd,
        noCapture: boolOption(args, "no-capture"),
        log: (line) => io.stderr.write(`${line}\n`),
      });
      const f = result.facts;
      const bullets = [
        f.license
          ? `license ${f.license.spdx ?? "unknown"}${f.license.permissive ? "" : " (not permissive)"}`
          : "no license file",
        f.history
          ? `${f.history.commits}${f.history.shallow ? "+" : ""} commits, ${f.history.contributors} contributors`
          : "no git history",
        f.release ? `release ${f.release.version}` : "no release notes",
        `${f.snippets.length} code snippet${f.snippets.length === 1 ? "" : "s"}`,
        f.cli ? `a terminal session (${f.cli.origin})` : "no terminal output",
        `${f.images.filter((i) => i.kind !== "badge").length} pictures`,
        result.capture
          ? `${result.capture.shots} screens captured`
          : f.ui
            ? "a page, not captured"
            : "no web page",
      ];
      const text = [
        `${f.title}: ${f.tagline || "(no tagline found)"}`,
        `Read: ${bullets.join(", ")}.`,
        `Concept: ${result.plan.picked}. Pack: ${result.pack}.`,
        `Film  (${result.projectDir}): ${result.scenes.film.join(" > ")}`,
        `Short (${result.shortDir}): ${result.scenes.short.join(" > ")}`,
        ...[...result.plan.left.film.map((l) => `Left out: ${l}`)],
        ...result.plan.problems.map((p) => `${p.severity}: ${p.message} ${p.fix}`),
        ...result.warnings.map((w) => `Note: ${w}`),
        "Next, in each project folder: voice, retime, music, snap, sfx, captions, mix, check --browser, render --draft, sheet, critique.",
      ].join("\n");
      return {
        ok: !result.plan.problems.some((p) => p.severity === "error"),
        text,
        data: result,
      };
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

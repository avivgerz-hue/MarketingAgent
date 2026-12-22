import { tmpdir } from "node:os";
import { parseArgs } from "node:util";
import { EngineError, HyperFramesEngine, MediaError, PRODUCT, run } from "@marketingagent/engine";
import { AudioToolError, FfmpegError, ModeError, ProjectError } from "@marketingagent/project";
import { animatorsCommand } from "./commands/animators.js";
import { AUDIO_COMMANDS } from "./commands/audio.js";
import { badgeCommand } from "./commands/badge.js";
import { cacheCommand } from "./commands/cache.js";
import { captureCommand } from "./commands/capture.js";
import { clipCommand } from "./commands/clip.js";
import { componentsCommand } from "./commands/components.js";
import { critiqueCommand } from "./commands/critique.js";
import { cutCommand } from "./commands/cut.js";
import { demoCommand } from "./commands/demo.js";
import { brandCommand, gridCommand, previewCommand } from "./commands/design.js";
import {
  conceptsCommand,
  contextCommand,
  copyCommand,
  goalCommand,
  iconsCommand,
  intakeCommand,
  launchCommand,
  libraryCommand,
  researchCommand,
  retimeCommand,
  storyboardCommand,
  variantsCommand,
} from "./commands/director.js";
import { doctorCommand } from "./commands/doctor.js";
import { diffCommand, editCommand, restoreCommand, versionsCommand } from "./commands/edit.js";
import { framesCommand } from "./commands/frames.js";
import { genresCommand } from "./commands/genres.js";
import { initActionCommand } from "./commands/initaction.js";
import { installSkillCommand } from "./commands/install-skill.js";
import { lintCommand } from "./commands/lint.js";
import { logoCommand } from "./commands/logo.js";
import { renderHtmlCommand } from "./commands/render-html.js";
import { repoCommand } from "./commands/repo.js";
import { safezonesCommand } from "./commands/safezones.js";
import { screensCommand } from "./commands/screens.js";
import { snapshotCommand } from "./commands/snapshot.js";
import { stylesCommand } from "./commands/styles.js";
import { templatesCommand } from "./commands/templates.js";
import { tightenCommand } from "./commands/tighten.js";
import { titleCardCommand } from "./commands/title-card.js";
import { transcribeCommand } from "./commands/transcribe.js";
import {
  checkCommand,
  exportCommand,
  initCommand,
  renderCommand,
  sheetCommand,
  stillCommand,
} from "./commands/video.js";
import {
  type Command,
  type CommandResult,
  type Deps,
  type IO,
  type ParsedArgs,
  UsageError,
} from "./types.js";

export const COMMANDS: readonly Command[] = [
  initCommand,
  renderCommand,
  stillCommand,
  sheetCommand,
  exportCommand,
  checkCommand,
  critiqueCommand,
  stylesCommand,
  templatesCommand,
  animatorsCommand,
  componentsCommand,
  genresCommand,
  contextCommand,
  researchCommand,
  goalCommand,
  launchCommand,
  libraryCommand,
  tightenCommand,
  transcribeCommand,
  cutCommand,
  intakeCommand,
  conceptsCommand,
  storyboardCommand,
  retimeCommand,
  editCommand,
  versionsCommand,
  restoreCommand,
  diffCommand,
  cacheCommand,
  installSkillCommand,
  variantsCommand,
  iconsCommand,
  copyCommand,
  captureCommand,
  screensCommand,
  demoCommand,
  logoCommand,
  repoCommand,
  initActionCommand,
  badgeCommand,
  safezonesCommand,
  previewCommand,
  brandCommand,
  gridCommand,
  ...AUDIO_COMMANDS,
  doctorCommand,
  lintCommand,
  renderHtmlCommand,
  snapshotCommand,
  framesCommand,
  clipCommand,
  titleCardCommand,
];

export function defaultDeps(): Deps {
  return { engine: new HyperFramesEngine(), runner: run, tmpDir: tmpdir() };
}

export function defaultIO(): IO {
  return { stdout: process.stdout, stderr: process.stderr, cwd: process.cwd(), env: process.env };
}

export function helpText(): string {
  const width = Math.max(...COMMANDS.map((c) => c.name.length)) + 2;
  return [
    `${PRODUCT.name} ${PRODUCT.version}`,
    "Make professional animated videos locally, for free.",
    "",
    `Usage: ${PRODUCT.cli} <command> [options]`,
    "",
    "Commands:",
    ...COMMANDS.map((c) => `  ${c.name.padEnd(width)}${c.summary}`),
    "",
    "Every command accepts --json and prints one JSON document:",
    '  { "ok": true, "command": "...", "version": "...", "data": { ... } }',
    "Exit codes: 0 success, 1 the command ran and reported a problem, 2 bad usage.",
    "",
    `Run \`${PRODUCT.cli} <command> --help\` for a command's options.`,
  ].join("\n");
}

export function commandHelp(command: Command): string {
  const rows = Object.entries(command.options).map(([name, spec]) => {
    const flag = `${spec.short ? `-${spec.short}, ` : ""}--${name}${spec.value ? ` ${spec.value}` : ""}`;
    return { flag, description: spec.description };
  });
  const width = Math.max(0, ...rows.map((r) => r.flag.length)) + 2;
  return [
    command.summary,
    "",
    `Usage: ${command.usage}`,
    "",
    "Options:",
    ...rows.map((r) => `  ${r.flag.padEnd(width)}${r.description}`),
  ].join("\n");
}

function parseCommandArgs(command: Command, argv: string[]): ParsedArgs {
  const options = Object.fromEntries(
    Object.entries(command.options).map(([name, spec]) => [
      name,
      {
        type: spec.type,
        ...(spec.short ? { short: spec.short } : {}),
        ...(spec.multiple ? { multiple: true } : {}),
      },
    ]),
  );
  try {
    const parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
    const [min, max] = command.positionals;
    if (parsed.positionals.length < min || parsed.positionals.length > max) {
      throw new UsageError(
        `${command.name} takes ${min === max ? min : `${min} to ${max}`} argument${max === 1 ? "" : "s"}, got ${parsed.positionals.length}.\nUsage: ${command.usage}`,
      );
    }
    return { positionals: parsed.positionals, values: parsed.values };
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(
      `${error instanceof Error ? error.message : String(error)}\nUsage: ${command.usage}`,
    );
  }
}

function envelope(command: string, result: CommandResult): string {
  return JSON.stringify(
    {
      ok: result.ok,
      command,
      version: PRODUCT.version,
      ...(result.data !== undefined ? { data: result.data } : {}),
      ...(result.error ? { error: result.error } : {}),
    },
    null,
    2,
  );
}

/** Runs the CLI. Returns the process exit code and never calls process.exit itself. */
export async function main(
  argv: string[],
  io: IO = defaultIO(),
  deps: Deps = defaultDeps(),
): Promise<number> {
  const [first, ...rest] = argv;
  const wantsJson = argv.includes("--json");

  if (first === undefined || first === "--help" || first === "-h" || first === "help") {
    io.stdout.write(`${helpText()}\n`);
    return 0;
  }
  if (first === "--version" || first === "-v" || first === "version") {
    if (wantsJson) {
      io.stdout.write(
        `${JSON.stringify({ ok: true, command: "version", version: PRODUCT.version, data: { name: PRODUCT.name, version: PRODUCT.version } }, null, 2)}\n`,
      );
    } else {
      io.stdout.write(`${PRODUCT.version}\n`);
    }
    return 0;
  }

  const command = COMMANDS.find((c) => c.name === first);
  if (!command) {
    const message = `Unknown command "${first}". Run \`${PRODUCT.cli} --help\` to see the commands.`;
    return fail(io, wantsJson, first, "usage", message, 2);
  }
  if (rest.includes("--help") || rest.includes("-h")) {
    io.stdout.write(`${commandHelp(command)}\n`);
    return 0;
  }

  try {
    const args = parseCommandArgs(command, rest);
    const result = await command.run(args, io, deps);
    io.stdout.write(`${wantsJson ? envelope(command.name, result) : result.text}\n`);
    return result.ok ? 0 : 1;
  } catch (error) {
    if (error instanceof UsageError)
      return fail(io, wantsJson, command.name, "usage", error.message, 2);
    if (error instanceof EngineError) {
      return fail(io, wantsJson, command.name, error.code, error.message, 1, error.details);
    }
    if (error instanceof MediaError)
      return fail(io, wantsJson, command.name, "media", error.message, 1);
    if (error instanceof ModeError)
      return fail(io, wantsJson, command.name, "usage", error.message, 2);
    if (error instanceof ProjectError) {
      return fail(
        io,
        wantsJson,
        command.name,
        error.code,
        error.message,
        error.code === "usage" ? 2 : 1,
        error.details,
      );
    }
    if (error instanceof FfmpegError)
      return fail(io, wantsJson, command.name, "ffmpeg", error.message, 1);
    if (error instanceof AudioToolError) {
      const message = error.fix ? `${error.message}\nFix: ${error.fix}` : error.message;
      return fail(io, wantsJson, command.name, error.code, message, 1);
    }
    const message = error instanceof Error ? error.message : String(error);
    return fail(io, wantsJson, command.name, "unexpected", message, 1);
  }
}

function fail(
  io: IO,
  json: boolean,
  command: string,
  code: string,
  message: string,
  exitCode: number,
  details?: unknown,
): number {
  if (json) {
    io.stdout.write(
      `${envelope(command, { ok: false, text: message, error: { code, message, ...(details !== undefined ? { details } : {}) } })}\n`,
    );
  } else {
    io.stderr.write(`${message}${details ? `\n${String(details)}` : ""}\n`);
  }
  return exitCode;
}

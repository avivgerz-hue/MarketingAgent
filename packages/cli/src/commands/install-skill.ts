import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT } from "@marketingagent/engine";
import {
  AGENT_NAMES,
  AGENTS,
  type AgentId,
  applyInstall,
  planInstall,
  type Scope,
} from "../install.js";
import {
  boolOption,
  type Command,
  type CommandResult,
  stringOption,
  UsageError,
} from "../types.js";

/** The skill folder that ships with this checkout. */
export function skillSource(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const up of ["../../../..", "../../.."]) {
    const candidate = resolve(here, up, PRODUCT.skillDir);
    if (existsSync(join(candidate, "SKILL.md"))) return candidate;
  }
  throw new UsageError(`Cannot find ${PRODUCT.skillDir}/SKILL.md next to this command.`);
}

export const installSkillCommand: Command = {
  name: "install-skill",
  summary:
    "Install the skill for Claude Code, Codex, Cursor, Gemini CLI or OpenCode (copies the skill and adds the pointer file each tool reads).",
  usage: `${PRODUCT.cli} install-skill [--agent claude|codex|cursor|gemini|opencode|all] [--scope user|project] [--dir <project>] [--dry-run] [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    agent: {
      type: "string",
      value: "<agent>",
      description: "Which tool, or all. Default: all.",
    },
    scope: {
      type: "string",
      value: "user|project",
      description: "user installs for every project (in your home folder). Default: user.",
    },
    dir: {
      type: "string",
      value: "<project>",
      description: "The project, with --scope project. Default: here.",
    },
    "dry-run": { type: "boolean", description: "List what would be written and write nothing." },
  },
  async run(args, io): Promise<CommandResult> {
    const which = stringOption(args, "agent") ?? "all";
    const agents: AgentId[] =
      which === "all"
        ? [...AGENTS]
        : which.split(",").map((a) => {
            if (!(AGENTS as readonly string[]).includes(a))
              throw new UsageError(`Unknown agent "${a}". Use one of ${AGENTS.join(", ")} or all.`);
            return a as AgentId;
          });
    const scope = (stringOption(args, "scope") ?? "user") as Scope;
    if (scope !== "user" && scope !== "project")
      throw new UsageError("--scope is user or project.");
    const actions = planInstall({
      agents,
      scope,
      home: process.env.HOME ?? process.env.USERPROFILE ?? homedir(),
      projectDir: resolve(io.cwd, stringOption(args, "dir") ?? "."),
    });
    const dry = boolOption(args, "dry-run");
    if (!dry) await applyInstall(actions, skillSource());
    const line = (a: (typeof actions)[number]) =>
      `${AGENT_NAMES[a.agent].padEnd(11)} ${a.kind === "skill" ? "skill   " : a.kind === "block" ? "pointer " : "rule    "} ${a.kind === "skill" ? a.to : a.file}`;
    return {
      ok: true,
      data: { dryRun: dry, scope, actions },
      text: [dry ? "Would write:" : "Installed:", ...actions.map(line)].join("\n"),
    };
  },
};

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PRODUCT } from "@marketingagent/engine";

export const AGENTS = ["claude", "codex", "cursor", "gemini", "opencode"] as const;
export type AgentId = (typeof AGENTS)[number];
export type Scope = "user" | "project";

export const AGENT_NAMES: Record<AgentId, string> = {
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  gemini: "Gemini CLI",
  opencode: "OpenCode",
};

/** One thing the installer does. */
export type InstallAction =
  | { kind: "skill"; agent: AgentId; to: string }
  | { kind: "block"; agent: AgentId; file: string; text: string }
  | { kind: "file"; agent: AgentId; file: string; text: string };

export interface InstallRequest {
  agents: readonly AgentId[];
  scope: Scope;
  /** Home folder, for the user scope. */
  home: string;
  /** The project folder, for the project scope. */
  projectDir: string;
}

const BEGIN = `<!-- ${PRODUCT.cli}:begin -->`;
const END = `<!-- ${PRODUCT.cli}:end -->`;

function pointer(skillPath: string): string {
  return [
    `## ${PRODUCT.name}`,
    "",
    `To make an animated video, read \`${skillPath}/SKILL.md\` first and follow it. It teaches the \`${PRODUCT.cli}\` command.`,
    `If \`${PRODUCT.cli}\` is not found, run the installer from https://github.com/avivgerz-hue/MarketingAgent (see its README).`,
  ].join("\n");
}

/** The actions for each agent. Pure: nothing is written here. */
export function planInstall(request: InstallRequest): InstallAction[] {
  const { home, projectDir, scope } = request;
  const root = scope === "user" ? home : projectDir;
  const actions: InstallAction[] = [];
  for (const agent of request.agents) {
    switch (agent) {
      case "claude": {
        const to = join(root, ".claude", "skills", PRODUCT.cli);
        actions.push({ kind: "skill", agent, to });
        break;
      }
      case "codex": {
        const to = join(root, ".codex", "skills", PRODUCT.cli);
        actions.push({ kind: "skill", agent, to });
        // Codex reads AGENTS.md: the pointer makes the skill discoverable in a project that has no skills folder
        const file =
          scope === "user" ? join(home, ".codex", "AGENTS.md") : join(projectDir, "AGENTS.md");
        actions.push({ kind: "block", agent, file, text: pointer(to) });
        break;
      }
      case "cursor": {
        const to = join(root, ".cursor", PRODUCT.cli);
        actions.push({ kind: "skill", agent, to });
        actions.push({
          kind: "file",
          agent,
          file: join(root, ".cursor", "rules", `${PRODUCT.cli}.mdc`),
          text: `---\ndescription: Make animated marketing videos locally with ${PRODUCT.name}. Use when asked for a video, animation, motion graphic, launch film or demo.\nalwaysApply: false\n---\n\n${pointer(to)}\n`,
        });
        break;
      }
      case "gemini": {
        const to = join(root, ".gemini", PRODUCT.cli);
        actions.push({ kind: "skill", agent, to });
        const file =
          scope === "user" ? join(home, ".gemini", "GEMINI.md") : join(projectDir, "GEMINI.md");
        actions.push({
          kind: "block",
          agent,
          file,
          text: `${pointer(to)}\n\n@${join(to, "SKILL.md")}`,
        });
        break;
      }
      case "opencode": {
        const to =
          scope === "user"
            ? join(home, ".config", "opencode", "skill", PRODUCT.cli)
            : join(projectDir, ".opencode", "skill", PRODUCT.cli);
        actions.push({ kind: "skill", agent, to });
        const file =
          scope === "user"
            ? join(home, ".config", "opencode", "AGENTS.md")
            : join(projectDir, "AGENTS.md");
        actions.push({ kind: "block", agent, file, text: pointer(to) });
        break;
      }
    }
  }
  return actions;
}

/** Puts the text between markers in a file, replacing an earlier copy, and keeps everything else. */
export function withBlock(existing: string, text: string): string {
  const block = `${BEGIN}\n${text}\n${END}\n`;
  const start = existing.indexOf(BEGIN);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) {
    return existing.slice(0, start) + block + existing.slice(end + END.length).replace(/^\n/, "");
  }
  if (existing.length === 0) return block;
  return `${existing.replace(/\n*$/, "\n")}\n${block}`;
}

export async function applyInstall(
  actions: readonly InstallAction[],
  skillSource: string,
): Promise<void> {
  for (const action of actions) {
    if (action.kind === "skill") {
      await rm(action.to, { recursive: true, force: true });
      await mkdir(dirname(action.to), { recursive: true });
      await cp(skillSource, action.to, { recursive: true });
    } else {
      await mkdir(dirname(action.file), { recursive: true });
      if (action.kind === "file") {
        await writeFile(action.file, action.text);
      } else {
        const existing = await readFile(action.file, "utf8").catch(() => "");
        await writeFile(action.file, withBlock(existing, action.text));
      }
    }
  }
}

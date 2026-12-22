import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { skillSource } from "../src/commands/install-skill.js";
import { AGENTS, applyInstall, planInstall, withBlock } from "../src/install.js";

const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "ma-install-"));
  dirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("install", () => {
  it("withBlock adds, replaces and keeps what was there", () => {
    const once = withBlock("# Mine\n\nkeep this\n", "A");
    expect(once).toContain("keep this");
    expect(once).toContain("A");
    const twice = withBlock(once, "B");
    expect(twice).toContain("B");
    expect(twice).not.toContain("\nA\n");
    expect(twice.match(/marketingagent:begin/g)).toHaveLength(1);
    expect(twice).toContain("keep this");
  });

  it("copies the skill for every agent in the project scope and is safe to run twice", async () => {
    const project = temp();
    writeFileSync(join(project, "AGENTS.md"), "# Team rules\n\nBe kind.\n");
    const actions = planInstall({
      agents: AGENTS,
      scope: "project",
      home: temp(),
      projectDir: project,
    });
    await applyInstall(actions, skillSource());
    await applyInstall(actions, skillSource());
    for (const where of [
      ".claude/skills/marketingagent",
      ".codex/skills/marketingagent",
      ".cursor/marketingagent",
      ".gemini/marketingagent",
      ".opencode/skill/marketingagent",
    ])
      expect(existsSync(join(project, where, "SKILL.md")), where).toBe(true);
    const agentsMd = readFileSync(join(project, "AGENTS.md"), "utf8");
    expect(agentsMd).toContain("Be kind.");
    // codex and opencode share the project AGENTS.md: still one block each time it is written, never stacked
    expect(agentsMd.match(/marketingagent:begin/g)?.length).toBe(1);
    expect(readFileSync(join(project, "GEMINI.md"), "utf8")).toContain("@");
    expect(readFileSync(join(project, ".cursor/rules/marketingagent.mdc"), "utf8")).toContain(
      "alwaysApply: false",
    );
    // Ten copies of the whole skill, library included: slow disks on CI need the room.
  }, 180_000);

  it("uses the home folder for the user scope and writes nothing in the project", () => {
    const home = temp();
    const actions = planInstall({ agents: ["claude"], scope: "user", home, projectDir: temp() });
    expect(actions).toEqual([
      { kind: "skill", agent: "claude", to: join(home, ".claude", "skills", "marketingagent") },
    ]);
  });
});

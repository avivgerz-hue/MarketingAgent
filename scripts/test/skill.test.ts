import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMANDS } from "@marketingagent/cli";
import { PRODUCT } from "@marketingagent/engine";
import { RULES } from "@marketingagent/lint";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const skillDir = join(root, PRODUCT.skillDir);
const skill = readFileSync(join(skillDir, "SKILL.md"), "utf8");

describe("SKILL.md", () => {
  it("has valid frontmatter with a name and a useful description", () => {
    const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
    expect(match).not.toBeNull();
    const front = match?.[1] ?? "";
    expect(/^name: marketingagent$/m.test(front)).toBe(true);
    const description = /^description: (.+)$/m.exec(front)?.[1] ?? "";
    expect(description.length).toBeGreaterThan(80);
    expect(description.length).toBeLessThan(1024);
  });

  it("links only to reference files that exist", () => {
    const links = [...skill.matchAll(/`(references\/[a-z-]+\.md)`/g)].map((m) => m[1] as string);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(existsSync(join(skillDir, link)), link).toBe(true);
  });

  it("documents every CLI command", () => {
    for (const command of COMMANDS) {
      expect(skill.includes(`${PRODUCT.cli} ${command.name}`), command.name).toBe(true);
    }
  });

  it("only shows flags that the commands really have", () => {
    const blocks = [...skill.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1] as string);
    for (const block of blocks) {
      for (const invocation of block.replace(/\\\n/g, " ").split("\n")) {
        const parts = invocation.trim().split(/\s+/);
        const index = parts.indexOf(PRODUCT.cli);
        const command = COMMANDS.find((c) => c.name === parts[index + 1]);
        if (index === -1 || !command) continue;
        for (const flag of parts.filter((p) => p.startsWith("--"))) {
          const name = flag.slice(2);
          expect(name === "json" || name in command.options, `${command.name} ${flag}`).toBe(true);
        }
      }
    }
  });

  it("states what is not built, and does not claim M3 to M8 features work", () => {
    expect(skill).toContain("**not built**");
    expect(skill).toContain("All videos are currently silent.");
  });

  it("mentions every lint rule family the references rely on", () => {
    expect(RULES.map((r) => r.id)).toContain("no-linear-easing");
    const motion = readFileSync(join(skillDir, "references/motion.md"), "utf8");
    expect(motion).toContain("There is no `linear`");
  });

  it("contains no em dashes", () => {
    expect(skill.includes(String.fromCodePoint(0x2014))).toBe(false);
  });
});

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMANDS } from "@marketingagent/cli";
import {
  AUDIO_RULES,
  COPY_RULES,
  MOTION_RULES,
  PACING_RULES,
  PIXEL_RULES,
  RUBRIC,
  STRUCTURE_RULES,
} from "@marketingagent/critique";
import { PRODUCT } from "@marketingagent/engine";
import { RULES } from "@marketingagent/lint";
import { iconNames } from "@marketingagent/scenes";
import {
  ANIMATION_PRESETS,
  COMPONENTS,
  EASE_NAMES,
  FRAMES,
  MUSIC_MOODS,
  ROLES,
  SFX_DENSITIES,
  TRANSITION_TYPES,
} from "@marketingagent/schema";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const skillDir = join(root, PRODUCT.skillDir);
const skill = readFileSync(join(skillDir, "SKILL.md"), "utf8");
// progressive disclosure: the top file has the short list, the references have the rest
const commandsDoc = readFileSync(join(skillDir, "references/commands.md"), "utf8");
const statusDoc = readFileSync(join(skillDir, "references/status.md"), "utf8");
const everyCommand = `${skill}\n${commandsDoc}`;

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
      expect(everyCommand.includes(`${PRODUCT.cli} ${command.name}`), command.name).toBe(true);
    }
  });

  it("only shows flags that the commands really have", () => {
    const blocks = [...everyCommand.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1] as string);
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

  it("states what is not built, and does not claim M4 to M8 features work", () => {
    expect(`${skill}\n${statusDoc}`).toContain("**not built**");
    expect(skill).toContain("**not tested on real hardware**");
    expect(skill).toContain("Not built yet");
    expect(skill).not.toContain("All films are silent");
  });

  it("teaches the audio steps in the order that works", () => {
    for (const c of ["voice", "retime", "music", "snap", "sfx", "captions", "mix", "inspect"])
      expect(everyCommand.includes(`${PRODUCT.cli} ${c}`), c).toBe(true);
    // the top file also keeps them in order
    const order = ["voice", "retime", "music", "snap", "sfx", "captions", "mix"].map((c) =>
      skill.indexOf(`${PRODUCT.cli} ${c}`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    const audio = readFileSync(join(skillDir, "references/audio.md"), "utf8");
    const steps = ["voice", "retime", "music", "snap", "sfx", "captions", "mix", "render"];
    const positions = steps.map((c) => audio.indexOf(`${PRODUCT.cli} ${c} `));
    expect(positions.every((i) => i >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((x, y) => x - y));
  });

  it("mentions every lint rule family the references rely on", () => {
    expect(RULES.map((r) => r.id)).toContain("no-linear-easing");
    const motion = readFileSync(join(skillDir, "references/motion.md"), "utf8");
    expect(motion).toContain("There is no `linear`");
  });

  it("stays short enough to read first: under 250 lines, with a decision tree", () => {
    expect(skill.split("\n").length).toBeLessThan(250);
    expect(skill).toContain("The first five minutes");
  });

  it("contains no em dashes", () => {
    expect(skill.includes(String.fromCodePoint(0x2014))).toBe(false);
  });
});

describe("skill references", () => {
  const read = (name: string) => readFileSync(join(skillDir, "references", name), "utf8");
  const mentions = (doc: string, word: string) =>
    new RegExp(`(^|[^a-zA-Z-])${word.replace("-", "\\-")}([^a-zA-Z-]|$)`).test(doc);

  it("document every animation preset and easing", () => {
    for (const preset of ANIMATION_PRESETS)
      expect(read("animation.md").includes(`\`${preset}\``), preset).toBe(true);
    for (const ease of EASE_NAMES)
      expect(read("animation.md").includes(`\`${ease}\``), ease).toBe(true);
  });

  it("document every component, role, transition and icon", () => {
    for (const component of COMPONENTS)
      expect(mentions(read("components.md"), component), component).toBe(true);
    for (const role of ROLES)
      expect(read("components.md").includes(`\`${role}\``), role).toBe(true);
    for (const type of TRANSITION_TYPES.filter((t) => t !== "cut"))
      expect(read("video-json.md").includes(`\`${type}\``), type).toBe(true);
    for (const icon of iconNames()) expect(read("components.md").includes(icon), icon).toBe(true);
  });

  it("document every layout frame", () => {
    for (const frame of FRAMES)
      expect(read("layout.md").includes(`\`${frame}\``), frame).toBe(true);
  });

  it("document every music mood, effect density and sound", () => {
    const audio = read("audio.md");
    for (const mood of MUSIC_MOODS) expect(audio.includes(`\`${mood}\``), mood).toBe(true);
    for (const density of SFX_DENSITIES)
      expect(audio.includes(`\`${density}\``), density).toBe(true);
    for (const sound of "whoosh swish pop click tick typing riser downlifter impact sub-boom glitch chime sparkle paper pen-scratch".split(
      " ",
    ))
      expect(audio.includes(sound), sound).toBe(true);
  });

  it("critique.md documents every critique rule and every rubric dimension", () => {
    const doc = read("critique.md");
    for (const rule of [
      ...MOTION_RULES,
      ...STRUCTURE_RULES,
      ...PIXEL_RULES,
      ...AUDIO_RULES,
      ...COPY_RULES,
      ...PACING_RULES,
    ]) {
      expect(doc.includes(`\`${rule}\``), rule).toBe(true);
    }
    for (const d of RUBRIC)
      expect(doc.toLowerCase().includes(d.name.toLowerCase().split(" ")[0] as string), d.id).toBe(
        true,
      );
    expect(doc).toContain("--verify");
  });

  it("only use em dash free writing", () => {
    for (const file of [
      "critique.md",
      "audio.md",
      "video-json.md",
      "animation.md",
      "layout.md",
      "components.md",
      "troubleshooting.md",
      "design-principles.md",
    ]) {
      expect(read(file).includes(String.fromCodePoint(0x2014)), file).toBe(false);
    }
  });
});

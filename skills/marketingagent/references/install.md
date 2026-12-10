# Installing

The skill is the folder you are reading. The tool it teaches is the `marketingagent` command, which has to be on the machine too.

## One line

macOS and Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/avivgerz-hue/MarketingAgent/main/scripts/install.sh | sh
```

Windows (PowerShell):

```
irm https://raw.githubusercontent.com/avivgerz-hue/MarketingAgent/main/scripts/install.ps1 | iex
```

It needs git and Node 22 or newer. It clones to `~/.marketingagent`, builds, adds the `marketingagent` command and installs the skill for every supported agent. Then:

```bash
marketingagent doctor --fix
```

## Only the skill

```bash
npx skills add avivgerz-hue/MarketingAgent
marketingagent install-skill --agent claude --scope user
marketingagent install-skill --agent all --scope project --dir .
```

`install-skill` copies the skill and writes the file each tool reads. Run it again after an update: it replaces its own files and keeps yours.

| Tool | Skill folder | Pointer |
| --- | --- | --- |
| Claude Code | `.claude/skills/marketingagent` | none needed, it reads the skill |
| Codex | `.codex/skills/marketingagent` | a marked block in `AGENTS.md` |
| Cursor | `.cursor/marketingagent` | `.cursor/rules/marketingagent.mdc` |
| Gemini CLI | `.gemini/marketingagent` | a marked block in `GEMINI.md` with an `@` import |
| OpenCode | `.opencode/skill/marketingagent` (user: `~/.config/opencode/skill/`) | a marked block in `AGENTS.md` |

User scope puts these under your home folder, project scope under the project. These locations follow each tool's documented conventions and the files are written and tested here; they are **not tested against a running copy of each agent** (see `references/status.md`).

## Fixing the machine

`marketingagent doctor --fix` installs FFmpeg, a browser and pnpm through brew, winget, apt-get (as root only) or corepack, then checks again. Node is never replaced. Anything it cannot do is listed with the line to run yourself.

# MarketingAgent

**Turn one prompt into a finished film. Free. No API key. No GPU.**

Your AI coding agent becomes a motion designer: it writes the scenes, the voice, the music and the sound, renders on your own machine and checks its own work.

https://github.com/user-attachments/assets/4d32758c-3cb4-475a-ade1-ae60334f3f35

*Twenty seconds, with sound. The footage is from other films made with this skill. The voice is a recording, and the music, sound effects, timing and transitions were made by an agent from the spec in [`examples/hero-film`](examples/hero-film).*

[Download the 60 second showreel with sound](https://github.com/avivgerz-hue/marketingagent/releases/download/v1.0.0-rc1/showreel.mp4)

MarketingAgent is an Agent Skill: a `SKILL.md` and a command line that teach Claude Code, Codex, Cursor,
Gemini CLI or OpenCode to work like a motion designer. The agent plans a concept, writes the scenes,
generates a voiceover, music and sound effects on your machine, renders drafts, looks at contact
sheets, fixes what is wrong and masters the film. Nothing leaves your computer.

## One prompt, twelve styles

The same scene, with only `style.pack` changed. Any genre can wear any style.

[![One prompt, twelve styles](https://github.com/avivgerz-hue/marketingagent/releases/download/v1.0.0-rc1/twelve-styles.gif)](https://github.com/avivgerz-hue/marketingagent/releases/download/v1.0.0-rc1/twelve-styles.mp4)

Swiss Minimal, Cinematic Dark, Editorial Serif, Flat Explainer, Neo Brutalist, Paper Cutout,
Playful Cartoon, Retro Synthwave, Soft Gradient SaaS, Terminal Code, Whiteboard Sketch and Y2K Chrome.

## Quickstart

1. **Install it.** You need Node 22 or newer, FFmpeg and Chrome or Chromium.

   ```bash
   curl -fsSL https://raw.githubusercontent.com/avivgerz-hue/marketingagent/main/scripts/install.sh | sh
   ```

   On Windows, use `scripts/install.ps1` from a PowerShell prompt. The installer clones the repository to
   `~/.marketingagent`, builds it, puts `marketingagent` on your path and installs the skill into your
   agents. `marketingagent doctor --fix` installs what is missing.

2. **Ask your agent.** Open it in an empty folder and say:

   > Use the marketingagent skill. Make a 20 second launch video for Tessera, a calendar app that fits your week for you.

3. **Look at the result.** The agent asks a few questions (or answers them itself), then writes the film
   to `renders/`. Say "make it punchier" or "switch to Retro Synthwave and make it vertical" and it
   edits the film as a versioned patch, re-rendering only the scenes that changed.

Sound (voice, music, sound effects, captions) needs one model download, about 350 MB:
`marketingagent doctor --audio --install-models`. A silent film needs nothing extra.

## More than films: it helps you get them seen

The same skill knows your product and your goal. Tell it once, and it writes the posts, checks them and plans the next step.

```bash
marketingagent context init          # who it is for, the promise, the proof, the words to avoid
marketingagent launch "My product" --for hackernews,x,reddit   # a post for each place, with checks
marketingagent goal init "customers" --target 100 --by 2027-06-30   # any number you can count
marketingagent goal next             # what to do this week, and what you learned last week
marketingagent research "habit tracker"   # what is working right now, from public sources
```

## The studio

One skill for marketing, video, motion, 3D, voice, sound and editing. It ships 516 skills from 33 MIT and
Apache 2.0 repositories ([sources and licenses](THIRD_PARTY_NOTICES.md)), a route that says which to read for
each job ([studio.md](skills/marketingagent/references/studio.md)), and the tested engine that does the work.
Scripts that came with those skills have not been run by this project.

```bash
marketingagent library search "3d product lighting"
```

It also edits your own recordings by their words, with a speech model that runs on your machine:

```bash
marketingagent doctor --install-models --speech
```

```bash
marketingagent transcribe talk.mp4 --out talk.json
```

```bash
marketingagent cut talk.mp4 --transcript talk.json --out short.mp4 --fillers --aspect 9:16 --captions neo-brutalist
```

It never posts for you and never logs in to a platform. You read it, you send it.

## Edits are patches

Every change to `video.json` is a version. `marketingagent versions`, `restore <v>` and `diff <a> <b>`
(a side by side sheet of the pictures plus the fields and scenes that changed) are the undo. The
vocabulary of requests the tool understands, "punchier", "calmer", "new CTA", "shorter by 5 seconds"
and 58 more (63 in all), is in [the edits reference](skills/marketingagent/references/edits.md).

[![Three versions](https://github.com/avivgerz-hue/marketingagent/releases/download/v1.0.0-rc1/three-versions.1.gif)](https://github.com/avivgerz-hue/marketingagent/releases/download/v1.0.0-rc1/three-versions.1.mp4)

*One film, then "make it punchier", then "switch to Retro Synthwave and make it vertical".*

## What it makes

| Genre | What you get |
| --- | --- |
| Product launch | Hook, problem, product reveal, features, call to action |
| App demo | A real app, driven and recorded, with cursor and auto zoom |
| Explainer | Flat or whiteboard scenes that build one idea at a time |
| Kinetic type | Words as the whole picture, cut to the beat |
| Vertical short | 9:16 with captions kept clear of platform UI |
| Logo sting | A mark that draws on, with a sonic logo |
| Code walkthrough | Real code, highlighted line by line |
| Data story | Charts that animate toward one number |
| Trailer | Cuts, stingers and a drop |
| Comedy | A setup and a turn, with timing |
| Invitation | Who, what, when and where, nothing else |

Start from real material instead of a prompt:

```bash
marketingagent repo ./my-project            # a 30 second film and a 15 second short from a repository
marketingagent capture ./site --flow flow.yaml    # a web app, driven and recorded
marketingagent screens ./shots/*.png        # a demo from screenshots
marketingagent brand --from https://example.com   # colors and type from a site (authoring time only)
marketingagent logo logo.svg                # a logo sting
```

## What makes it different

- **Free and local.** No accounts, no credits, no network at render time. Every dependency and model is
  MIT, Apache 2.0, BSD, ISC, OFL or CC0, and `pnpm check:licenses` fails CI otherwise.
- **Deterministic.** The same `video.json` and seed give the same frames on the same toolchain. Animations
  are pure functions of time, and a linter enforces that.
- **An eye, not only a renderer.** `marketingagent critique` draws motion strips, attention maps, graphs and
  a spectrogram, because an agent cannot watch a video.
- **Works on a laptop.** A CPU is enough. A 30 second draft takes about 30 seconds on 4 cores, and a
  master without motion blur about 3 minutes (with blur about 8.5 minutes).
  See [docs/PERFORMANCE.md](docs/PERFORMANCE.md) for every number.
- **Agent agnostic.** Every capability is a CLI command with `--json` output.

## How it compares

| | MarketingAgent | Remotion | Motion Canvas / Revideo | Hosted AI video tools |
| --- | --- | --- | --- | --- |
| You write | One sentence, to an agent | React code | TypeScript code | A prompt in a web app |
| Runs | On your machine | On your machine or their cloud | On your machine | In their cloud |
| Cost | Free | Free for individuals and small teams, a company license above that | Free (MIT) | Subscription or credits |
| Sound | Voice, music and effects included | You bring it | You bring it | Varies |
| Output is | A `video.json` you can read, diff and restore | A React project | A TypeScript project | A rendered video |

Remotion, Motion Canvas and Revideo are fine tools for a developer who wants to write animation by hand,
and MarketingAgent does not replace them. See [Remotion's license](https://www.remotion.dev/docs/license),
[Motion Canvas](https://motioncanvas.io) and [Revideo](https://github.com/redotvideo/revideo). The render
engine here is [HyperFrames](https://github.com/heygen-com/hyperframes), an open source HTML to video renderer.
Check each project's current terms before you decide.

## How good is it, honestly

We judge our own films with `marketingagent critique` on 48 briefs, and a change that lowers a brief's
score fails CI. The mean MA Score is **84.7 out of 100** (best 95.3, worst 74.4). Vertical shorts (79.1), kinetic type
(79.6) and logo stings (80.5) are the weakest genres, and comedy, whiteboard and code walkthrough films the strongest. That score is a regression guard
we wrote, not proof that the films are good, and it cannot hear. Per genre results and the bad film museum (films we broke on purpose to
prove the rules catch them) are on the [evals page](https://avivgerz-hue.github.io/MarketingAgent/evals.html).
`docs/PERFORMANCE.md` lists what is slower than we want.

## Docs and contributing

The [documentation site](https://avivgerz-hue.github.io/MarketingAgent/) is built from this repository.
Add a style pack with `marketingagent styles add <git url or folder>`. Read [CONTRIBUTING.md](CONTRIBUTING.md)
for the checklists (style pack, genre, component) and [AGENTS.md](AGENTS.md) for the rules. Security issues:
[SECURITY.md](SECURITY.md). What the tool does and does not send anywhere: [PRIVACY.md](PRIVACY.md).
Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md). What works today: [docs/PROGRESS.md](docs/PROGRESS.md).

Released under the MIT license.

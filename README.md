# MarketingAgent

An open-source skill that lets your AI coding agent make professional animated videos from a
one-line prompt. It runs entirely on your own machine and costs nothing: no accounts, no API
keys, no network calls when it renders.

**Status: in development.** This is the foundation (milestone M1). It can render a title card and
check a project against its rules. It cannot yet make a full video from a prompt. The roadmap is
in [docs/ROADMAP.md](docs/ROADMAP.md), and what works today is in
[docs/PROGRESS.md](docs/PROGRESS.md).

## What it will make

Launch and marketing videos, app demos, flat and whiteboard explainers, kinetic typography,
vertical shorts with captions, animated charts, cinematic trailers, short comedies, code
walkthroughs, logo intros, and invitations. Animated and designed video only, never live-action.

## What works today

```bash
pnpm install
pnpm build
node packages/cli/bin/marketingagent.mjs doctor              # check your machine
node packages/cli/bin/marketingagent.mjs doctor --smoke-test # render a 5 second title card
```

You need Node 22 or newer, pnpm, Chrome or Chromium, and FFmpeg. `doctor` tells you what is
missing and how to install it.

## For contributors and agents

Start with [AGENTS.md](AGENTS.md), then [docs/SPEC.md](docs/SPEC.md). The licensing rules are in
[LICENSES.md](LICENSES.md).

Released under the MIT license.

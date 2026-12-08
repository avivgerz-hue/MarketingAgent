# MarketingAgent

An open-source skill that lets your AI coding agent make professional animated videos from a
one-line prompt. It runs entirely on your own machine and costs nothing: no accounts, no API
keys, no network calls when it renders.

## Features

- **Free and local**: every model and library is permissive, and a render needs no network.
- **Deterministic**: the same video.json and seed give the same frames and the same audio.
- **Real material**: films from your own app, screenshots, logo, brand and repository.
- **One command per job**: each step is a CLI command with `--json` output, for any agent.
- **A real eye**: it draws strips, graphs and attention maps so the agent can look at its work.
- **Runs on a laptop**: a CPU is enough, a GPU only makes it faster.

## What it makes

Launch and marketing videos, app demos with a moving cursor and auto zoom, flat and whiteboard
explainers, kinetic typography, vertical shorts with captions, animated charts, code
walkthroughs, logo stings, and a launch film from any repository.

## Try it

```json
{
  "meta": { "fps": 30, "aspects": ["16:9"] },
  "style": { "pack": "swiss-minimal" },
  "scenes": [
    { "template": "hero-title", "duration": 4,
      "params": { "title": "Meet **Orbit**" } }
  ]
}
```

```console
$ marketingagent check
16:9: ok (0 errors, 0 warnings)
9:16: ok (0 errors, 0 warnings)
```

```bash
pnpm install && pnpm build
alias marketingagent="node $PWD/packages/cli/bin/marketingagent.mjs"
marketingagent doctor                     # check your machine
marketingagent init "My Film" --dir film && cd film
marketingagent render --draft --aspect all
marketingagent sheet                      # a contact sheet to look at
marketingagent render --master --aspect all
```

Start from real material instead:

```bash
marketingagent repo ./my-project          # a 30 second film and a 15 second short
marketingagent capture ./site --flow flow.yaml   # a web app, driven and recorded
marketingagent screens ./shots/*.png      # a demo from screenshots
marketingagent brand --from https://example.com
marketingagent logo logo.svg              # a logo sting
```

Sound (voice, music, effects, captions, a mastered mix) needs one model download:
`marketingagent doctor --install-models`. You need Node 22 or newer, pnpm, Chrome or Chromium and
FFmpeg. `doctor` tells you what is missing and how to install it. The roadmap is in
[docs/ROADMAP.md](docs/ROADMAP.md) and what works today is in [docs/PROGRESS.md](docs/PROGRESS.md).

## For contributors and agents

Start with [AGENTS.md](AGENTS.md), then [docs/SPEC.md](docs/SPEC.md). The licensing rules are in
[LICENSES.md](LICENSES.md).

Released under the MIT license.

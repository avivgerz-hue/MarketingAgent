# MarketingAgent

An open-source skill that lets your AI coding agent make professional animated videos from a
one-line prompt. It runs entirely on your own machine and costs nothing: no accounts, no API
keys, no network calls when it renders.

**Status: in development.** It can make type-led animated films from a `video.json`: scenes,
transitions, a 12 by 12 layout grid that reflows to 16:9, 9:16 and 1:1, a content cache that only
re-renders what changed, and exports to mp4, webm, gif and png. Since M3 they can have a local voice
over, music for the exact length of the film, sound effects placed from the animation, burned in
captions and a mastered mix (-14 LUFS, -1 dBTP), all on a CPU and offline after one model download.
More styles (M4) and genre templates (M5) are not built yet. The roadmap is
in [docs/ROADMAP.md](docs/ROADMAP.md), and what works today is in
[docs/PROGRESS.md](docs/PROGRESS.md).

## What it will make

Launch and marketing videos, app demos, flat and whiteboard explainers, kinetic typography,
vertical shorts with captions, animated charts, cinematic trailers, short comedies, code
walkthroughs, logo intros, and invitations. Animated and designed video only, never live-action.

## What works today

```bash
pnpm install && pnpm build
alias marketingagent="node $PWD/packages/cli/bin/marketingagent.mjs"
marketingagent doctor                     # check your machine
marketingagent init "My Film" --dir film && cd film
marketingagent check                      # does it fit every shape?
marketingagent render --draft --aspect all
marketingagent sheet                      # a contact sheet to look at
marketingagent render --master --aspect all
# with sound (once: marketingagent doctor --install-models). Settings live in video.json:
marketingagent voice && marketingagent music && marketingagent snap
marketingagent sfx && marketingagent captions && marketingagent mix
```

`examples/hello` is a 10 second kinetic typography film you can render the same way.

You need Node 22 or newer, pnpm, Chrome or Chromium, and FFmpeg. `doctor` tells you what is
missing and how to install it.

## For contributors and agents

Start with [AGENTS.md](AGENTS.md), then [docs/SPEC.md](docs/SPEC.md). The licensing rules are in
[LICENSES.md](LICENSES.md).

Released under the MIT license.

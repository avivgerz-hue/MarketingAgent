# examples

Project specs for example videos (inputs only). Rendered videos are never committed to git: each
project's `.gitignore` excludes `renders/`, `exports/` and `.marketingagent/`.

| Example | What it is |
| --- | --- |
| `hello` | A 10 second silent kinetic typography film: "Say it. Show it. Ship it." in three beats and a closing card, in 16:9 and 9:16 |
| `launch-30s` | A 30 second launch teaser for a fictional app with a local voice over, music, sound effects and burned in captions, in 16:9 and 9:16. See its README for the command order |

## Flagships (milestone M5)

One film per genre, each made end to end from the one line prompt in its `prompt.txt` by following
the skill. Specs and sources only; renders and generated audio are ignored by git.

| Example | Genre | Prompt in short |
| --- | --- | --- |
| `product-launch-flagship` | product launch | A 30 second launch for Orbit, a calendar that plans your week |
| `app-demo-flagship` | app demo | Real captured screens, a cursor, zooms and rings: one click fixes a week |
| `explainer-flagship` | explainer | How compound interest works, flat and friendly |
| `kinetic-type-flagship` | kinetic type | A manifesto on the beat of the voice |
| `vertical-short-flagship` | vertical short | Three mistakes that kill your reach, with captions, progress bar and a loop |
| `data-story-flagship` | data story | How remote work settled, from three CSV files |
| `logo-sting-flagship` | logo sting | All six logo reveals on the bar line, then an outro |
| `code-walkthrough-flagship` | code walkthrough | A debounce function typed, focused, diffed and run |
| `marketingagent-launch` | product launch | A launch video for MarketingAgent itself, made last and untuned |

```bash
cd examples/hello
marketingagent check --browser
marketingagent render --master --aspect all
```

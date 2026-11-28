---
name: marketingagent
description: Make professional animated videos (launch videos, demos, explainers, kinetic type, shorts, charts, trailers, logo intros) locally and for free from a one-line prompt. Use when the user asks for an animated or motion graphics video. Never for live-action footage. In this early version only title cards can be built; read "What works today" before promising anything.
---

# MarketingAgent

Free, local, deterministic animated video. You (the coding agent) run a production workflow and
call the `marketingagent` command line tool. No API keys, no accounts, no network at render time.
Animated and designed video only: never live-action or photoreal footage.

## Read this first: what works today

This is milestone M1 of a larger build. Be honest with the user about it.

| Capability | Status |
| --- | --- |
| Check the machine: `doctor`, `doctor --smoke-test` | works |
| Build and render a **title card** (one wordmark, one reveal) in 16:9, 9:16 or 1:1 | works |
| Lint any project against the determinism and quality rules | works |
| Render any HyperFrames style project folder to MP4, WebM or GIF | works |
| Look at frames: `snapshot`, `frames` with contact sheets | works |
| Intake, brief, script, storyboard (done by you, in prose, using the workflow below) | guidance only |
| Style previews and style packs | **not built** (M4) |
| Voice, music, sound effects, captions, loudness mix | **not built** (M3) |
| Multi scene films, transitions, `video.json`, genre templates | **not built** (M2, M5) |
| Edits as versions (`punchier`, `slower`, `switch to retro`) | **not built** (M7) |
| Code walkthroughs, repo to video, characters, trailers | **not built** (M8) |

If the user asks for something marked not built, say so plainly, offer the closest thing that
works today (usually a title card, or a plan they can run later), and do not fake it with
hand-written HTML that skips the checks.

All videos are currently silent.

## Setup

```bash
pnpm install && pnpm build          # once, in the MarketingAgent repository
marketingagent doctor               # or: node packages/cli/bin/marketingagent.mjs doctor
```

If `doctor` reports `[fail]`, show the user the `fix:` lines and stop. Needs Node 22+, Chrome or
Chromium, FFmpeg. Python 3.11 and uv are optional (audio, later).

Every command takes `--json` and prints one document `{ ok, command, version, data | error }`.
Exit codes: 0 success, 1 problem reported, 2 bad usage. Commands never ask questions.

## The workflow (target, with status)

1. **Intake.** At most 3 questions: goal and audience, platform, tone. Skip any the prompt
   already answers. Do not ask about anything else.
2. **Brief.** Write `brief.md` in the project folder: goal, audience, platform, ratios, length,
   tone, key message, call to action.
3. **Style previews** (not built): until M4, choose one look yourself from
   `references/design-principles.md` and tell the user what you chose.
4. **Script to a word budget** (guidance): about 2.3 spoken words per second. Split into beats,
   one idea each.
5. **Audio first** (not built): silent for now. Write the script anyway when the user wants it for
   later.
6. **Storyboard** (guidance): one keyframe per scene. With a single title card the storyboard is
   the card itself.
7. **Build.** Today: `marketingagent title-card`. Everything else is not built.
8. **Draft, lint, look, fix.** Render at `--quality draft`, lint, extract frames, look at them,
   fix, up to 3 passes.
9. **Master.** Render `--quality high`. Make the other ratios the user needs.
10. **Deliver** the file path and three suggested follow ups.

## Commands

### Make a title card

```bash
marketingagent title-card --title "Acme" --tagline "Invoices without the chase" \
  --out ./acme-card --render ./acme-card.mp4 --ratio 16:9 --quality high --json
```

Writes a project folder, lints it (ours and the engine's), and renders when `--render` is given.
`--ratio` is `16:9`, `9:16` or `1:1`. `--duration` defaults to 5 seconds and must be at least 4.
Keep the tagline to about 5 words or the reading time will not fit (see
`references/design-principles.md`). Title and tagline are escaped for you.

### Look at your work (mandatory)

```bash
marketingagent frames ./acme-card.mp4 --at 0.5,1.2,2,4.8 --sheet ./sheet.png --width 480
```

Then open `sheet.png` and look at it. Do not say a video is good until you have. Check: is every
word readable, is there one clear focal point, is anything cut off or off-center, is the last
frame finished. `frames` with no `--at` takes `--count` evenly spaced frames (default 6).

Before rendering, `marketingagent snapshot <project> --at 0.5,2,4` captures frames straight from
the composition, which is faster.

### Lint

```bash
marketingagent lint ./acme-card --json     # our rules + the engine's rules
marketingagent lint --rules                # what each rule is and why
```

Fix every `error`. Weigh each `warning`. Each finding has a `fix:` line. Do not suppress a rule
with `ma-lint-allow` unless the user asked for the thing the rule forbids.

### Render a project

```bash
marketingagent render ./project -o ./out.mp4 --quality draft|standard|high [--format mp4|webm|gif] \
  [--fps 30] [--workers 1] [--start 1 --end 3]
```

`render` lints first and refuses to render when there are lint errors. Use `--workers 1` on weak
machines and `--quality draft` while iterating.

## Rules you must follow

- Never use GSAP, Remotion, CDN scripts, remote fonts or any network request. Never add a
  dependency without the license check in `AGENTS.md`.
- Never use `Math.random`, `Date.now`, timers or CSS transitions in a composition. Use the
  `MA` runtime from `assets/ma-motion.js` (see `references/motion.md`).
- Do not hand-write a composition when a command can make it. If you must write one, read
  `references/composition-format.md` and run `marketingagent lint` on it.
- Never commit video files.
- Do not claim a feature works if the table above says it does not.

## References

- `references/design-principles.md`: the quality bar in short form, for choosing and judging.
- `references/motion.md`: the `MA` runtime API and easing guide.
- `references/composition-format.md`: how a project is structured, and engine gotchas.
- `references/troubleshooting.md`: common failures and the fix for each.

## Delivering

Give the user the path of the final file, the sheet you reviewed, and three follow ups, for
example: "Make a 9:16 version for Reels", "Change the accent color", "Try a longer tagline and
a 7 second duration". Offer only follow ups that work today.

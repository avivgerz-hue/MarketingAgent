---
name: marketingagent
description: Make professional animated videos (product launches, app demos, explainers, kinetic typography, vertical shorts, data stories, logo stings, code walkthroughs) with a local voice, designed sound, music that follows the picture and burned in captions, locally and for free, by deciding a concept, writing a video.json from scene templates and rendering it with the marketingagent command line tool. Use when the user asks for an animated or motion graphics video, with or without sound. Never for live-action footage. It checks and critiques its own work before delivering.
---

# MarketingAgent

Free, local, deterministic animated video. You (the coding agent) decide the idea, write a
`video.json`, check it, render it, look at it, and fix it. No API keys, no accounts, no network at
render time. Animated and designed video only: never live-action or photoreal footage.
The command is `marketingagent` (in the repository: `node packages/cli/bin/marketingagent.mjs`).
Every command takes `--json`, never asks a question, and exits 0 (ok), 1 (problem reported) or 2 (bad use).

## The first five minutes: a decision tree

1. **Is the machine ready?** `marketingagent doctor`. Any `[fail]`: show the `fix:` lines and stop.
   Sound also needs `uv` and `marketingagent doctor --install-models` once (350 MB). No sound needed: skip it.
2. **What did the user ask for?** Run `marketingagent intake "<their brief>"`. It says what the brief
   already answers and lists at most three questions, each with the default it will use.
   - The user said "just make it", or is not there to answer: do not ask. Say the `justMakeIt` line in one
     sentence ("Making a 30 s launch film for X, 16:9 and 9:16, soft-gradient-saas, voice af_heart.") and go on.
   - Otherwise ask only the questions it lists, all at once, defaults shown, and go on with the defaults
     if the answer is "whatever".
3. **Is it something this tool does?** Check the list under "Not built yet" below. If not, say so in
   one line and offer the nearest thing that works. Never fake it with hand written HTML.
4. **Which genre?** `intake` names one. Read `references/genres/<genre>.md` and run
   `marketingagent genres plan <genre> --duration <s>` for the beat list with times.
5. **Is the idea decided?** If you cannot say the hook, the metaphor and why this angle, it is not.
   Go to "Decide" before touching `video.json`. A film with no idea is a slideshow with a voice.

## The workflow

**Decide** (read `references/director.md` first, it has good and bad examples)
1. `marketingagent concepts "<brief>"` writes `concepts.json`: three directions (problem first,
   transformation, bold claim) with real structure from the genre playbook. **You write** each one's title,
   logline, hook (at most 7 words, readable in 1.5 s), visual metaphor, and every scene's copy and spoken line.
   `marketingagent concepts --check` refuses it until the three are real and different.
2. `marketingagent storyboard` draws one board: 6 to 9 captioned keyframes per concept, in each concept's real
   pack. Open `storyboard.png` and look. Choose with the board, give the user the choice if they are there, and
   write one line on why the winner won.
3. `marketingagent concepts --pick <id> --dir my-film` writes the project and its `video.json`.

**Build**
4. Fill and refine `video.json`. Scenes come from templates (`templates list`, `templates show <id>`);
   `references/templates.md`, `video-json.md` and `layout.md` say how. App demos need real screenshots first
   (`references/app-demo.md`). Use `"preset": "auto"` and `"type": "auto"` so the pack's own motion applies.
5. For the hook (or any scene you doubt): `marketingagent variants hook --n 4`, open the strip, pick with your
   eyes and the numbers, `variants hook --apply v3`.

**Sound** (skip for a silent film; `references/audio.md`)
6. In this order: `voice`, `retime` (scenes follow the spoken lines), `music`, `snap`, `sfx`, `captions`, `mix`.
   Each reads its settings from `video.json`. `music` hears the film: it picks a tempo so the cuts land on beats,
   builds into the reveal, drops on it, thins under dense speech, stings on a `logo` hit and resolves on the
   last frame. `sfx` places a sound on every beat of motion and proves each peak lands on its picture.
7. You cannot listen. `marketingagent inspect audio/mix.wav --out review/mix.png` and open the picture.

**Check, look, fix** (`references/critique.md`)
8. `marketingagent check --aspect all`: fit, overlap, reading time, copy craft and pacing. Fix every error.
9. `marketingagent render --animatic` (a fast look at timing and the beat), then `render --draft --aspect all`.
10. `marketingagent critique --aspect all`: findings with scene, element, frame and fix, plus the pictures:
    `timeline.png`, `sheet.png`, `strips/`, `graphs/`, `attention.png`, `audio.png`. **Open every image.** Score
    the rubric in `critique.json` with frame numbers, run `critique --verify`, fix the lowest scores, repeat
    up to three times. The bar is zero errors and a rubric average of 8.5.
11. `marketingagent render --master --aspect all` (minutes; look at drafts first), then `export` what is needed.

**Deliver** (the whole message, in this order)
- The video files (and the concept board when there was a choice).
- One line on the choices made: the concept and why it won, the pack, the voice, the music mood.
- What the measurements say, in numbers: loudness, true peak, sync, critique errors. Never "it sounds good".
- Three specific follow ups that work today, for example "a 15 second cut for TikTok", "the same film in
  paper-cutout", "swap the reveal for variant 3". Not "let me know if you want changes".

## Commands you will use

```bash
marketingagent doctor [--audio] [--install-models]
marketingagent intake "<brief>"                       # at most 3 questions, defaults, the just-make-it line
marketingagent concepts "<brief>" [--n 3] | --check | --pick <id> --dir <folder>
marketingagent storyboard [--concept id,id] [--aspect 9:16] [--out storyboard.png]
marketingagent genres list|show|plan <genre> --duration 30
marketingagent templates list|show <id>|example <id>
marketingagent init "My Film" --dir my-film
marketingagent variants <scene> [--n 4] [--seed 2] [--apply v3]
marketingagent voice | retime [--hold 3] | music | snap | sfx [--classic] | captions | mix | inspect <wav>
marketingagent check [--aspect all] [--browser] | copy
marketingagent render [--animatic|--draft|--master|--4k] [--aspect all] [--no-audio]
marketingagent critique [--aspect all] [--animatic] [--verify]  |  sheet | still --at 3.2 | frames <mp4>
marketingagent export --format mp4|webm|gif|poster | styles list | preview --styles a,b,c | brand logo.svg
```
Run commands inside the project, or pass the folder. `--help` on any command lists its options.
Render output is `renders/<aspect>/<id>-<mode>.mp4`; it carries `audio/mix.wav` and burned in captions when they exist.

## Rules you must follow

- Never use GSAP, Remotion, CDN scripts, remote fonts or any network request. Never add a dependency
  without the license check in the repository's `AGENTS.md`. Never commit video files.
- Never put pixel sizes in `video.json`: layout is grid cells, frames and anchors.
- Never ignore a `check` error. Do not set `layout.overlap` unless the overlap is the design.
- Set `meta.genre`: critique judges pace, beats and calls to action against it.
- `"hold": true` only when the stillness is the point, never to silence a warning.
- Leave the caption band free (rows 10 to 12 on 16:9, rows 9 to 12 in the social frame on 9:16).
- Never say a film is good, clean or fast until `critique` has zero errors and you opened every image it
  wrote. Never say you opened an image you did not. Cite frames for every rubric score under 9.
- Never say a mix sounds good. Say what the measurements and the spectrogram show.
- Do not claim a feature works if "Not built yet" or `references/status.md` says it does not.
- Write for people: concrete nouns and numbers, no filler, no em dashes (`copy` and `check` lint it).

## Not built yet (say so plainly, offer the nearest thing)

Edits as versions ("punchier"), repo to video and product demos from a URL (M9), characters, Lottie,
Three.js scenes and trailers (M10), languages other than English, singing or cloned voices, Rough.js
sketching, short video clips inside devices (screenshot sequences only), GPU voice and music (written, **not
run on real hardware**). The full table of what works is `references/status.md`.

## References (read only what the step needs)

| When | Read |
| --- | --- |
| Deciding the idea, writing the words, choosing by looking | `references/director.md` |
| Starting a genre | `references/genres/<genre>.md` (product-launch, app-demo, explainer, kinetic-type, vertical-short, data-story, logo-sting, code-walkthrough) |
| Building scenes | `references/templates.md`, `video-json.md`, `components.md`, `layout.md`, `animation.md` |
| Real app screenshots | `references/app-demo.md` |
| Choosing or mixing a look | `references/styles.md`, `taste-rules.md`, `design-principles.md` |
| Voice, music, sound effects, mix | `references/audio.md` |
| Judging and fixing a film | `references/critique.md` |
| Something failed | `references/troubleshooting.md` |
| Raw HTML compositions | `references/composition-format.md` |
| What works and what does not | `references/status.md` |

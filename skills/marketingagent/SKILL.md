---
name: marketingagent
description: Make professional animated videos (product launches, app demos from real screenshots, explainers, kinetic typography, vertical shorts with captions, data stories with charts, logo stings, code walkthroughs) with a local voice, music, sound effects and burned in captions, locally and for free, by writing a video.json from scene templates and rendering it with the marketingagent command line tool. Use when the user asks for an animated or motion graphics video, with or without sound. Never for live-action footage. Films come in 16:9, 9:16 and 1:1 in twelve style packs. It checks and critiques its own work (motion graphs, onion skin strips, attention maps, a timeline, a scored rubric) before delivering. Read "What works today" before promising anything.
---

# MarketingAgent

Free, local, deterministic animated video. You (the coding agent) write a `video.json`, check it,
render it, look at it, and fix it. No API keys, no accounts, no network at render time.
Animated and designed video only: never live-action or photoreal footage.

## What works today

This is milestone M7 (in progress: see the not built rows). Be honest with the user about it.

| Capability | Status |
| --- | --- |
| Check the machine: `doctor`, `doctor --smoke-test` | works |
| Make a project: `init`; edit its `video.json` | works |
| Scenes of text, titles, lists, shapes, icons, images and backgrounds on a 12 by 12 grid | works |
| Named animation presets, eased and staggered; a 2D camera per scene | works |
| 21 transitions between scenes (push, wipe, cover, reveal, dissolve, match cut, mask wipe, zoom through, shape morph, whip pan, ink and paper reveals, light sweep, glitch, iris, split open, luma dissolve, blinds, flip, dip, flash) | works |
| 12 style packs (type, palette, motion, transitions, captions, sound) with a design study each; `styles list|show|validate|luts|reference` | works |
| Style previews: the same brief in several packs, or a mix of parts, as one labeled sheet: `preview` | works |
| Brand colors from a logo (SVG, PNG) or hex values, contrast re-checked: `brand` | works |
| Master finishing pass: motion blur, depth of field, color grade, grain, lens effects, parallax camera | works (`render --master`; `--no-finish` to skip) |
| 22 bundled fonts, variable font axes, type engine (optical tracking, balanced breaks, fill to box, hanging quotes), text on a path, new text presets | works |
| A labeled grid video of several films: `grid` | works |
| One `video.json` reflowing to 16:9, 9:16 and 1:1 | works |
| Check every aspect for text that does not fit, overlaps, and text too short to read: `check` | works |
| Draft (540p, 15 fps), master (1080p, 30 or 60 fps) and 4K renders; unchanged scenes reused from a cache | works |
| Look at the work: `sheet`, `still`, `frames` | works |
| Export mp4, webm, a size limited gif, a png frame and a poster | works |
| Timing from word, beat, bar and named markers | works: `voice` and `music` write the markers for you |
| A voice over from a script: 28 English local Kokoro voices, a pronunciation lexicon, exact word times: `voice` | works (needs `doctor --install-models` once) |
| Captions burned in (the spoken word lights up) plus SRT and VTT: `captions` | works |
| Music for the exact length of the film in 8 moods, shaped by an energy curve, with a beat grid: `music` | works on any CPU. The GPU model (ACE-Step) is written but **not tested on real hardware** |
| Cuts moved onto the beat: `snap` | works |
| Sound effects placed from the film's animations, under a density cap: `sfx` | works |
| Mix and master (-14 LUFS, -1 dBTP, music ducked under the voice) with a measured report and a sync check: `mix` | works |
| Picture and spectrogram of any audio, to review it without listening: `inspect` | works |
| Chatterbox voice (GPU), music supplied by the user (beats found), other languages | Chatterbox and your own track: written, lightly tested. Other languages: **not built** |
| Eight genre playbooks (product launch, app demo, explainer, kinetic type, vertical short, data story, logo sting, code walkthrough): beats, pacing, hooks, voice, music, styles, mistakes: `genres list|show|plan|validate` | works |
| 36 scene templates that build a whole scene from a few parameters, laid out for every aspect: `templates list|show|example` | works |
| Devices drawn in code (laptop, phone, tablet, browser) with your screenshots, a gliding cursor, click ripples, zooms and highlight rings | works |
| Real app screenshots captured from a URL, a dev server or a static folder by a list of steps: `capture` | works (needs Chrome). Short clips are screenshot sequences, **not built** as video |
| Charts from CSV or JSON: bar, horizontal bar, line, area, donut, bar race, world map; formatted numbers, highlights, callouts | works. Maps use country names |
| Code in Shiki highlighted editor and terminal windows with typing, line focus, diffs, a file tree, side by side compare; KaTeX math | works for 16 languages (`code-block`) |
| Diagrams (flow, cycle, timeline, stack, comparison) whose steps arrive on the narration | works |
| Logo reveals (stroke draw, shape assemble, mask, glitch, 3D turn, particle form) landing on a downbeat, with an outro | works. The 3D turn is a CSS 3D extrusion, **not Three.js** |
| Vertical shorts: hook, beat and loop cards inside the social safe zone, a film wide progress bar, `check --platform tiktok|reels|shorts` and `safezones overlay` | works. The platform areas are approximate (data/safe-zones.json) |
| See and measure a film: `critique` writes `critique/` with a contact sheet, onion skin motion strips, motion graphs, attention maps, a whole film timeline, the audio picture and `critique.json` | works |
| Motion lint from the animation plans without rendering: simultaneous starts, linear easing, dead air, too busy, missing exits, overlapping tweens, direction, focal conflict, off beat cuts, energy curve | works |
| Pixel lint on the rendered frames: black, frozen and flickering frames, real text contrast, clipped text, platform safe zones, banding, shimmer, small logos | works (shimmer needs a draft, not an animatic) |
| Structure lint: wall of text, short scenes, missing call to action, no hook, fonts, colors, orphans, transition speeds, caption collisions | works |
| A rubric of ten dimensions for your own vision pass, checked by `critique --verify` | works. You score it; the tool checks that you looked and cited frames |
| Evals (`pnpm eval`: 40 briefs, the MA Score, a baseline that only moves up) and a museum of 30 bad films | works (in the repository, for people changing the tool) |
| Edits as versions ("punchier", "switch to retro") | **not built** (M11). Edit `video.json` yourself |
| Repo to video, product demos from a URL, brand to video | **not built** (M9) |
| Characters, Lottie, Three.js scenes, trailers | **not built** (M10) |
| Animation principles from a motion vector per pack (anticipation, spring settle, follow through, secondary motion, arcs, squash and stretch, drag, handheld) | works; see `references/animation.md` |
| A choreographer that orders, times and directs entrances and exits, with its reasons in `motion.json` | works for layers whose `in` has no `at` |
| Layer `key` and three object transitions: `magic-move`, `zoom-into`, `carry` | works |
| 44 kinetic typography animators (`animate`), `marketingagent animators list|show` | works |
| Shape morphing (`reshape`), liquid blobs, shape reveals, a true luma matte for `luma-dissolve` | works |
| Camera: multiplane parallax by `depth`, focus pull, whip pan blur, seeded handheld | works |
| Callouts, an illustration kit (96 objects, 12 poses, isometric blocks), marketing cards, shader backgrounds (CPU, three quality levels): `components`, `components --sheet --pack <id>` | works |
| Device toasts, scroll, modals, a desktop app window and a terminal window; stacked bars, a progress ring, chart readability checks; icon morph | works |
| Lottie import, Rough.js sketching (the Whiteboard pack uses our own seeded wobble) | **not built** |

If the user asks for something marked not built, say so plainly and offer the closest thing that
works today. Do not fake it by hand writing HTML that skips the checks.

## Setup

```bash
pnpm install && pnpm build          # once, in the MarketingAgent repository
marketingagent doctor               # or: node packages/cli/bin/marketingagent.mjs doctor
```

If `doctor` shows `[fail]`, show the user the `fix:` lines and stop. It needs Node 22+, Chrome or
Chromium and FFmpeg. For sound, also `uv` and a one time `marketingagent doctor --install-models`
(about 350 MB). `marketingagent doctor --audio` shows what is ready. A silent film needs none of that. Every command accepts `--json` and then prints one document
`{ ok, command, version, data | error }`. Progress goes to stderr as one JSON event per line.
Exit codes: 0 success, 1 problem reported, 2 bad usage. Commands never ask questions.

## The workflow

1. **Intake.** At most 3 questions: goal and audience, platform, tone. Skip any the prompt already
   answers. Ask nothing else. Then **pick the genre** from the prompt (`marketingagent genres list`)
   and read `references/genres/<genre>.md`: it says how a professional makes that kind of film. Run
   `marketingagent genres plan <genre> --duration 30` for a beat by beat scene list with lengths.
2. **Make the project.** `marketingagent init "My Film" --dir my-film`, then work inside it.
   **Choose the style by looking.** Put the headline in the first scene, then
   `marketingagent preview --styles a,b,c,d` with four packs that fit the brief, open the sheet,
   and let the user choose (`references/styles.md`). Write animations as `"preset": "auto"` and
   transitions as `"type": "auto"` so the pack's own motion applies.
3. **Write the script as beats.** One idea per beat. Count words against the time: a viewer needs
   `max(1.5, 2 x words / 3.3)` seconds of still, readable text. Two bold words need 1.5 s. With a
   voice, the script is the lines in `audio.voice.lines`; run `marketingagent voice` now, because
   its word times set the timing of everything else (`references/audio.md`).
4. **Edit `video.json`.** Build each scene from a template where one fits:
   `{ "id": "hook", "template": "hero-title", "params": { "title": "Meet **Orbit**" } }`.
   `marketingagent templates list` shows them all; `templates show <id>` shows the params and a
   working example. Time a template's parts to the voice with `{ "word": 12 }` in the params
   that take a time (`at`), and give scenes explicit `start` and `duration`. Hand written
   `layers` still work for anything a template does not cover: read `references/templates.md`,
   `references/video-json.md`, `references/components.md`, `references/animation.md` and
   `references/layout.md`. App demos need real screenshots first (`references/app-demo.md`).
5. **Sound** (skip for a silent film): `music`, then `snap`, `sfx`, `captions`, `mix`, in that
   order, each reading its settings from `video.json`. Read the mix report and run `inspect` on the
   voice, the music and the mix. `references/audio.md` has the details and the review checklist.
6. **Check.** `marketingagent check`. It builds the film in every aspect and reports text that does
   not fit, layers that overlap, text on screen too briefly, and animations that collide. Fix every
   error. Weigh every warning. Add `--browser` for a real browser audit (layout, text contrast).
7. **Draft and critique.** `marketingagent render --draft`, then `marketingagent critique`. It
   writes `critique/` (read `references/critique.md`): findings with the scene, element, frame and
   fix; `timeline.png`, `sheet.png`, `strips/`, `graphs/`, `attention.png`, `audio.png`. Fix every
   error and weigh every warning first. Do this for `--aspect all` before delivering.
8. **The vision pass.** Open **every** image critique wrote, one at a time, and look: the timeline
   for pace, hook and cut placement, the sheet for layout and type, the strips and graphs for how
   things move and ease, the attention map for focal conflicts, the audio picture for the mix.
   Fill in the rubric in `critique.json` (ten dimensions, 0 to 10, frame numbers for every score
   under 9), run `marketingagent critique --verify`, fix what you scored lowest, and critique again.
   Up to three passes. The bar is zero errors and a rubric average of 8.5. Re-renders reuse every
   scene you did not change.
9. **Master.** `marketingagent render --master --aspect all` adds the finishing pass (motion blur,
   depth of field, grade, grain). It costs minutes: look at drafts first. Look at `still --at <s> --master`
   for the moments that matter.
10. **Export** what the user needs: `export --format mp4|webm|gif|poster`.
11. **Deliver** the file paths and three follow ups that work today.

## Commands

```bash
marketingagent init "My Film" --dir my-film
marketingagent animators list
marketingagent animators show scramble
marketingagent components
marketingagent components --sheet [--pack soft-gradient-saas] [--aspect 16:9|9:16|1:1] [--master] [--out sheet.png]
marketingagent genres list
marketingagent genres show product-launch
marketingagent genres plan vertical-short --duration 30
marketingagent genres validate
marketingagent templates list [--genre explainer]
marketingagent templates show chart
marketingagent templates example hero-title
marketingagent capture capture.json [--out captures]
marketingagent safezones list
marketingagent safezones overlay frame.png --platform tiktok [--out frame.safe.png]
marketingagent voice [--list] [--voice af_heart] [--speed 1]
marketingagent music [--list] [--mood lo-fi] [--bpm 100] [--seed 3] [--provider auto|procedural|acestep]
marketingagent snap [--tolerance 0.15] [--dry-run]
marketingagent sfx [--list] [--density sparse|normal|rich|off]
marketingagent captions [--aspect 16:9|9:16|all]
marketingagent mix [--target social|streaming|broadcast|podcast] [--no-verify]
marketingagent inspect audio/mix.wav --out review/mix.png
marketingagent doctor --audio [--install-models]
marketingagent styles list [--fonts]
marketingagent styles validate [pack]
marketingagent preview --styles swiss-minimal,cinematic-dark [--scene hook] [--at 2.5] [--master] [--motion 3] [--out sheet.png]
marketingagent brand logo.svg [--colors "#ff5a2c,#1f6feb"] [--pack swiss-minimal] [--apply]
marketingagent grid a.mp4 b.mp4 --labels A,B [--columns 2] [--title "One prompt"] [--size 1920x1080] [--out grid.mp4]
marketingagent check [--style cinematic-dark] [--aspect 9:16|all] [--browser] [--platform tiktok|reels|shorts|all]
marketingagent render [--style cinematic-dark] [--animatic|--draft|--master|--4k] [--no-finish] [--aspect 16:9|9:16|1:1|all] [--fps 30] [--workers 1] [--force] [--no-audio] [--output out.mp4]
marketingagent critique [--scene hook] [--aspect 16:9|9:16|1:1|all] [--no-render] [--no-images] [--animatic] [--platform tiktok|reels|shorts|all] [--verify]
marketingagent sheet [--aspect all] [--at 1.5,4,7] [--out sheet.png]
marketingagent still --at 3.2 [--aspect 9:16] [--master] [--out frame.png]
marketingagent export --format gif --aspect 16:9 [--max-mb 8] [--gif-width 640] [--gif-fps 15]
marketingagent frames out.mp4 --at 1,2,3 --sheet frames.png
marketingagent lint ./some-html-project
marketingagent render-html ./some-html-project -o out.mp4
marketingagent title-card --title "Acme" --tagline "Invoices without the chase" --render card.mp4
marketingagent snapshot ./some-html-project --at 0.5,2
```

- Run project commands inside the project folder, or pass the folder as the first argument.
- `render` defaults to `--draft`. Use `--master` for delivery and `--workers 1` on weak machines.
- Render output is `renders/<aspect>/<id>-<mode>.mp4`. Exports go to `exports/`. If `audio/mix.wav`
  exists, every render has it as AAC sound and the burned in captions; `--no-audio` leaves it out.
- Draft renders are for iterating; judge grain and blur at `--master`. `--animatic` (270p, 10 fps) is
  the fastest look, for timing and structure.
  `--style <pack>` on `render`, `check`, `sheet`, `still` and `export` tries a pack without editing the file.
- `render-html`, `lint`, `snapshot` and `title-card` work on raw HTML compositions. Prefer
  `video.json` for anything with more than one scene.

## Rules you must follow

- Never use GSAP, Remotion, CDN scripts, remote fonts or any network request.
- Never add a dependency without the license check described in the repository's `AGENTS.md`.
- Never put pixel sizes in `video.json`. Layout is grid cells, frames and anchors.
- Never ignore a `check` error. Do not set `layout.overlap` unless the overlap is the design.
- Never commit video files.
- Do not claim a feature works if the table above says it does not.
- Never say a mix sounds good. Say what the measurements and the spectrogram show.
- Never say a film is good, or fast, or clean, until `critique` has zero errors and you have opened
  every image it wrote. Never say you opened an image you did not. Score the rubric from what you
  saw, and cite frames for every score under 9.
- Set `meta.genre` in `video.json`: critique judges pace, beats and calls to action against it.
- Use `"hold": true` on a scene only when the stillness is the point, never to silence a warning.
- Leave the caption band free (rows 10 to 12 on 16:9, rows 9 to 12 in the social frame on 9:16).

## References

- `references/genres/<genre>.md`: one per genre (product-launch, app-demo, explainer, kinetic-type,
  vertical-short, data-story, logo-sting, code-walkthrough): approach, structure, hooks, mistakes.
- `references/templates.md`: every scene template, what it is for, its params, and how to time it.
- `references/app-demo.md`: capturing real screenshots and turning them into a demo.
- `references/styles.md`: the twelve packs, previews, mixes, brand colors and the finishing pass.
- `references/taste-rules.md`: what is enforced for you, and what is left to your judgment.
- `references/video-json.md`: the file format, timing anchors, markers, transitions, a full example.
- `references/components.md`: text, title, list, shape, icon, image, background, the type roles, callouts, illustrations, cards, shaders, and how to see them all (`components --sheet`).
- `references/animation.md`: every preset, its units and parameters, easing, staggers, the camera, the animation principles, the choreographer, continuity across cuts, and the 44 text animators with a still strip each.
- `references/audio.md`: voice, captions, music, sound effects, mix, and how to review sound you cannot hear.
- `references/layout.md`: the grid, safe frames, anchors, and how to reflow to 9:16 and 1:1.
- `references/design-principles.md`: the quality bar in short form, and how to judge a render.
- `references/composition-format.md`: raw HTML compositions and engine gotchas.
- `references/critique.md`: the critique command, the vision pass, how to read each image, every rule and its fix, the rubric.
- `references/troubleshooting.md`: common failures and their fixes.

## Delivering

Give the user the paths of the final files and the sheet you reviewed, and offer three follow ups,
for example: "Make a 1:1 version", "Swap the accent color", "Export a GIF of the first beat".
Offer only follow ups that work today.

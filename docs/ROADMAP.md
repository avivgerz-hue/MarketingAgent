# Roadmap

Each milestone is one or more sessions. A milestone is done when its exit criteria pass and the
session ends with a real video, as the Definition of Done in [AGENTS.md](../AGENTS.md) requires.
Progress is tracked in [PROGRESS.md](PROGRESS.md).

## M1 Constitution (done)

Rules, docs, monorepo skeleton, the engine seam over HyperFrames, the motion runtime, the first
scene, the linter core, `marketingagent doctor` and its smoke test, CI, license enforcement.

Exit: install, lint, typecheck and tests pass; doctor reports correctly; the smoke test renders a
5 second title card; a new contributor can read AGENTS.md and SPEC.md and know what to build next.

## M2 Render core (done)

Make rendering robust and fast on any machine.

- Project model: a work folder per video (`brief.md`, `video.json` placeholder, `scenes/`,
  `renders/`, `versions/`), with `marketingagent init`.
- Scene composition: several scenes in one film, transitions between them, a cut list, scene
  level render cache keyed by content hash.
- Multi aspect ratio: one project to 16:9, 9:16, 1:1 and GIF. Responsive scene layout helpers.
- Draft and master presets, resumable renders, progress in `--json`, worker auto tuning from
  `doctor`, a low memory mode for 2 core, 4 GB machines.
- Cross platform: run the smoke test on macOS and Windows in CI and fix what breaks.
- Decide, with measurements, whether the HyperFrames adapter is enough or the Playwright and
  FFmpeg fallback is needed. Benchmarks recorded in DECISIONS.md.
- Motion runtime: add adapters for canvas and Three.js seek, `splitText` by lines, path drawing.

Exit: a 3 scene film with transitions renders in all four formats on Linux, macOS and Windows CI.

Delivered in M2: everything above except the items below, which carry forward. Carried forward:
a benchmark on a 2 core, 4 GB machine and the fallback engine decision, observing the macOS and
Windows CI runs, 4K timing, and motion adapters for canvas and Three.js seeking.

## M3 Audio

Voice, music, SFX, timing and mix, all local.

- `audio/` commands: `voice` (Kokoro-82M), `align` (faster-whisper or whisper.cpp word
  timestamps), `music` (procedural composer, optional ACE-Step 1.5 on GPU), `sfx` (synthesizer),
  `mix` (FFmpeg: ducking, loudness to -14 LUFS and -1 dBTP), `measure`.
- Timing grid: word timestamps to scene boundaries, beat snapped cuts.
- Captions from word timestamps (burned in and `.srt`).
- Model download command, with license verification recorded in LICENSES.md. Models never
  download as a side effect.
- Chatterbox optional on GPU. Everything must still work on CPU.

Exit: a 20 second narrated film with music and SFX hits -14 LUFS within 1 LU and under -1 dBTP,
captions line up with speech, on a CPU only machine.

Delivered in M3 (see PROGRESS): Kokoro voice with exact word times (no faster-whisper needed),
captions, a procedural composer on CC0 samples in 8 moods, beat detection, 15 synthesized sound
effects with placement rules, the mix and master with a measured report and a sync check, beat
snapping, and `doctor --install-models`. Carried forward: ACE-Step and Chatterbox on real GPU
hardware, the letter to sound fallback, and non English voices.

## M4 Design system

Style packs and tokens.

- `styles/<pack>/style.json` schema and validation, OKLCH palettes with computed contrast checks,
  type scales, grid per ratio, motion tokens, shape tokens.
- Six packs: warm editorial, clean product, bold poster, retro, playful flat, dark cinematic.
- Bundled OFL fonts for each pack, recorded in LICENSES.md.
- Style preview command: same hero frame in 3 or 4 packs as a contact sheet.
- Component library: headline, subhead, bullet reveal, stat counter, quote, logo lockup, device
  frame, browser frame, terminal, icon set (Lucide, Phosphor).

Exit: the same scene renders convincingly in all six packs, and a pack swap is one parameter.

## M5 First eight genres

Playbooks, templates and schemas for: product launch, app demo, flat explainer, whiteboard
explainer, kinetic typography, vertical short, data chart story, logo intro and outro.

- `video.json` schema v1 and `marketingagent build`.
- Script to word budget, beat splitting, storyboard keyframes.
- Each genre has three reference films in `examples/` (specs only, never video files in git).
- D3 and Rough.js adapters.

Exit: for each genre, a one line prompt produces a lint clean film using the full workflow.

## M6 The Eye (this program starts here)

Until M6 an agent judged a film from a contact sheet, so it could not see motion, timing or sound.
After M6 it can see and measure everything, and every later session has to prove quality went up.

- Motion data (`motion.json`) computed from the compiled animation plans without rendering.
- Motion lint (11 rules) and pixel lint (black, frozen, flicker, real text contrast, clipped text,
  safe areas, banding, shimmer, logo size).
- `marketingagent critique`: contact sheet, onion skin motion strips, motion graphs, attention heat
  maps, a whole film timeline, audio pictures, and `critique.json` with a rubric for the vision pass.
- The ten dimension rubric in `docs/QUALITY_BAR.md`, taught step by step in the skill.
- `evals/`: 40 or more briefs, `pnpm eval`, the MA Score, a committed baseline and a ratchet test.
- A museum of 25 or more deliberately bad films that must each fail with a fixable message.
- A perceptual hash regression suite for the example films.

Exit: every bad film fails with the right message, every shipped example passes clean, the full eval
runs end to end with a committed baseline, and the motion score cap is gone from STYLE_REVIEW.md.

## M7 Motion craft and visual vocabulary

Motion that a professional would sign off, measured by the eye M6 built.

- A vocabulary of motion: anticipation, follow through, overlap, squash and stretch, arcs, secondary
  motion, settle, ease families per mood, all as presets and tokens, each with a graph in the skill.
- A visual vocabulary: composition templates (rule of thirds, golden section, asymmetric hero, scale
  contrast), hierarchy recipes, color scripts across a film, texture and grain systems.
- Lottie import, Rough.js and D3 adapters, canvas seek adapters (carried from M2 and M5).
- Every new preset ships with its graph, a lint rule where a rule can exist, and an eval brief.

Exit: eval MA Score rises on the full suite, and the motion dimension of the rubric averages 8.5 or
more on the twelve packs.

## M8 The Director and sound

An agent that plans a film the way a director does, and sound that is designed rather than placed.

- `director`: a shot list from the brief and the genre playbook (purpose, camera, energy, sound per
  shot), checked against the energy curve targets by the critique.
- Sound design: foley layers, risers and impacts timed to the picture, room tone, stingers, ducking by
  importance, music that follows the shot list (sections that match the story), stems export.
- Script to word budget, beat splitting and storyboard keyframes (from the old M5 list).
- ACE-Step and Chatterbox verified on real GPU hardware when a runner is available (carried).

Exit: the `sound` and `rhythm and sync` rubric dimensions average 8.5 or more, with measured cut on
beat error under 25 ms and loudness within 0.5 LU.

## M9 Real material (product demos, brand and repo to video)

Films made from what a person already has.

- Product demos from a running app or a URL (capture with phone viewports, cursor choreography,
  zoom to detail, redaction of secrets).
- Brand to video: a logo, a site, a palette and a voice become a pack and a film.
- Repo to video: a README, a commit history and a diff become a code walkthrough or a release film.
- Screenshots and recorded footage as layers, with the same checks as anything else.

Exit: three real products and three real repositories each produce a lint clean film from one prompt.

## M10 Cinematic, 3D and characters

The hard genres from the old M8.

- Cinematic trailer and title sequence, depth, light and camera language.
- Three.js scenes that seek deterministically (software rasterizer path tested for repeatability).
- Comedic and character shorts: simple rigged or sprite characters, timing led jokes.
- Invitation and greeting videos with names, dates and places as variables.

Exit: each has a playbook, templates, references, eval briefs and at least one lint clean example.

## M11 Edits, speed and launch

The old M7 and M9 together, plus speed.

- Edit model: patches, versions, scene level re-render, restore. Vocabulary maps ("punchier",
  "slower", "switch to retro") in `references/edits.md`. Install helpers for Claude Code, Codex, Cursor
  and Gemini CLI. Tests with real agents on real prompts, failures recorded in evals.
- Speed: profile the scene cost (18 tile scenes at 2.7 fps at master), cheaper blur and finishing,
  a 2 core and 4 GB benchmark, the fallback engine decision, 4K timing, macOS and Windows CI observed.
- Launch kit: README with real films, documentation site in `site/`, install script, contribution
  guide, issue templates, a showcase gallery hosted outside git, changelog, release automation,
  security and privacy statement, a public eval report.

Exit: ten consecutive real prompts produce a finished video with no human help beyond the intake
questions, ten edit requests each change only what was asked, and a stranger installs from the README
in under 10 minutes.

## Ratchet rounds (repeating, after M11)

Each round: run `pnpm eval --subset full`, pick the three lowest scoring briefs or the weakest rubric
dimension, make a change that fixes the cause (a template, a token, a lint rule, a skill paragraph),
run the eval again, and only then `pnpm eval:accept`. A round that lowers any score does not merge.
The baseline only moves up. Every round also adds one bad film to the museum for any new kind of
failure it discovers.

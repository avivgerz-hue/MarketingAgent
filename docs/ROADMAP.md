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

## M6 Quality department

Make taste enforceable.

- Lint rules from section 10 of SPEC.md: timing, type size, contrast, safe areas, layout, color
  rules, audio loudness, black and frozen frame detection, clipped text.
- Motion metadata emitted by scenes so timing rules can be checked without rendering.
- `marketingagent critique`: produces the contact sheet and a rubric for the agent's own vision
  pass. `evals/` with fixed prompts and expected properties.
- Regression suite of rendered frames compared by perceptual hash.

Exit: deliberately bad videos fail with specific, fixable messages, and every shipped film from
M5 passes clean.

## M7 Skill layer and edits

- `video.json` edit model: patches, versions, scene level re-render, restore.
- Vocabulary maps for "punchier", "slower", "more playful", "switch to retro" and others,
  documented in `references/edits.md`.
- Skill polish: intake, brief, previews, delivery with three follow ups. Install helper for
  Claude Code, Codex, Cursor and Gemini CLI.
- Test the skill with real agents on real prompts and record failures in evals.

Exit: ten consecutive real prompts produce a finished video without human intervention beyond the
three intake questions, and ten edit requests each change only what was asked.

## M8 Hard genres

Cinematic trailer and title sequence, comedic and character shorts, code walkthrough (Shiki,
KaTeX), repo to video, invitation and greeting videos, Lottie import, Three.js scenes.

Exit: each has a playbook, templates, references and at least one lint clean example.

## M9 Launch kit

README with real films, a documentation site in `site/`, an install script, contribution guide,
issue templates, a showcase gallery (hosted outside git), a changelog, release automation,
security and privacy statement (no network, no telemetry), and a public evals report.

Exit: a stranger installs it from the README in under 10 minutes and gets a finished video.

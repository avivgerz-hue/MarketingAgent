# AGENTS.md

You are working on MarketingAgent: an open-source Agent Skill that lets any AI coding agent
(Claude Code, Codex, Cursor, Gemini CLI and others) produce animated videos at the level of a
skilled professional motion designer, from a one-line prompt, entirely on the user's own machine,
for free. Read this file first, then [docs/SPEC.md](docs/SPEC.md), then
[docs/PROGRESS.md](docs/PROGRESS.md) to see what to build next.

## Non-negotiable rules

1. **Free forever and local.** No paid APIs, no API keys, no network calls at render time. Every
   dependency and model must be MIT, Apache 2.0, BSD, ISC, OFL or CC0. Never add Remotion or GSAP
   (their license terms conflict with our goals). Before adding any dependency, check its license,
   pin the exact version, and record it in [LICENSES.md](LICENSES.md). `pnpm check:licenses`
   fails CI otherwise.
2. **Deterministic.** The same video.json and seed give the same frames and audio. Animations are
   pure functions of time: no `Math.random` without a seeded generator, no `Date.now`, no
   `requestAnimationFrame` loops, no CSS transitions that run on wall-clock time. The linter
   (`marketingagent lint`) enforces this.
3. **Agent-agnostic.** Every capability is a CLI command, non-interactive, with `--json` output.
   Skill files teach when and why to call them. Nothing may depend on one vendor's agent features.
4. **Graceful on weak hardware.** A CPU-only laptop must produce a complete video. GPUs only
   improve quality or speed. Never make a feature require a GPU.
5. **Look at your work.** Whenever you render something, extract frames with ffmpeg and inspect
   them visually before claiming it works (`marketingagent frames <video> --sheet sheet.png`, then
   open the image). A passing test is not proof that a video looks right.
6. **The skill is the product.** `skills/marketingagent/SKILL.md` and its references must always
   describe exactly what works right now, and mark what does not exist yet. Every session updates
   them.
7. **Every session ends by making a real video** with the current skill and sending it to the
   owner. See the Definition of Done below. It is the standard for all future sessions.
8. **Commits:** small, conventional commit messages (`feat(engine): ...`, `fix(lint): ...`). No AI
   attribution lines, co-author trailers or session links in commits, PRs or comments. Never commit
   video files to git (`.gitignore` and `pnpm check:repo` enforce it).
9. **User-facing writing:** clear, specific, no em dashes. `pnpm check:repo` fails on them.

## Repo map

| Path | What it is |
| --- | --- |
| `packages/engine` | `RenderEngine` interface (`renderFrames`, `renderVideo`, `renderStill`, `audit`, `fingerprint`), the HyperFrames adapter, JSON progress events, media tools (ffprobe, frames, frame hashing), the system doctor, and the product name constant (`product.ts`) |
| `packages/schema` | zod schemas for `video.json` and style packs, JSON Schema export, timing and marker resolution, hashing |
| `packages/motion` | Deterministic motion runtime: `Timeline`, easings and springs, staggers, counters, path drawing, camera, data driven presets, transitions, seeded random. Built into one browser file, `ma-motion.js` |
| `packages/scenes` | Style packs, font registry, compile time text measurement (fontkit), the 12 by 12 layout solver, the components (text, title, list, shape, icon, image, background), and the M1 `title-card` |
| `packages/compiler` | `video.json` to one composition per scene, content hashes, segments (scene bodies and transitions), stitched render projects |
| `packages/project` | Project folders, `init`, render modes, the clip cache, rendering, stills, contact sheets, exports |
| `packages/lint` | The video linter: parses HTML, JS and CSS and enforces the determinism and quality rules |
| `packages/critique` | The eye: motion lint (from `motion.json`), structure lint, pixel lint, audio measurements, the charts (strips, graphs, attention, timeline), the rubric, the MA Score, perceptual hashes |
| `packages/cli` | The `marketingagent` command (`init`, `intake`, `concepts`, `storyboard`, `variants`, `retime`, `copy`, `capture`, `screens`, `demo`, `logo`, `repo`, `init-action`, `badge`, `render`, `still`, `sheet`, `export`, `check`, `critique`, `styles`, `preview`, `brand`, `grid`, `voice`, `lexicon`, `captions`, `music`, `snap`, `sfx`, `mix`, `inspect`, `doctor`, `lint`, `render-html`, `snapshot`, `frames`, `title-card`, `library`, `tighten`, `transcribe`, `cut`) |
| `schemas/` | Generated JSON Schemas. A test fails when they drift from the zod source |
| `audio/` | Python 3.12 project (uv): voice (Kokoro, lexicon, G2P, alignment), speech recognition for user recordings (Whisper), captions, the music composer and beat tools, the SFX synthesizer and placement, the FFmpeg mix and measurements, and the CC0 sample pack. Called by the Node CLI as `python -m marketingagent_audio <command> --json` |
| `styles/` | One folder per style pack (`tokens.json`, `motion.json`, `audio.json`, `caption.json`, `grade.cube`, `README.md`), the reference film (`reference/`), bundled fonts (`fonts/`, with `fonts.json`), icon license (`icons/`) |
| `genres/` | Genre playbooks (`playbook.json` per genre, with pacing: beats on cuts, dead air allowance) |
| `examples/` | `hello`: a 10 second silent kinetic typography film. `launch-30s`: a 30 second voiced, scored, captioned launch teaser. Specs only, renders and generated audio are ignored by git |
| `evals/` | 48 briefs, `pnpm eval`, the MA Score and its committed baseline, the ratchet, the bad film museum (`evals/bad`), perceptual hashes of the examples |
| `site/` | Reserved. See the README |
| `skills/marketingagent/` | The installable Agent Skill: `SKILL.md` and `references/` |
| `docs/` | `SPEC.md`, `QUALITY_BAR.md`, `ROADMAP.md`, `PROGRESS.md`, `DECISIONS.md` |
| `scripts/` | Repo checks: licenses, hygiene, determinism, offline render proof, icon vendoring |

The product name and CLI command live in one constant, `PRODUCT` in
`packages/engine/src/product.ts`. Never write them as string literals in source files (a test
fails if you do).

## How to run everything

Requirements: Node 22 or newer, pnpm 10, Chrome or Chromium, FFmpeg. Optional (for sound): uv, which fetches Python 3.12.

```bash
pnpm install
pnpm build            # tsc for every package, plus the browser motion bundle
pnpm lint             # biome + repo hygiene (videos, em dashes, placeholders, attribution)
pnpm typecheck
pnpm test             # builds first, then runs every test, including a real render
pnpm check:licenses   # license allowlist, exact pins, LICENSES.md in sync
pnpm check:offline    # renders the smoke test with the network removed (Linux)
pnpm check:determinism # the same frame in two processes has identical pixels
pnpm doctor           # what is installed, with fix steps
pnpm smoke            # doctor + renders a 5 second title card and verifies the pixels
pnpm eval             # the quick eval subset against evals/baseline.json (fails on a regression)
pnpm eval --subset full   # all 48 briefs;  pnpm eval:accept raises the baseline
pnpm eval:museum      # the bad film museum
```

Python audio project:

```bash
cd audio && uv sync && uv run pytest && uv run ruff check . && uv run ruff format --check .
marketingagent doctor --audio --install-models   # the voice model, once (about 350 MB)
```

Making a film (this is what the skill teaches, and what you should do to test a change):

```bash
node packages/cli/bin/marketingagent.mjs init "My Film" --dir /tmp/film && cd /tmp/film
marketingagent check --browser           # fit, overlap, reading time, then a real browser audit
marketingagent render --draft && marketingagent sheet   # then open the sheet and look
marketingagent render --master --aspect all
```

Run the CLI from the repo with `node packages/cli/bin/marketingagent.mjs <command>` (or
`pnpm ma <command>`). Every command accepts `--json` and prints one document:
`{ "ok": true, "command": "...", "version": "...", "data": {...} }`. Exit codes: 0 success, 1 the
command ran and reported a problem, 2 bad usage.

`MARKETINGAGENT_REQUIRE_TOOLS=1` makes tests that need Chrome or FFmpeg fail instead of skip when
the tool is missing. CI sets it.

## Engineering rules

- TypeScript strict, ESM, Node 22. Biome formats and lints. Vitest tests live in
  `packages/*/test` and `scripts/test`. Python: uv, ruff, pytest.
- No placeholders or TODOs in shipped code. Finish it, or do not write it.
- Prefer pure functions and injected dependencies (a `Runner`, an `IO`) so tests never need a
  browser. Real-tool tests exist too, as end to end checks.
- Taste is encoded in tokens, templates and lint rules, never left only to prose instructions.
  When you learn a design rule, add a lint check or a template default for it.
- Genre and style are separate axes: a genre playbook sets structure and pacing, a style pack
  sets look and motion feel, and any genre can wear any style.

## Lessons about the render engine (HyperFrames 0.9.104)

Learned by reading its docs and source and by experiment. Keep this list current.

- A composition is an HTML page. The root has `data-composition-id`, `data-start`,
  `data-duration`, `data-width`, `data-height`. The renderer seeks a registered timeline frame by
  frame in headless Chrome and encodes with FFmpeg.
- The runtime drives any object registered as `window.__timelines["<composition-id>"]` that has
  the GSAP shaped methods `time`, `seek`, `totalTime`, `duration`, `progress`, `play`, `pause`,
  `paused`, `getChildren`. Our `MA.Timeline` implements them, so no GSAP is needed.
- Its linter reads the registration statically. Write the literal
  `window.__timelines["id"] = tl;` in the composition script. A helper function that does it is
  not seen.
- Scenes are sub-compositions: `compositions/<name>.html` holds everything inside a `<template>`,
  the root mounts it with `data-composition-src`. Host id, scene root `data-composition-id` and
  timeline key must be the same string. Style the scene root as `#root`. The root also needs its
  own registered timeline.
- Use `fromTo`, not `from`. Timed visible elements need `data-start` and `data-duration`.
- Fonts: declare `@font-face` with files in `assets/fonts/`. Undeclared families make HyperFrames
  fetch them from Google Fonts at render time, which breaks rule 1.
- The HyperFrames CLI reports usage, checks for updates and can use cloud services. Our adapter
  always sets `HYPERFRAMES_NO_TELEMETRY`, `DO_NOT_TRACK`, `HYPERFRAMES_NO_UPDATE_CHECK`,
  `HYPERFRAMES_SKIP_SKILLS` and removes `HYPERFRAMES_API_KEY`. Never run `hyperframes` directly
  in automation, and never use its `--describe`, `cloud`, `share`, `auth` or `publish` features.
- `pnpm check:offline` proves a render works with no network, using a Linux network namespace.
- A scene is mounted once per segment: bodies show part of one scene, transitions mount two scenes
  at once, all stitched into one project and rendered in one HyperFrames call (see D25 and D26 in
  docs/DECISIONS.md). Mount ids prefix every element id.
- Text is laid out by us (fontkit), not by the browser: every line, word and character is an
  absolutely positioned span, ligatures are off in the CSS, and the browser audit is the check on it.
- `check` is the gate for taste: text fit per aspect, overlap while both layers are on screen,
  safe areas, reading time. Add the rule to the compiler when you learn a new one.
- A change to what a scene renders must bump `COMPILER_VERSION` in `packages/compiler/src/compile.ts`.
- Sound: `voice` first (its word times are the timing grid), then `music` (needs the final film length),
  `snap`, `sfx`, `captions`, `mix`, `render`. Settings live in video.json. Review audio with
  `marketingagent inspect` (spectrogram, waveform, loudness) because you cannot listen.
- Captions are an overlay scene mounted on every segment; keep the caption band (rows 10 to 12, or
  9 to 12 in the social frame) free in scenes. A segment's cache key includes only the cues near it.
- The audio tools may only use permissive licenses. `kokoro-onnx`, `phonemizer`, `espeak-ng` and
  `num2words` are GPL or LGPL: do not add them. numpy and scipy are a recorded exception (D36).
- Bump `COMPILER_VERSION` when scene pixels change (it is 27). Masks hide units by travelling
  165 percent down or 135 percent up because the mask is padded.
- Dependency traps already removed: `sharp` (LGPL libvips, optional dependency of HyperFrames) is
  excluded in `pnpm-workspace.yaml`, and Vite is pinned to 7 because Vite 8 needs MPL-2.0
  `lightningcss`. Re-run `pnpm check:licenses` after any install.
- "Deterministic" means the same frames on the same toolchain. The end to end test renders twice
  and compares every decoded frame. Bit-identical output across different Chrome, FFmpeg or
  operating system versions is not promised.

## Definition of done (every session, in order)

1. Build it to the standard of a senior engineer. No placeholders or TODOs in shipped code, no
   "good enough".
2. Test it thoroughly: unit tests, an end-to-end run, and every acceptance check. Fix every
   failure and run everything again until all of it passes.
3. Update `skills/marketingagent/SKILL.md` and its references to match what works now.
4. Make this session's video with the current skill and CLI. Extract frames, inspect them, fix
   anything off, render again.
5. Send the owner the video. Attach the MP4 in the chat if you can. If you cannot attach files,
   upload it to a GitHub pre-release (pre-release, not latest) named for the milestone, for example
   `m1-preview`, and send the link.
6. Send the owner a short report: what you built, test results, anything that did not work, and
   what the next session should watch out for.
7. Update `docs/PROGRESS.md` and commit.

## Lessons from M4 (design system)

- A style pack is data. Taste goes in `styles/<id>/*.json` and in the compiler, never in a video's
  JSON. `pnpm ma styles validate` is the gate; `styles luts` regenerates every `grade.cube`.
- Fonts: `node scripts/vendor-fonts.mjs` (variable fonts become TrueType, see D45). Add a row to
  `LICENSES.md` for any family.
- Motion blur and the finishing pass are master-only. Never ask FFmpeg to trust image sequence
  timestamps for sub-frames (D46); `renderFilm` verifies every clip's frame count.
- Chrome leaves the alpha channel out of some captured PNGs. FFmpeg rebuilds its filter graph at
  each pixel format change, which restarts `n` and `tmix`. Give frames one format before any filter
  that keeps state (`encodeClip`).
- `vignette=angle=` in FFmpeg: a LARGER angle is a stronger vignette.
- A `screen` or `addition` blend must run on RGB frames (`format=gbrp`). FFmpeg picks the pixel format
  by negotiation, and on YUV it blends the color planes too, which tints the whole picture. Compare a
  master against its draft by color, not only by sharpness.
- Background jobs started from a tool call die with it. Use `setsid nohup ... & disown`.
- Look at sheets of all twelve packs after any change to scenes, text layout or the compiler.

## Lessons from M6 (the eye)

- Judge a film with `marketingagent critique`, then open every image it writes. A contact sheet
  cannot show motion, timing or sound. Never score a rubric dimension from memory: cite frames.
- Motion data comes from the real runtime on stand in elements (`describeScene` in `packages/motion`),
  so graphs, lint and the browser cannot disagree. New presets need nothing extra to be graphed.
- A rule is only as good as its false positive rate on the shipped films. Run `critique` on every
  example after changing a rule, and fix the rule or the example (and write down which and why).
- Pixel rules read the draft render and lossless stills; shimmer needs a draft, not an animatic.
  Chrome dithers gradients, so banding comes from images and filters, not CSS.
- `meta.genre` sets the pace standard (dead air, cuts on the beat). A scene that is a deliberate
  stillness says `"hold": true`; never use it to silence a finding.
- When you add a rule: add a bad film to `evals/bad/make.mjs`, a unit test, a row in
  `skills/marketingagent/references/critique.md`, and rerun `pnpm eval`. When the rubric changes, run
  `node scripts/sync-rubric.mjs`.
- `evals/baseline.json` only moves up (`pnpm eval:accept` refuses over a regression). The examples'
  perceptual hashes (`evals/hashes.json`) move with `node scripts/hash-examples.mjs --update` after a
  change that is meant. The hash check sees only what a checkout holds: footage that git ignores is replaced by a
  stand-in picture, so an example that needs any other ignored file fails here as it would on CI.
- Compiler version is 6: `will-change: transform` on worlds and text blocks (shimmer).
- The museum has no shimmer film: `will-change: transform` (compiler 6) made slow drifts and pushes smooth in
  the draft. The shimmer rule is covered by unit tests on synthetic frames and still fires on the odd
  shipped film. Do not loosen it to get a museum case back.

## Lessons from M8 (the director and sound)

- Decide before building: `intake`, `concepts` (the tool scaffolds and checks, the agent writes), `storyboard`
  (look at the board), `concepts --pick`, `voice`, `retime`. See `skills/marketingagent/references/director.md`.
- Copy rules live in `packages/critique/src/copy-lint.ts` (pure) and run in `check` and `copy`. A rule that
  the type engine can break is a bug in the engine: two sentences that fit a line are two lines, and a line
  never ends on a, the, of, to, your (compiler version 9).
- Sound: `sfx` is spotted from motion (`packages/compiler/src/spot.ts`, `audio/.../sfx/auto.py`). Every sound
  is placed by its own peak; test sync against the dry track, never the wet one. Materials live in
  `styles/*/audio.json`. Music reads cues (`drop`, `sting`, `breakdown`) from the film, picks a tempo that
  puts cuts on frames, and ends on a decay to the last sample. Stems add back to the music exactly.
- Templates keep content out of the caption band on 9:16 by using the social frame (`social: true`) and rows
  1 to 8. A template that does not do this fails `caption-collision` as soon as captions are on.
- You cannot listen. Open `audio.png` and `review/*.png`, read `audio/mix.report.json`, `sfx.plan.json` and
  critique's masking and ending numbers, and say what they show, not what it sounds like.
- Before and after: `MA_EVAL_LEGACY=1 node evals/run.mjs --subset quick` runs the pre M8 pipeline; compare its
  sub-scores with a normal run. Never accept a legacy run.
- The baseline eval of a session runs in a copy of the repository (`tar` it out), so edits do not disturb it.
  Heavy jobs share 4 cores: renders, evals and pytest slow each other badly.

## Lessons from M9 (real material)

- `capture`, `brand --from <url>` and `repo <github url>` are authoring time and opt in; nothing at render
  time reaches the network (D88). A capture is a fresh profile and blurs what looks like an email, phone
  number or key; the command reports the count. Never turn that off for the user without saying so.
- The demo scene is a plan (`packages/scenes/src/demo`): cursor, camera, typing and scroll come from one
  planner that the component, `demo plan`, the demo lint and the sound spotting all read. Add behavior to the
  planner, not to one consumer. The planner's seed label is `${sceneId}/${layerId}` everywhere.
- A template may return `duration` (`TemplateOutput`); `expandVideo` applies it when the scene gives neither
  `duration` nor `end`. Anything that calls `resolveTiming` on a raw video must expand it first.
- Inline `style` attributes must not contain double quotes (CSS `url('...')` with `%27` in data URIs).
- A fade animation ends at opacity 1 unless `to.opacity` says otherwise: a layer with its own `opacity` needs
  `to: { opacity }` on its fade in and `scale` (the start opacity) on its fade out, or it goes opaque.
- `repo` never invents. A fact it cannot read from the repository is left out, and the generated copy is cut
  to what the screen can hold (`brief()` in `repo-film.ts`). When you add a template to the repo film, give
  it a copy budget and run `check` on a real repository before trusting it.
- Real repositories to try after any change to `repo`: sindresorhus/is, chalk/chalk, sharkdp/fd (all
  permissive). Clone with `--filter=blob:none`. Look at the sheet, not only `check`.
- Biome formats every file you write: re-read a file before patching it from a script (a Python replace
  against text from before the format silently does nothing; assert the old string is present).

# Progress

Every session updates this file before it ends. Check boxes only for things that work and are
tested. Put honest notes under "Known gaps".

## M1 Constitution: done (2026-11-28)

- [x] AGENTS.md with the rules, repo map, commands and Definition of Done. CLAUDE.md and GEMINI.md
- [x] docs: SPEC, QUALITY_BAR, ROADMAP, PROGRESS, DECISIONS. LICENSES.md
- [x] Monorepo skeleton: engine, motion, scenes, lint, cli, audio, styles, genres, examples, evals,
      site, skills/marketingagent
- [x] Engine seam: `RenderEngine` interface and the HyperFrames adapter (lint, snapshot, render)
- [x] Browser discovery, FFmpeg based media tools (probe, frames, contact sheet, frame stats, hash)
- [x] Motion runtime: Timeline, eases, seeded random, colour, interpolation, text splitting, browser bundle
- [x] Scene: `title-card` (sub-composition, bundled fonts, reads in 5 s)
- [x] Linter core with 10 rules, suppression comments, parse error reporting
- [x] CLI: `--version`, `doctor`, `doctor --smoke-test`, `lint`, `render`, `snapshot`, `frames`,
      `title-card` (custom title and tagline, 16:9, 9:16 and 1:1)
- [x] Smoke test renders a real 5 second title card and verifies pixels
- [x] Determinism test: two renders, identical decoded frames
- [x] Offline proof: `pnpm check:offline` renders with the network removed
- [x] CI workflow: lint, typecheck, tests on Linux, macOS, Windows. License check. Linux smoke test
- [x] License enforcement (allowlist, bans, exact pins, LICENSES.md in sync)
- [x] Skill: SKILL.md and references describing what works today
- [x] Audio skeleton (Python 3.11, uv, ruff, pytest)

Known gaps carried to M2:

- CI on macOS and Windows has not been observed running. Only Linux was verified locally.
- The Playwright plus FFmpeg fallback engine is designed but not built.
- Videos have no audio track. Audio starts in M3.
- Only one scene exists. No `video.json`, no multi scene films, no transitions.
- 9:16 and 1:1 title cards render and were inspected at draft quality only. Dark gradients can
  band in draft encodes; the high quality encode was checked and is clean.

## M2 Render core: done (2026-11-28)

- [x] Engine: `renderFrames`, `renderVideo`, `renderStill`, `audit`, `fingerprint`, JSON progress events
- [x] `video.json` v1 in zod, JSON Schema in `schemas/`, anchors (seconds, word, beat, bar, hit, scene edge)
- [x] Motion runtime: physics and overshoot springs, staggers, line splitting, path drawing, counters,
      masks and wipes, 2D camera, data driven presets, transitions
- [x] Scenes: text, title, list, shape, icon, image, background; 12 by 12 grid; safe frames incl. `social`
- [x] Compiler: video.json to one composition per scene, hashes, segments, stitched render projects
- [x] Scene cache and in browser transitions (push, wipe, cover, reveal, dissolve)
- [x] Exports: mp4, webm, size limited gif (two pass palette), png, poster
- [x] CLI: `init`, `render --draft|--master|--4k --aspect`, `still`, `sheet`, `export`, `check`, all `--json`
- [x] Determinism check in CI (`pnpm check:determinism`) and in the e2e suite
- [x] Skill: SKILL.md and four new references describe exactly this
- [x] `examples/hello`: 10 second kinetic typography film in 16:9 and 9:16

Acceptance checks:

- Determinism: the same frame in two separate processes has identical pixel hashes (mid transition and at rest).
- Cache: changing one scene re-rendered 2 of 6 clips (its body and the transition into it), 4 reused; a repeat render re-rendered 0.
- Every aspect: `check` and `check --browser` pass for 16:9, 9:16 and 1:1 on the starter, and 16:9 and 9:16 on hello.

Render times on this machine (4 cores, 15.7 GB, CPU only, Chrome software rendering):

| Film | Mode | Size and rate | Cold | Warm (nothing changed) |
| --- | --- | --- | --- | --- |
| starter, 12.5 s, 6 clips | draft | 960x540, 15 fps | 15.7 s | 0.6 s |
| hello, 10 s, 7 clips, 16:9 | draft | 960x540, 15 fps | 15.0 s | under 1 s |
| hello, 10 s, 7 clips, 9:16 | draft | 540x960, 15 fps | 16.2 s | under 1 s |
| hello, 10 s, 7 clips, 16:9 | master | 1920x1080, 30 fps | 45.4 s | under 1 s |
| hello, 10 s, 7 clips, 9:16 | master | 1080x1920, 30 fps | 47.1 s | under 1 s |

Test suite: 332 JavaScript tests (28 files, including real renders), 5 Python tests.

Roughly 6 to 7 frames per second of 1080p capture per 4 cores. 4K was not rendered this session
(it is supported by the mode and the layout is size independent).

Known gaps carried forward:

- CI on macOS and Windows still has not been observed running. The e2e suite now renders on all three.
- No benchmark on a 2 core, 4 GB machine yet, so the fallback engine decision (D32) is still open.
- Audio is accepted in video.json and ignored. Films are silent.
- Latin text only (bundled fonts, compile time measurement).
- HyperFrames reports `content_overlap` false positives for masked stacked lines (D28).
- The clip cache never prunes itself.
- 4K master was not rendered or timed.
- Only two style packs exist (`paper-bold`, `editorial-warm`); style previews are M4.

## M3 Audio: done (2026-11-28)

- [x] Voice: Kokoro-82M on CPU with exact word times from the model's own phoneme durations (no
      transcription), 28 voices catalogued (of the 54 the model has) with character and grade, a pronunciation lexicon
      (`say` and `ipa`), our own text to phoneme front end, per line cache, speed, `[pause]`, a
      fixed `at`. Chatterbox (GPU, emotion per line) written, not run on hardware
- [x] Alignment: PocketSphinx forced alignment of the known script for providers with no timing,
      and for the sync check on the final mix
- [x] Captions from script plus word times: 2 lines, 42 characters (32 on 1:1, 24 on 9:16), phrase
      breaks, no orphan word, 1 s minimum, reading speed. SRT, VTT, word timed JSON, burned in as
      an overlay scene with a word by word highlight
- [x] Music: procedural composer on CC0 sampled instruments and our synthesizers, 8 moods, energy
      curve, hit points, exact length, beat grid (beats, bars, downbeats, sections), seeded and
      identical across processes. Beat detection for music you supply. ACE-Step provider with
      candidate scoring and bar aligned fitting (tested with a stand in model, not on a GPU)
- [x] 15 synthesized sound effects, placement from the film's animations with a density cap,
      importance ranking, quieter under voice
- [x] Mix and master: speech chain, sidechain ducking measured to target, two pass loudness with a
      measure and correct loop, JSON report, caption sync verification
- [x] `snap` moves cuts onto beats; `markers.words`, `markers.tempo`, `markers.hits` written by the commands
- [x] CLI: `voice`, `captions`, `music`, `snap`, `sfx`, `mix`, `inspect`, `doctor --audio --install-models`,
      `render --no-audio`; every command takes `--json`
- [x] `render` puts the mix under the picture (AAC), webm export keeps it as Opus
- [x] Skill: SKILL.md and `references/audio.md` teach the whole path to a voiced, scored, captioned film
- [x] `examples/launch-30s`: 30 second launch teaser for a fictional app, 16:9 and 9:16

Acceptance checks (final MP4s, audio extracted from the delivered files):

| Check | Result |
| --- | --- |
| Integrated loudness, target -14 LUFS (within 1 LU) | -14.0 LUFS in both files |
| True peak, limit -1 dBTP | -1.3 dBTP; 0 clipped samples; loudness range 1.5 LU |
| Caption timing, script re-aligned on the delivered audio, average drift under 80 ms | 11 ms mean, 10 ms median, 80 ms worst word; raw difference to the captions 77 ms (includes the aligner's constant 80 ms bias, see D34) |
| Major scene cuts on beats | 5 of 5 within 17 ms (half a frame) of a beat at 120.0 bpm; the logo hit sits on beat 19 |
| Voice on top, music ducked | voice 12.9 dB over the music while speaking; music dips 10.0 dB |
| Spectrograms and waveforms read | voice, music and mix pictures inspected: voice harmonics clear of the bed, no clipping or broadband spikes, no flat or solid block waveform, the arrangement visible, a clean fade |
| Browser audit | 16:9: 0 errors and 0 warnings. 9:16: 0 errors; 4 warnings, all words hidden behind a mask (see Known gaps) |
| Mocked models in CI | the voice model is mocked; no download in CI |

Tests: 383 JavaScript tests in 31 files (including real renders with audio, captions and the
cache) and 107 Python tests, all passing, plus lint, typecheck, `check:licenses`, `check:determinism`
and `check:offline`.

Times on this machine (4 cores, 15.7 GB, CPU only), `examples/launch-30s`, 30 s, 900 frames, 11 clips:

| Step | Time |
| --- | --- |
| `voice` (6 lines, 41 words, cold cache, 27 s of speech) | 8.2 s (model load included) |
| `music` (30 s, 15 bars) | 13.4 s |
| `sfx` (71 events, 36 sounds) | 1.7 s |
| `captions` (two aspects) | 1.3 s |
| `mix` (master, measure, sync check) | 16.9 s |
| `render --draft` 16:9, cold | 81 s |
| `render --draft` 9:16, cold | 87 s |
| `render --master` 16:9, cold (1920x1080, 30 fps) | 345 s |
| `render --master` 9:16, cold (1080x1920, 30 fps) | 396 s |
| Any render with nothing changed (re-muxes the audio) | 13 to 17 s |

The film costs about 2.7 frames per second at master size (the M2 film was 7). It is not the captions
(measured: with and without them the draft takes 72 s), it is the scenes: 18 tiles with strokes, a
camera push on every scene and a masked word reveal. Worth profiling in M6.

Known gaps carried forward:

- ACE-Step 1.5 and Chatterbox have never run on real hardware (none here, and the model hosts are not
  reachable from the build environment). The code is covered by tests with stand in models.
- The text to phoneme fallback for words that are in neither dictionary is crude. `voice` lists
  them (`unknownWords`) and the lexicon fixes them. English only.
- Five `hold-too-short` warnings remain in launch-30s in each aspect (a word that lands with the voice
  holds 0.9 to 1.4 s instead of 1.5 s before the next cut). They are the price of cutting on the
  beat; the compiler is right to say so.
- `check --browser` on 9:16 reports 4 `outside_safe_zone` warnings for words that wait behind a mask
  (a word hidden below or above its line is still measured, and a hidden caption word that shares its
  text with the visible one cannot be told apart). Hidden caption words that are unique are filtered.
- `check` does not see two tweens on one property that overlap (a `pop` and a `bump` close together);
  the render fails with a clear message instead. To move into `check` (M6).
- Rule 1 exception, to confirm: numpy and scipy wheels carry LGPL and GCC runtime libraries as separate
  files (D36).
- Still open from M2: macOS and Windows CI never observed, no 2 core benchmark, 4K never rendered.
- The `audio` CI job needs FFmpeg and Python 3.12; it was written but not observed running.

## M4 Design system: done (2026-11-28)

- [x] Type engine: 22 bundled OFL families (display, text, serif, mono, handwritten) with a manifest
      (`styles/fonts/fonts.json`) and real variable axes (Fraunces, Archivo, Unbounded); optical
      tracking, minimum word gap, balanced breaks and orphan control, `fit: fill`, hanging quotes,
      a type scale per aspect, text on a path; presets `reveal`, `punch`, `blur`, `type`, `swap`,
      `axis` and `auto`
- [x] Style pack format: `tokens.json`, `motion.json`, `audio.json`, `caption.json`, `grade.cube`,
      `README.md`; `marketingagent styles list|show|validate|luts|reference`; contrast, type scale,
      fonts, vocabulary and study all checked
- [x] Twelve packs, each with a design study, all distinct (see `docs/STYLE_REVIEW.md`, none below 8)
- [x] 21 transitions, pure functions of time, each pack declares its own list; `auto` takes the next
- [x] Master finishing pass: motion blur by sub-frames only where things move, depth of field and
      parallax from layer `depth`, the pack's own LUT, grain, vignette, chromatic aberration, light
      leaks; capped bitrate. Cost measured in `docs/STYLE_REVIEW.md`
- [x] Brand adaptation (`brand`) from SVG, PNG or hex colors, with contrast repaired by lightness
- [x] Previews (`preview --styles`, `--mix`, `--motion`) and `grid`; `--style` on render, check, still, sheet, export
- [x] Packs drive sound too: voice, music mood and tempo, and a sound effect set (7 sets)
- [x] Skill: `references/styles.md`, `references/taste-rules.md`, SKILL.md and the other references
- [x] Deliverables: `examples/style-showcase` (the grid video) and `examples/launch-30s` re-made in
      Soft Gradient SaaS with the finishing pass
- Known issues and what to watch:
  - The reference film has little text; hold times and long copy are not stress tested per pack.
  - Fonts: the variable families are TrueType (D45). A woff2 variable font would break measurement.
  - Style attributes must never contain double quotes (the variation settings bug, see STYLE_REVIEW).
  - FFmpeg `select` and `setpts` on a sub-frame image sequence give wrong frame counts (D46).
  - `luma-dissolve` is a halftone matte, not a true luminance matte.
  - Along-path text is laid out per character and rotated; very tight curves may overlap glyphs.
  - Paper Cutout and Flat Explainer want illustration (M8); Terminal wants a window component.
  - Master of long films with strong motion blur is minutes per 10 seconds; use `--no-finish` to iterate.
  - Windows and macOS are still unobserved; 4K never rendered.

## M5 First eight genres: done (2026-11-29)

- [x] Scene templates: `template` + `params` on a scene, expanded before timing (`expandVideo`), 36 templates in 8 genres, every example compiles in 16:9, 9:16 and 1:1 (a test)
- [x] Components: `device`, `chart`, `code`, `math`, `diagram`, `logo`; presets `fade`, `assemble`, `glitch`, `turn`, `race`, `track`; animation fields `only` and `enter`; units `labels`, `notes`, `paths`
- [x] Charts: bar, hbar, line, area, donut, bar race, world map; CSV and JSON input; numbers formatted for people; highlight and callouts
- [x] Code: Shiki highlighting in the pack's colors (16 languages), typing with a human rhythm, line focus, diffs, terminal, file tree, side by side, KaTeX math
- [x] Devices drawn in code with screenshots, a gliding cursor, click ripples, zooms, rings and screen swaps
- [x] `capture`: real screenshots and element positions from a URL, dev server or static folder (Playwright core and system Chrome)
- [x] Logo reveals (stroke, assemble, mask, glitch, 3D turn as CSS 3D, particles) landing on a downbeat, plus an outro
- [x] Vertical: hook, beat, loop and follow cards in the social frame, film wide progress bar, platform safe zones as data, `check --platform`, `safezones overlay`
- [x] Eight playbooks (`genres/<id>/playbook.json`, schema, `genres list|show|plan|validate`) and eight reference pages
- [x] `templates list|show|example`, JSON Schema for playbooks, skill and references updated, evals prompts (3 per genre)
- [x] Eight flagships and a launch film for MarketingAgent itself, voiced, scored and rendered at master quality in 16:9 and 9:16 (see docs/STYLE_REVIEW.md for the scores)
- [x] Tests: every template in every aspect and several packs, planned genres add up, safe zones, CSV, number formats, code highlighting, new presets

Known gaps:

- The 3D logo turn is CSS 3D, not Three.js. Video clips in devices are screenshot sequences. No characters, Lottie or repo to video (M8).
- Desktop screenshots in 9:16 are a small landscape strip; a responsive site captured at a phone viewport reads far better.
- Captions are placed for the caption band of the title and social frames; templates that fill the middle of a 9:16 frame collide with them, so only the vertical flagship burns captions in.
- Platform safe zones are approximate and will drift as the apps change.
- Map data uses English country names; unmatched names are reported as `map-unmatched`.
- Master renders are slow on a busy machine: about 10 minutes per aspect per 30 seconds on 3 workers.
- The compiler version moved to 5 at the end of the session (larger code and terminal text, bigger flow nodes and CTA headline, taller charts). Only the launch film and the data story (taller charts) were rendered after it. The code walkthrough, product launch, explainer, app demo and the rest were rendered just before it, so re-render them (`render --master --aspect all`) to see the final templates; the code walkthrough gains the most (larger centered code). The data story spec also drops one callout that overlapped an end label. Specs are current, masters are not.
- The GitHub pre-release `m5-preview` could not be created: release creation is not permitted from the build session. Attach the masters from `examples/*/renders/` to a pre-release by hand (`gh release create m5-preview --prerelease`).
- Watch for next session: run the full test suite and `pnpm check:determinism` first; a phone viewport capture for the app demo (9:16 is a small strip); an illustrated explainer (M8).

## M6 The Eye: done (2026-11-29)

The agent can now see and measure a film. Judge a film with `marketingagent critique`, then open
every image it writes.

- [x] `critique [--scene <id>] [--json]`: `sheet.png`, `strips/<scene>.png` (onion skin with film frame numbers), `graphs/<scene>.png` (motion graphs with keyframes, one color per element, voice words and beats on the axis), `attention.png` (per second change heat maps with the focal element outlined), `timeline.png`, `audio.png`, `critique.json` with every measurement and the rubric to fill in
- [x] Motion lint from `motion.json` without rendering: simultaneous-starts, linear-easing, dead-air, too-busy, missing-exit, overlapping-tweens, hold-too-short (false positives fixed), direction-inconsistency, focal-conflict, off-beat-cut (40 ms), energy-curve-mismatch
- [x] Pixel lint on rendered frames: black, frozen, flicker, real text contrast, clipped text, platform safe areas (9:16 mask false positives fixed), banding, subpixel shimmer, logo too small
- [x] Ten dimension rubric with anchors for 4, 7 and 10 in `docs/QUALITY_BAR.md`, frame numbers cited for every score below 9, SKILL.md and `references/critique.md` teach the vision pass
- [x] `evals/`: 40 briefs, `pnpm eval [--subset quick|full]`, MA Score (0 to 100, measurements only, weights documented), committed `evals/baseline.json`, ratchet test, `pnpm eval:accept`
- [x] `evals/bad/`: 30 deliberately broken films, each rejected with scene, element, frame and fix, enforced by `evals/test/museum.test.ts`
- [x] Perceptual hash regression suite for the 12 example films (`evals/hashes.json`)
- [x] Motion score cap removed from `docs/STYLE_REVIEW.md`; all twelve packs re-scored with the new tools (round 3)

Numbers:

- Full eval: 40 briefs in 2663 s, mean MA Score 64.4. Quick subset (8 briefs): 345 s on 4 cores, far under the 15 minute target.
- Examples: all twelve have zero critique errors. Warnings left: `marketingagent-launch` 4, `product-launch-flagship` 3, `data-story-flagship` 6, `code-walkthrough-flagship` 4, `vertical-short-flagship` 6, `app-demo-flagship` 1, `logo-sting-flagship` 1; `hello`, `launch-30s`, `explainer-flagship`, `kinetic-type-flagship` and `the-eye` have none.
- The film "The Eye" (`examples/the-eye`): 30.2 s, 16:9, zero critique errors and warnings, MA Score 89.2, rubric average 8.55.
- Tests: see the end of this section for the final run.

What did not work or is not done:

- The master render of a 30 s film at 120 fps on one worker takes about 27 minutes. A fixed 20 minute engine timeout killed it twice; the timeout now scales with the frame count (D71).
- Camera push and slow scale of text: `will-change: transform` (compiler version 6) removed most shimmer, but a few shipped films still report it at 0.16 to 0.33 px. The museum has no shimmer film for that reason; the rule is covered by unit tests.
- Template weaknesses the eye found: `icon-grid` with three tiles sits in the upper half of the frame (the Eye, scene checks, f526); accent text on an accent ground (Paper Cutout, contrast 3.0 to 1); kinetic scale punches hold below the playbook minimum; the beat card starts its number and headline together.
- The 5 packs that allow 4 simultaneous moves report `too-busy` on the reference film's count and ship scenes. The reference film should lengthen its ship scene.
- `too-many-fonts` can only be information while packs carry three font slots.
- The masters of the older examples are stale; their drafts were re-critiqued, the masters were not re-rendered.
- GitHub releases cannot be created from this environment; the MP4 is sent in chat.

Next session must watch:

- Run `pnpm eval` before and after any change to compiler, templates or rules; `pnpm eval:accept` only raises the baseline.
- Never loosen a rule to remove a finding on a shipped film: fix the film or the rule and write down which and why.
- A change that moves pixels needs `COMPILER_VERSION` bumped and `node scripts/hash-examples.mjs --update`.
- Heavy jobs run one at a time on 4 cores; two renders at once stall each other.
- Start long renders with `setsid nohup bash -c '...' < /dev/null &`; a plain background job is cancelled when the tool call ends (HyperFrames cancels when its parent exits).

## M7 Motion craft and visual vocabulary: partly done (2026-11-30)

Done and tested:

- [x] Part A1: animation principles as runtime effects (anticipation, spring settle per pack, drag, idle drift, arcs, squash and stretch, seeded handheld) and a motion vector per pack (`styles/*/motion.json`), with a test that measures compiled motion against it (D73)
- [x] Part A2: the choreographer (order by genre beat, rhythm from the vector, voice and beat alignment, grid anchor directions, reverse exits at 65 percent), decisions in `motion.json` (D74)
- [x] Part A3: layer `key`; `magic-move`, `zoom-into` and `carry` transitions; directional flow across cuts (D75)
- [x] Part A4: 44 kinetic typography animators with metadata, `animators list|show`, a gallery script (`scripts/animator-gallery.mjs`)
- [x] Part A5: path morphing, liquid blobs, shape reveals
- [x] Part A6: focus pull, whip pan blur, seeded handheld, depth parallax (existed since M4, now tested)
- [x] Part A7: `luma-dissolve` is a real luma matte. `check` already saw overlapping tweens since M6
- [x] Part A8: vectors drive durations, staggers, overshoot, arcs, idle, squash, anticipation
- [x] Part B 11, 12, 13, 14, 16: illustration kit (96 objects, 12 poses, isometric builder, five looks by pack), callouts (8 kinds), marketing cards (8 kinds), CPU shader backgrounds (8 kinds, 3 quality levels), `components` and `components --sheet --pack`
- [x] Lint: `long-straight-move`, `exit-slower-than-entrance`, `magic-*`, `key-duplicate`, `card-missing`, `unknown-illustration`
- [x] Skill: SKILL.md, `references/animation.md`, `references/components.md`, `references/critique.md`

Added after the first commit of this milestone:

- [x] Part B 9: device toasts, modals, scroll, desktop and terminal windows
- [x] Part B 10: stacked bars, progress ring, chart readability checks (colors, label size, label collisions)
- [x] Part B 12: icon morph
- [x] The 45 second Nest launch films (47 s) in two packs, masters rendered: `examples/budget-launch-saas` (16:9, Soft Gradient SaaS) and `examples/budget-launch-cartoon` (9:16, Playful Cartoon). Critique: 0 errors in both (72.4 and 78.6)
- [x] Museum cases for `long-straight-move` and the slow exit; hashes refreshed (every older example is pixel identical, only the two new films were added)
- [x] A still strip per animator, committed under `skills/marketingagent/references/animators/`

Eval after the change (full, 40 briefs): every brief within tolerance except what was fixed along the way. Two real regressions were found and fixed: idle drift moved a badge circle off its number (`vertical-short-ledgerly`), and the new exit rule fired on logo outros (reveal played backwards on purpose, now exempt). Scores equal the baseline (mean 64.4); no brief improved, because the older briefs use templates that set their own times, so the choreographer and the pack principles do not touch them. The new motion and vocabulary are measured by their own tests, the museum cases and the two Nest films, not by the old briefs. `evals/baseline.json` was not raised.

Not done (the next session starts here):

- [ ] Part B 15: Lottie import. Rough.js for the Whiteboard pack (our own seeded wobble instead)
- [ ] Shader cost measurements per quality level (`scripts/bench-shaders.mjs` does not exist yet)
- [x] A master render of a `zoom-through` transition sometimes came out one frame short. Cause, found
  2026-12-22: captures mix RGB and RGBA PNGs, FFmpeg rebuilt the filter graph at each switch and the
  frame counter restarted. `encodeClip` now gives them one format first. Compiler version 26.
- [ ] `check:offline` was not run this session
- [ ] Critique on every older example, the new motion rules on their shipped films
- [ ] Voice and music for the Nest films (they are silent)

Watch out next session:

- The compiler version is 7. Scene pixels changed (springs settle by the pack, idle drift on shapes in the loose packs, anticipation, arcs), so every cached clip and `evals/hashes.json` need refreshing.
- Do not run two heavy jobs at once; the baseline eval and my renders disturbed each other.
- biome reformatting breaks scripted search and replace on multi line objects. Edit by reading first.

## M8 The Director and sound: done except the items under "Not done" (2026-12-07)

Done and tested:

- [x] Part A 1 to 3: `intake`, `concepts` (scaffold plus `--check` that also compiles each concept), `storyboard` (one board, 6 to 9 captioned frames per concept in the real pack), `concepts --pick`, `render --animatic` (480p, 12 fps, beat square, hit flash, scene names)
- [x] Part A 4 and 6: copy craft rules (17, with a rewrite rule each) and pacing rules (`pacing-flat`, `pacing-peak-misplaced`) in `check` and `copy`; the measured energy and loudness are plotted against the genre target in `timeline.png`
- [x] Part A 5: `variants <scene> --n 4` with strips, objective scores and `--apply`
- [x] Part A 7 and 8: intake and delivery rules; `SKILL.md` rewritten (about 140 lines) with a decision tree, plus `references/director.md`, `status.md`, `commands.md`; tested cold twice with a fresh headless agent (14 stumbles in round one, all fixed, fewer in round two)
- [x] Part B 9 to 11: sound spotting from motion (`compiler/src/spot.ts`, `audio/.../sfx/auto.py`), five materials, `sfx --auto`, overrides, density and priority, seeded variation, pan, reverb send; music that follows the film (cues, drop, sting, breakdown, a tempo that puts cuts on frames, a last chord that rings to the last frame, stems, speech aware ducking); four new moods and an arrangement per pack
- [x] Part B 12 to 14: voice chain with a room, emphasis markup (`*word*`), `lexicon` command, dictionary composed G2P fallback (no GPL); sonic logo; audio critique (masking, hit sync, density, ending, loudness range) and a `sound` sub-score
- [x] Eval: four sub-scores (hook, message, rhythm, sound), a legacy switch (`MA_EVAL_LEGACY=1`) and a ratchet on the sub-scores

Measured (Streakly, 30 s):

- Mix: -14.0 LUFS integrated, -1.4 dBTP (limit -1), 1.9 LU range, 0 clipped samples; voice 10.6 dB over the music while speaking; caption drift 13 ms average. The two master MP4s measure -14.0 LUFS and -1.3 dBTP after AAC encoding.
- Sync: every sound effect peak is placed within 20 ms of its picture event (tested on the dry track; the plan's own offsets are 0 ms for hits). The visual event is plan time, and a film frame is 33 ms at 30 fps.
- Music: drops on the reveal at 7.51 s, stings on the logo at 23.53 s, the last chord is still audible within about 120 ms of the last frame on this film (a test requires every mood to be within 200 ms).
- Critique: 16:9 0 errors, 3 warnings (a 1.68 s hold against 1.82 s needed on "One tap. Done.", two shimmers of 0.24 px); 9:16 0 errors, 1 warning (shimmer, 0.64 px).
- Animatic: 30 s film in 33 s on 4 cores (was 90 s). The 20 s target is not met: capture costs about 70 ms a frame per worker and the browser start up is 9 s. At 6 fps it takes 26 s.
- Tests: 881 TypeScript tests and the Python suite pass; `check:licenses`, `check:determinism`, `check:offline` pass; no dependencies were added.
- Eval (full, 40 briefs): mean MA Score 64.29 before, 66.0 after; sub-scores after: hook 90.0, message 56.7, rhythm 59.6, sound 99.0 (a legacy full run was not made, so there is no before for the sub-scores; the legacy quick run is the comparison tool). The second full run had 17 ratchet failures (the first had about 39); targeted re runs of the affected briefs after further fixes left 6 to 12 failures across the briefs listed below, and `evals/baseline.json` was NOT raised. A third full run was not made.

Not done (the next session starts here):

- [ ] GPU paths (ACE-Step, Chatterbox) are written but untested: this machine has no GPU. The CPU path is the polished default.
- [ ] The animatic speed target (20 s for 30 s) is not met.
- [ ] Remaining ratchet failures on `product-launch-ledgerly` (reading margin, energy distance), `app-demo-fernly` (energy distance), `app-demo-tessera` (cut on beat 155 ms against 117 ms), the vertical-short films (warnings and lint errors) and `code-walkthrough-fernly` (contrast): none were fixed. Run the full eval, read REGRESSIONS, then decide what to accept.
- [ ] `copy-no-number` misses a number carried in a `value` param (the Streakly film has "2 sec" and still gets the note).
- [ ] On 9:16 the burned in caption sits just above big titles in the features scenes: a title that lives at the top of the caption band reads oddly.
- [ ] Copy rules are not part of the MA Score.
- [ ] `variants` was fixed after the first real run (frames at the wrong frame rate, one shared work directory) and has a unit test but has not been looked at again on the finished film.

Watch out next session:

- The compiler version is 9. Every cached clip and `evals/hashes.json` changed; the hashes were refreshed.
- Shimmer on drifting titles shows at 0.2 to 0.6 px in this film. Turning the camera off per scene (`"camera": {"moves": []}`) helped 9:16 and hurt 16:9; a per aspect camera setting would remove the trade.
- Do not run two heavy jobs at once. A full eval takes 48 minutes alone.

## M9 Real material: done except the items under "Not done" (2026-12-07)

Done and tested:

- [x] Part A: `capture --flow` (a list of steps drives the app in a fresh profile: shots at twice the resolution, element boxes, typing frames, scroll pages, a manifest, automatic blur of emails, phone numbers and keys, with the count printed), the `demo` scene (one planner for the cursor on curved paths, clicks, typing in the app's own pixels, scrolls, an auto zoom camera and callouts; `demo plan` prints film times for the voice), `screens` mode for screenshots you already have, the `app-demo` playbook, the demo lint, and `examples/demo-app` (a small web app, captured and rendered offline in CI)
- [x] Part B 6: `brand --from <url|folder>` (colors, fonts, logo, tagline, tone to `brand.json` and a style pack with every contrast pair fixed), tested on six fixture brands
- [x] Part B 7: `logo` (reveal chosen from the logo's shape: stroke, assemble, morph, sweep, mask; a bitmap is never traced), a sting with the sonic logo on the hit, an outro; nine of our own SVG logos in `examples/logos`
- [x] Part B 8: `repo <folder|github url>` (reads README, manifest, license, release notes, history and pictures; writes only facts it can read; a 30 s film and a 15 s vertical short; `--help-cmd` runs the repository's own command and is opt in), tried on sindresorhus/is, chalk/chalk, sharkdp/fd and this repository
- [x] Part B 9 and 10: `init-action` (a release workflow with no secrets that attaches a film to each release), the "Made with" end card (on for repository films, off for client work) and `badge`
- [x] Eval: three new briefs (`app-demo-fieldnotes`, `repo-pocket`, `repo-fieldnotes`), built from real material by `evals/lib/source.mjs`; 43 briefs in all
- [x] 9:16 demo scenes keep the device out of the caption band; the `demo` and `screens-demo` templates take `captions: "upper"` for a device low in the frame under upper captions. Compiler version 11.

Measured:

- Tests: 1016 TypeScript tests pass (76 files); `check:licenses`, `check:determinism` and `check:offline` pass; no dependency was added.
- Eval before (full, 40 briefs, start of the session): mean MA Score 67.3; sub-scores hook 90.0, message 56.6, rhythm 59.5, sound 98.9; 19 ratchet failures already existed against `evals/baseline.json`. The three new briefs: `app-demo-fieldnotes` 76.3, `repo-pocket` 78.4, `repo-fieldnotes` 85.0 (hook 100, message 87 to 93, rhythm 59 to 65, sound 80 to 100). They are in the baseline now.
- Eval after (full, 43 briefs, after compiler 11, run from a copy of the repository): mean MA Score 68.14; sub-scores hook 90.7, message 59.2, rhythm 60.0, sound 98.1. On the 40 briefs that existed before: 67.35 before, 67.37 after, and no brief scored lower than before. The ratchet still reports the 19 failures that already existed against `evals/baseline.json` (cut on beat, lint warnings and lint errors on the vertical shorts, contrast on `code-walkthrough-fernly`, `product-launch-ledgerly`, `app-demo-fernly`); `evals/baseline.json` was not raised for them. The copy had no `.git`, which changes what `repo` reads, so `repo-fieldnotes` scored 80.4 there; run in the repository it scores 85.0 as in the baseline. Run repository briefs in the repository, not in a copy without history.
- Session films, all made with the skill and CLI only: `examples/demo-app/film` (30 s 16:9 app demo, -14.1 LUFS, -1.1 dBTP, MA Score 79.8, no findings), `examples/demo-app/short` (15.6 s 9:16 screens mode film, -14.0 LUFS, -1.2 dBTP, MA Score 80.6, no findings), `examples/marketingagent-repo-film` (30 s launch film for this repository from `repo`, with a 3 s logo sting, MA Score 80.2, no findings).
- Delivery: the three MP4s were sent in the chat. Creating the `m9-preview` GitHub pre-release was refused by this session type (HTTP 403, "not permitted for this session type"), so there is no release.
- `init-action`: the workflow's renders took 416 s on 4 cores in total, about 10 minutes with the install.

Not done (the next session starts here):

- [ ] The 19 ratchet failures that were there at the start of the session (see Measured) are not fixed. Run `pnpm eval --subset full` alone, read REGRESSIONS, then fix or accept each.
- [ ] `init-action` was only simulated (the workflow text is tested; no real GitHub run was made).
- [ ] The demo scene scrolls a page with sticky chrome by moving the chrome too; a live filtered list updates only at the swap after typing; callout chips can land on a field (move them with `overrides`).
- [ ] `badge` and `init-action` have unit tests but no end to end CLI test.
- [ ] The 9:16 version of the repository film (the `short` folder) was generated and checked but not mastered or critiqued by eye.

Watch out next session:

- Compiler version is 11 (9:16 demo scenes changed). `evals/hashes.json` was refreshed for the examples.
- `repo` never invents: a fact it cannot read is left out. Run `check` on a real repository after any change and look at the sheet.
- The voice lines of a generated repository film are a starting point: rewrite them by hand, then give each scene `duration` from the word times (a scene needs its reading time too) and remove the generator's explicit `start` values.
- Do not run two heavy jobs at once: renders, evals and pytest slow each other on 4 cores.

## M10 Cinematic, 3D and characters

- Trailers, invitations, comedy and 3D scenes landed; their briefs are in `evals/baseline.json`. The starting numbers
  of M11 (48 briefs) are in `docs/eval-m11-before.txt`.

## M11 Edits, speed and launch: partly done (2026-12-10)

Built and tested:

- Edit model: every change to video.json is a version (`versions`, `restore`, `diff` with a side by side sheet),
  `edit "<request>"` with a vocabulary of 63 entries documented in `references/edits.md` (generated, with a
  test that fails when it drifts), a change guard (scenes that should not change keep their content hash) and
  scene level re-render through the clip cache.
- Speed: see [PERFORMANCE.md](PERFORMANCE.md). Default workers are now chosen from cores and memory,
  `render --no-blur`, clip cache limit (`cache`, `MARKETINGAGENT_CACHE_MB`).
- Install: `install-skill` for Claude Code, Codex, Cursor, Gemini CLI and OpenCode, `scripts/install.sh` and
  `scripts/install.ps1`, `doctor --fix`, CI on Ubuntu, macOS and Windows (all three green on 11d96ee).
- Community: CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, PRIVACY, CHANGELOG, issue and PR templates, release
  workflow, `styles add <git url|folder>`.
- Site: `node scripts/build-site.mjs` builds docs, styles, gallery and evals into `site/dist`; `pages.yml`
  deploys it from `main`. Tested for broken links.
- Real agent runs (`evals/agent-runs/`): 10 of 10 one-line prompts and 10 of 10 edit requests finished
  through the real `claude` CLI. Findings and fixes are in that folder's README.
- Fixed while making the films: 9:16 layouts of `feature-callout` and `product-reveal` collided with the
  caption band, and caption plates were as tall as the whole caption block. Compiler version is 14.
- Films made with the skill and sent to the owner: "Three versions" (58.6 s) and "One prompt, twelve styles" (8 s).
- Launch posts drafted in `docs/launch/`.

Not done (the next session starts here):

- [x] The 60 second showreel, the 15 second 9:16 teaser (`examples/launch-teaser-9x16`), the 30 second repo to video demo and the
  two README GIFs are made and were sent to the owner. They were made with the pre R1 engine and not re-rendered.
- [ ] The README links to `releases/download/v1.0.0-rc1/` do not resolve until the owner runs `docs/launch/RELEASE.md`
  (release writes are refused to build sessions). Nothing has been iterated to 9 on every rubric dimension.
- [ ] No pre-release `v1.0.0-rc1` exists (see above), so the release workflow has not run on a tag. CI cannot start at all:
  GitHub reports failed account payments.
- [~] Stranger test: a fresh clone, install, build, doctor, init, check and draft render took 36 s on a warm package cache (no
  agent). The cloud session meant to run the README as a stranger was stopped on a permission prompt, so the agent run is not done.
- [ ] Master with motion blur is 509 s for 30 s of film (target 300 s). Held frame reuse and hardware encoding were not built.
- [ ] The installers write to documented skill folders but were not tested against live installs of Codex, Cursor,
  Gemini CLI or OpenCode, and `install.ps1` was never run on Windows.
- [ ] The banding museum film is skipped on macOS (Chrome dithers the ramp).
- [ ] The agent still tends to skip looking at every aspect and the audio picture before delivering; the skill
  now says not to claim what was not opened, but this was not re-run.
- [ ] M10 era eval regressions (vertical-short and a few product-launch briefs) remain; see `docs/eval-m11-before.txt`.
- [ ] The final `pnpm eval --subset full` against the starting numbers.

Watch out next session:

- Compiler version is 14. `evals/hashes.json` and cached clips are stale until `node scripts/hash-examples.mjs --update`.
- CI cancels older runs on every push to a `claude/**` branch; wait for the newest commit's checks.
- `marketingagent lint` is for HTML compositions, not projects; judge a project with `check`.
- Do not run two heavy jobs at once: renders, evals and the test suite slow each other on 4 cores.

## Ratchet rounds

- [ ] Repeating: eval, fix the lowest three, accept only if nothing regressed

### R1 (2026-12-14)

Mean MA Score over the 46 briefs: 67.5 to 82.6. No brief regressed against the old baseline; `evals/baseline.json` is the new one.

| Brief | Before | After |
| --- | --- | --- |
| vertical-short-pulsebeat | 41.1 | 77.2 |
| vertical-short-northwind | 42.3 | 61.2 |
| vertical-short-ledgerly | 47.8 | 75.2 |
| explainer-pulsebeat | 48.0 | 64.8 |
| vertical-short-tessera | 50.8 | 69.6 |

Root causes fixed (D113 to D122): long scenes now keep unfolding (hold beats, builds that pace themselves to the scene),
text in pack colors stays readable (contrast floor), a capped beat stretches only so far, unreadable text does not ship,
comparisons and recaps get the room they need, and every genre snaps cuts to the beat in the eval. Three techniques per pack
(`motion.json`): lead and follow, an emphasis beat, text protection (stills in `docs/r1/`). Two weakest packs (paper cutout,
Y2K chrome) got a design pass (before and after sheets in `docs/r1/`). Two rubric anchors and the machine table were tightened (D117).
Compiler version is 20.

What did not work or is still weak:

- The energy-curve metric is sensitive: one hold bump a few tenths of a second earlier or longer moved two briefs across the
  tolerance in opposite directions. Bump timing is now tuned, not principled; a per genre bump position would be better.
- The vertical-short films gained 19 to 36 points but the four 9:16 shorts still score below 80, and their after headlines are
  smaller than before (orphan shrink and a second line). Look at them before calling the format done.
- The R1 video shows four of the five films: the before version of explainer-pulsebeat does not compile with the old engine.
- The pre-release `r1-preview` could not be created: GitHub release writes are refused in this session type. The MP4 was sent in chat.
- CI could not run: GitHub reports recent account payments failed, so no job starts. Only the owner can fix that.

Next target: the four vertical shorts, explainer-pulsebeat, kinetic-type-pulsebeat (60.3) and logo-sting briefs (about 68).


### R2 (2026-12-14)

Mean MA Score over the 46 briefs: 82.7 to 84.7. No brief regressed against the R1 baseline; `evals/baseline.json` is the new one.

| Brief | Before | After |
| --- | --- | --- |
| kinetic-type-pulsebeat | 60.3 | 75.8 |
| vertical-short-northwind | 61.2 | 78.3 |
| explainer-pulsebeat | 64.8 | 82.0 |
| logo-sting-northwind | 67.9 | 79.8 |
| logo-sting-pulsebeat | 69.3 | 80.9 |

Also better: logo-sting-fernly 70.9 to 78.5, vertical-short-tessera 69.6 to 77.5, vertical-short-pulsebeat 77.2 to 78.2.

Three new techniques per pack, under `craft` in `motion.json` (D123): breath (a scene that has everything on screen swells its
lead text every two seconds, marked ambient), tidy exits (an exit never starts before its entrance ends) and eased camera
(a fast constant speed camera move is eased). Other root causes (D124, D125, D127): a short logo outro adapts its exit and URL
to its length, the logo sting plays at normal sound density, explainer examples are capped at three scenes, chart source text
uses the pack ink, the platform zone rule ignores a faint ground texture, the retro synthwave light sweep peaks at 120 percent
brightness (was 140) and its solid accent cards draw the floor. Neo brutalist vertical cards are centered in the frame. The bar
gained a rule about exits and camera speed (D126). Compiler version is 23.

What did not work or is still weak:

- Before and after sheets for the two design pass packs are in `docs/r2/`. The neo brutalist cards are still empty in their
  lower half. There are no per technique still strips: a still frame showed no difference for breath (see `docs/r2/README.md`).
- The R2 video shows three of the five films: the R1 renders of the two logo sting briefs were not kept.
- The M11 "Three versions" film stays at MA Score 82.3 (9 warnings: on-screen text holds too briefly for the voice timed scenes,
  and the music sits 5 dB under the voice). One attempt to fix it with longer pauses between voice lines and quieter music moved
  two cuts off the beat and dropped it to 60.6, so it was reverted. The fix needs the planner to stretch scenes and snap cuts together.
- The kinetic and logo sting energy metrics are still fragile: a bump a few tenths of a second off moves them.
- The final stage of the full eval crashed once because the eval copy lacked `examples/`; the baseline had already been
  written. A second full run was stopped on purpose (two runs shared one work folder).
- `r2-preview` could not be created (release writes are refused in this session type). CI cannot start (GitHub billing).

Next target: vertical-short-ledgerly, vertical-short-pulsebeat and vertical-short-tessera (all under 80), and the message
sub-score (mean 74.8), which is the weakest across the set.

## Hero film rebuild

The README hero is now a real-footage montage (`examples/hero-film`), not text on a grid. Open
bug found on the way: on `cinematic-dark` masters of `hero-film` and `marketingagent-launch`, the
light-leak finishing stage turns the near-black ground purple (about 78, 0, 96 instead of 10, 11, 14).
`the-eye` and `logo-sting-flagship` are not affected, and the cause is not found yet. The hero film
turns leaks off. Next session: reproduce with `still --master`, fix `packages/project/src/finish.ts`,
then drop the override.

## Ecosystem plan, step 2: product marketing context (done)

`marketingagent context init|show|check|learn` manages `marketing-context.json` (product, audience, promise,
proof, tone, platforms, cta, avoid, learnings), found from the film folder or any folder above it.
`intake` and `concepts` read it: what it answers is not asked again, the brief still wins, `concepts`
prints the promise and call to action to write toward, and `concepts --check` fails a concept that says an
avoided word (`context-avoid`). Code: `packages/project/src/marketing-context.ts`. No text was adapted from
other projects, so `THIRD_PARTY_NOTICES.md` has no new row. Next: step 3, the marketing playbooks.

## Ecosystem plan, step 3: marketing playbooks (done)

Six short playbooks in `skills/marketingagent/references/marketing/` (positioning, hooks, launch, social,
ad-creative, copy-editing), listed in SKILL.md and director.md. Original text, each crediting what it was
informed by; nothing copied, so no new notices row. Every command and limit they cite exists today.
Next: step 4, the `launch` command that writes the posts, thumbnail and caption kit.

## Ecosystem plan, step 4: the launch kit (done)

`marketingagent launch` scaffolds the words around a film for any place (14 places with real shapes, any
other name gets a generic one), checks them (limits, links, hype, asks, emoji, tags, avoid list, duplicate
text, numbers not in proof or facts) and exports copy-ready text. Code: `packages/project/src/launch.ts`.
Real example: `examples/launch-kit`. Platform limits change; the check says so when one fails. It does not
post anything. Next: step 5, motion craft references.

## Ecosystem plan, step 5: motion craft (done)

Studying iart-ai/motion-skills showed animation principles, data films and charts were already covered
(animation.md, the data-story genre, `chart` and `big-number`). New: `references/motion-direction.md` (one
motion language per film, hero and support, restraint, avoiding the generated look, an audit), every rule it
names mapped to a check that exists. Two honest gaps are now in "Not built yet" and status.md: transparent
background export and lower thirds for an editor. Next: step 6, a second research pass.

## Ecosystem plan, step 6: second research pass (done)

Read five video and motion repos (licenses checked). Findings and four proposed next steps (copy-chrome rule,
article reader, milestone film, measured loop) are in `docs/research/ECOSYSTEM.md`, "Second pass". The owner
picks what is built next.

## Goal agent, step 1: goal commands (done)

`marketingagent goal` (init, show, set, next, check, bet add|start|end). A goal is `goal.json`; bets need a
reason and a metric; a finished bet writes its lesson into the context learnings; `goal next` says what to do
this week (count, close old bets, plan, start at most two, or wait). Pure logic in
`packages/project/src/goal.ts`, tests in `packages/project/test/goal.test.ts`. Agent Reach is dropped by
the owner's decision. Next: our own public-source reader (`research`), then a real run on this repo's own goal.

## Goal agent, step 2: the research reader (done, partly verified live)

`marketingagent research "<topic>"` reads Hacker News (Algolia), GitHub and Reddit public search through an
injected fetcher, and `--paste file.txt` brings in posts copied from X, LinkedIn or Instagram without any
login. It writes `research.json` and says what did best, the words and openings that recur, and how small the
sample is. Code: `packages/project/src/research.ts`, tests with fake responses. **Live check:** GitHub was run
for real (15 repositories). Hacker News and Reddit could not be reached from the build sandbox (hosts not
allowed, and the request to allow them was refused), so those two parsers are tested only against responses
shaped like the documented ones; the first real run on a normal machine is the check. Reddit may refuse
anonymous reads; the command reports that and does not try to get around it.


## Four upgrades: stories, real footage, faster masters, a weekly plan (done 2026-12-21, limits below)

- [x] **Stories.** Six templates people stop for (`chat-story`, `notification-pile`, `search-hook`,
  `comment-reply`, `strike-swap`, `reaction-shot`), a "scroll stopper" concept, and the `nothing-new` and
  `opens-on-words` critic rules. Films: `examples/launch-ad`, `examples/story-short`.
- [x] **Real footage.** `clip` cuts still stretches, plans camera moves where the picture changes, draws an
  app window, and on 9:16 turns the window square and follows the action. Code: `footage.ts`, `clip.ts`.
- [x] **Faster and truer masters.** Motion blur captures only the open shutter (render 244 s to 140 s on the
  test film). The finishing pass no longer tints bloom, flare and leak styles (PERFORMANCE.md).
- [x] **Weekly plan.** `goal week` and `goal bet results` (`week.ts`).

Known gaps, said plainly:

- Fast entrances show two faint copies instead of a smooth blur: a 150 to 180 degree shutter averages only
  two or three samples per frame. It did so before the speed change too. More samples would smooth it and
  give back most of the time saved.
- Auto zoom was tried on recordings of the sample app only. Blinking cursors, video or toasts can mislead it.
- The week's ranking is arithmetic on numbers the owner types in. It has not run on a real campaign, and
  nothing posts or collects numbers.
- The README's hosted videos were rendered before the color fix and have not been remade.
- The retention rules encode editing practice. No film made with them has been measured with an audience.

## The studio library (2026-12-22)

The owner asked for one skill that combines the best outside skills for marketing, video, animation, 3D,
voice and editing.

- [x] Library: 105 skills from 8 sources to 516 from 33, all MIT or Apache 2.0. `scripts/library-sources.mjs`
  says what is taken from each; `library/refused.json` says what was left out and why.
- [x] Safety gate (`scripts/lib/library-safety.mjs`, tested): invisible characters, downloads piped into a
  shell, data drop addresses, usage reporting, Remotion or GSAP code. Pattern matching, not proof.
- [x] Policy change: a passing mention of Remotion or GSAP is now allowed; code or install steps are not.
- [x] `references/studio.md`: the pick to read and the command to run for each job, with a test that every
  skill and command named exists. `library search` ranks rare words higher and takes `--dept`.
- [x] `tighten`: cuts pauses from a talking recording (tested on generated footage only).

Not done or not verified:

- [ ] No Python script that came with a library skill has been run. Running them was blocked in this session.
  Next: with the owner's yes, run the FFmpeg toolkit on a real recording, then decide whether to give it a command.
- [ ] Blender is not installed here; the Blender skills and scripts are unverified.
- [ ] The studio picks were chosen from descriptions, not by trying each one.
- [ ] `check` missed captions sitting on top of `kinetic-stack` lines in both aspects. Found by eye.
- [ ] `templates` scenes cannot override a layer's layout or a text preset, so shimmer on a settling
  entrance cannot be fixed from video.json.
- [ ] Library skills are not checked against our rules one by one.
- [ ] In full quality, `zoom-through` can leave a bright sliver a few pixels wide at the left edge for two
  frames while the outgoing scene scales past the frame. It is in the captured frames, and the 15 fps draft
  does not show it. This session's film uses `dissolve` and `light-sweep` instead. Cause not found.


## Editing recordings by their words (2026-12-22)

- [x] `transcribe`: Whisper base.en on onnxruntime, word times from the PocketSphinx aligner, fillers and wordless sounds
- [x] `cut`: drop, keep and reorder lines, fillers, pauses, 9:16 crop with a chosen focus, punch-ins, captions drawn in the
  pack's type, name plate, ducked music, -14 LUFS, `.srt`
- [x] Fixed: forced alignment crashed on audio it could not match; type now shrinks to avoid ending a line on "in" or "is"
- [x] `library search` marks skills that name paid services and ranks them lower
- [x] Before and after grade: `docs/research/GRADE-2026-12-22.md`
- [ ] Not tried on a camera recording, a noisy room, an accent or two speakers. No face tracking
- [ ] Vertical shorts hold text for about 65 percent of its reading time (eval briefs)
- [ ] Five regressions against `evals/baseline.json`, present before this work too

Next session: run the editor on a real recording from the owner before adding anything to it.

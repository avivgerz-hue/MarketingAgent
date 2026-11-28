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

## M3 Audio: next

- [ ] Voice (Kokoro), alignment, music, SFX, mix, captions, loudness measurement

## M4 Design system

- [ ] Style pack schema, six packs, fonts, previews, components

## M5 First eight genres

- [ ] `video.json` v1, build command, eight genre playbooks and templates

## M6 Quality department

- [ ] Timing, type, layout, color, audio and render lint rules. Critique command. Evals

## M7 Skill layer and edits

- [ ] Edit model, versions, vocabulary maps, installers, agent tests

## M8 Hard genres

- [ ] Trailer, character shorts, code walkthrough, repo to video, invitations

## M9 Launch kit

- [ ] README with films, docs site, installer, release automation

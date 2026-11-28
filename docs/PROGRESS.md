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

## M2 Render core: next

- [ ] Project folder model and `marketingagent init`
- [ ] Multi scene films with transitions and a scene level render cache
- [ ] Aspect ratios 9:16, 1:1 and GIF
- [ ] Progress in `--json`, worker tuning, low memory mode
- [ ] Render smoke test on macOS and Windows CI
- [ ] Engine benchmarks, decide on the fallback engine
- [ ] Motion adapters: canvas and Three.js seek, path drawing

## M3 Audio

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

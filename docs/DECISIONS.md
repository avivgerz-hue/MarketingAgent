# Decisions

A dated log of architecture decisions. Newest entries go at the bottom. Each entry says what was
decided, why, and what would make us revisit it.

## 2026-11-28, M1 constitution

### D1. Render engine: HyperFrames behind our own interface

**Decision.** Use HyperFrames (Apache 2.0, pinned to 0.9.104) as the render engine, behind the
`RenderEngine` interface in `packages/engine`. Callers never import HyperFrames directly.

**Why.** It renders real HTML in headless Chrome, seeks frames deterministically, mixes audio, and
is permissively licensed. Verified by experiment, not assumption: lint, snapshot and render all
work with a hand-written timeline, render works with no network, and two renders give identical
decoded frames.

**Fallback.** A Playwright plus FFmpeg seek and capture renderer implementing the same interface.
Not built, because HyperFrames meets every need so far. Revisit in M2 with benchmarks (speed on a
2 core machine, memory, Windows behavior).

### D2. Our own motion runtime instead of GSAP

**Decision.** `packages/motion` provides `Timeline`, which implements the small GSAP shaped
surface the HyperFrames runtime calls on registered timelines. We do not use GSAP anywhere.

**Why.** GSAP is banned by rule 1. HyperFrames' own templates and docs use GSAP and load it from
a CDN, so we cannot copy them. We confirmed its package does not depend on GSAP, and that the
runtime accepts any object with `time`, `seek`, `totalTime`, `duration`, `progress`, `play`,
`pause`, `paused`, `getChildren`. Values are computed from absolute time on every seek, so
seeking is exact and there is nothing to drift.

**Consequence.** Anime.js v4, WAAPI, Lottie and Three.js adapters (planned) must be driven from
the same `seek(t)`. Anime.js ships `createSeededRandom` and `autoplay: false` seeking, which the
HyperFrames runtime already supports through `window.__hfAnime`.

### D3. Node 22, not Node 20

**Decision.** `engines.node` is `>=22`.

**Why.** The brief said Node 20 or newer, but HyperFrames 0.9.104 declares `node >= 22`. Supporting
20 would mean a render engine that refuses to start. Node 20 is also near end of life.

### D4. TypeScript 7, Vitest 4, Vite 7, Biome 2

**Decision.** TypeScript 7.0.2 (the native compiler, still invoked as `tsc`), Vitest 4.1.12 with
Vite pinned to 7.3.8, Biome 2.6.9, pnpm 10.

**Why Vite 7.** Vitest 5 pulls Vite 8, which has a hard dependency on `lightningcss` (MPL-2.0).
Rule 1 allows only MIT, Apache 2.0, BSD, ISC, OFL and CC0. Vite 7 is esbuild and rollup based and
fully MIT. Revisit when Vite offers an MPL-free path.

### D5. Excluding `sharp`

**Decision.** `ignoredOptionalDependencies: [sharp]` in `pnpm-workspace.yaml`.

**Why.** HyperFrames lists `sharp` as an optional dependency. `sharp` itself is Apache 2.0, but it
ships prebuilt libvips, which is LGPL-3.0. We verified that lint, snapshot and render do not need
it. Anything of ours that needs image processing must use a permissive library.

### D6. Scenes are sub-compositions

**Decision.** A scene generator writes `index.html` (root, mounts scenes) and
`compositions/<scene>.html` (a `<template>` holding styles, markup and the script).

**Why.** HyperFrames lints a root that contains scene content directly (it warns
`nested_structure_needs_subcomposition`), and sub-compositions are what its preview and timeline
tools understand. Using them from the first scene means the M2 multi scene work builds on the real
structure. Gotchas are recorded in AGENTS.md.

### D7. Literal timeline registration

**Decision.** Scene scripts contain the literal `window.__timelines["id"] = tl;`.

**Why.** The engine linter detects registration statically. An earlier version that registered
through a helper function failed lint with `missing_timeline_registry`.

### D8. Engine environment hardening

**Decision.** Every HyperFrames call runs with `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`,
`HYPERFRAMES_NO_UPDATE_CHECK=1`, `HYPERFRAMES_SKIP_SKILLS=1`, `HYPERFRAMES_API_KEY` removed, and
`HYPERFRAMES_BROWSER_PATH` set to the Chrome we detected.

**Why.** Rule 1. The CLI otherwise sends usage events, checks npm for updates and has cloud
rendering features. `pnpm check:offline` renders the smoke test inside an empty network namespace
as a standing proof. We also never use the `--describe` flag (it would send frames to a hosted
model) and never call `cloud`, `share`, `auth` or `publish`.

### D9. Fonts are bundled files

**Decision.** Fonts live in `styles/fonts/` (copied from Fontsource packages, OFL 1.1) and are
declared with `@font-face` in every scene. Today: Bricolage Grotesque 700 and Inter 500.

**Why.** HyperFrames fetches any family it does not find declared from Google Fonts at render
time, which breaks rule 1. Latin subset only for now, which keeps files small.

### D10. CLI shape

**Decision.** Zero dependency CLI on `node:util` `parseArgs`. Every command takes `--json` and
prints one envelope `{ ok, command, version, data?, error? }`. Exit 0 success, 1 reported problem,
2 bad usage. `main(argv, io, deps)` takes injected I/O and engine, so it is tested without a
browser.

**Why.** Rule 3, and fewer dependencies to license check.

### D11. The linter parses, it does not grep

**Decision.** parse5 for HTML, acorn for JavaScript, postcss for CSS. Rules are pure functions over
a parsed project. A line comment `ma-lint-allow <rule>` silences one finding.

**Why.** String matching flags `Math.random` inside comments and strings and misses `window.
setTimeout`. Parsing gives exact lines and no false positives from prose.

### D12. License enforcement design

**Decision.** `scripts/check-licenses.mjs` reads `pnpm licenses list`, evaluates SPDX expressions,
bans GSAP and Remotion by name, requires exact version pins for direct dependencies, and requires
`LICENSES.md` to list every direct dependency with the same version and license, plus a generated
table of the whole tree. Per-platform binaries are excluded from the generated table (they differ
per OS) but are still license checked on each OS in CI.

### D13. External programs and rule 1

**Decision.** FFmpeg, Chrome and Python are required external programs that the user installs.
They are run as separate processes and are never bundled, linked or redistributed.

**Why and a flag for the owner.** Rule 1 says every dependency must be MIT, Apache, BSD, ISC, OFL
or CC0. FFmpeg builds are LGPL or GPL, and the brief asks for FFmpeg for mixing. We read the rule
as covering what we ship and link, and recorded FFmpeg under "External programs" in LICENSES.md.
If the owner reads rule 1 more strictly, the alternative is a much larger project (our own
encoder), so this needs an explicit yes.

### D14. Deterministic means same toolchain

**Decision.** Determinism is tested by rendering twice and comparing the hash of every decoded
frame. We do not promise bit identical files across different Chrome, FFmpeg or OS versions.

**Why.** Font rasterization and encoder builds differ between machines. Pinning the engine
version and bundling fonts removes the controllable sources of variation.

### D15. Python layout

**Decision.** `audio/` is a uv project with `package = false` and a flat module,
`marketingagent_audio`, run as `uv run python -m marketingagent_audio`. `.python-version` is 3.11.
Pins use `==` and are listed in LICENSES.md.

**Why.** No build backend means no extra build dependency to license check, and scripts run in
place.

### D16. Biome does not touch Markdown

**Decision.** Markdown is excluded from Biome.

**Why.** Biome 2.6 reformats Markdown tables, which fights the generated license table and adds
noise to prose. Em dashes and other writing rules are checked by `scripts/check-repo.mjs`.

### D17. CI scope

**Decision.** Lint, typecheck and unit tests run on Linux, macOS and Windows. The full render
smoke test and the offline proof run on Linux. macOS and Windows render runs are M2 work.

**Why.** Only Linux was available to verify while building M1, and an unverified workflow step is
a liability. The workflow is therefore honest about what it covers.

### D18. Commit messages

**Decision.** Conventional commits with no attribution lines, per rule 8. `check-repo.mjs`
scans history for them.

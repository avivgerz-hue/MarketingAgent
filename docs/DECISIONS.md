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

## 2026-11-28, M2 render core

### D19. What HyperFrames actually does (read from its CLI, docs and source, then tested)

Studied before designing the engine interface, so the adapter fits it rather than guessing.

- **Slices are exact.** `render --start s --end e` renders frames `s, s+1/fps, ...` and nothing
  else. A 1 second slice at 30 fps is exactly 30 frames, and the first frame is the composition
  at time `s`. This is what lets many segments share one render.
- **Per run overhead is about 2 seconds** once warm (Chrome launch, compile, probe), and renders
  by the same user are serialized by a lock (`--wait`). So we make one HyperFrames call per
  render, not one per scene.
- **`--format png-sequence`** writes `frame_000001.png` onward. Frame content is the lossless
  screenshot, which is what we want for intermediates.
- **Progress is machine readable.** Lines like `@hf-progress {"code":"capture","done":13,"total":30,"pct":45}`
  go to the output. `--json` and `--quiet` suppress them, so the adapter does not pass either.
- **`check --json`** runs lint, a runtime pass, layout, WCAG contrast and platform safe zones in
  one browser session. The runtime pass calls `timeline.globalTime()`, so our `Timeline` has it.
  Its layout section flags TikTok, Reels and Shorts overlay zones, with numbers we now use for
  the `social` frame.
- **Sub compositions work with simultaneous mounts.** Two scenes can be live at once, each with
  its own registered timeline and a `#root` that does not collide, and the host elements can be
  transformed and clipped. This is what makes in browser transitions possible.
- **Per scene `#root` styles, fonts inside `<template>`, and `window.__timelines` literals** all
  behave as recorded in AGENTS.md.
- The adapter keeps passing `HYPERFRAMES_NO_TELEMETRY` and friends (D8). `--describe`, `cloud`,
  `share`, `auth` and `publish` stay off limits.

### D20. Engine interface: renderFrames, renderVideo, renderStill

`RenderEngine` now has `renderFrames` (a time range to numbered PNGs), `renderVideo` (a range to
a file), `renderStill` (one frame, implemented as a one frame `renderFrames`, so a still is
exactly the frame the video has), plus `audit` (the browser check), `fingerprint` (engine and
Chrome versions, part of every cache key), `lint`, `snapshot` and `probe`. Long calls take an
`onProgress` sink of `ProgressEvent` values (`progress`, `stage`, `log`). The CLI prints them as
one JSON object per line on stderr with `--json`, keeping stdout a single document.
Draft (540p, 15 fps) and master (1080p, 30 or 60 fps, optionally 2160p) are not engine settings:
the compiler lays the film out at the canvas size it is given, so a mode is a canvas and a rate.

### D21. New packages: schema, compiler, project

`schema` holds every data format (video.json, style packs, JSON Schema export, timing,
hashing). `compiler` turns a film into scene compositions, segments and stitched render
projects. `project` owns the folder on disk: init, load, modes, the clip cache, rendering,
stills, sheets, exports. The CLI is thin. This keeps each piece testable without a browser.

### D22. video.json v1 design

- Time anchors: seconds, `{word}`, `{beat}`, `{bar}`, `{hit}`, another scene's edge, and for
  layer animations `{fromEnd}`. Everything snaps to frames of the render's rate, so a film is
  frame exact at any fps.
- A scene starts where the previous one ends minus the transition overlap, so a transition is
  the overlap of two scenes. Overlap without a transition, gaps, and transitions longer than
  their scenes are errors with a fix.
- Layout is a 12 by 12 grid inside a safe frame, with anchors and per aspect overrides (`layout.at`).
  The schema has no pixel fields at all.
- Animations are `in`, `out` and `during` with named presets. Every preset is a pair of states,
  so one name serves entrance and exit.
- `z.partialRecord` is required for per aspect overrides: zod 4's `z.record` over an enum demands
  every key. A test pins this.

### D23. Text is measured at compile time

The compiler reads the real font files with fontkit (kerning on, ligatures off), breaks lines
itself, and writes every line, word and character as an absolutely positioned span. The browser
never re-wraps, so the layout we check is the layout that renders. This is what makes
"nothing clipped or overlapping in any aspect" something we can prove before rendering, and it
gives per character animation exact kerned positions. Cost: Latin only for now, and CSS must keep
ligatures and contextual alternates off to match. The browser audit is the independent check.

### D24. Animation is data

Scene compositions contain a JSON plan, not code. `MA.runScene(plan)` builds the timeline from
it. Defaults are resolved at compile time from the style's motion tokens, so changing a pack
changes the feel of every animation that did not state its own. Unmasked entrances carry a short
opacity assist so nothing is visible early; nothing fades on its own.

### D25. Transitions are rendered in the browser from both live scenes

Rejected: FFmpeg `xfade` (no eased progress without per pixel expressions, and raster only) and
compositing two decoded clips in the browser (generation loss, decoding cost). Chosen: a
transition segment mounts both scenes at once, each shifted in time so its animations are exactly
where they would be in the full scene, and the root timeline moves the two host elements. The
outgoing scene's tail and the incoming scene's head are never rendered twice.
Consequence: a transition's pixels depend on both scenes, so changing one scene re-renders its
body and the transitions on each side of it, and nothing else. That is the minimum that is correct.

### D26. The scene cache

A film is cut into segments that cover every frame once: each scene's body and each transition.
A segment's key hashes the compiled markup and plan, fonts, canvas, frame rate, compiler version
and the engine fingerprint. Dirty segments are stitched into one project and rendered in one
HyperFrames call, then cut into per segment clips (near lossless H.264) in
`.marketingagent/cache/clips`. The master encode joins the clips once. A re-render with nothing
changed takes under a second. Clips are never edited, so a stale clip can only be unused. There is
no automatic pruning yet: `ClipCache.prune` exists for M7's versions.
Host times are written to six decimals, so a segment boundary can be 5e-7 s off a frame; the
test that compares stills across processes and the frame count check guard against drift.

### D27. Exports

MP4 is the master file (H.264, yuv420p, faststart). WebM is VP9. GIF is two pass (palette then
dither) with a size limit (default 8 MB) met by shrinking width and frame rate, and written aside
then moved into place so a failed export never destroys an existing file. PNG and poster use the
same still path as everything else.

### D28. Two layers of layout checking

The compiler checks everything it can know without a browser: text fit per aspect, overlap while
both layers are on screen, safe areas, reading time, animation collisions. `check --browser`
adds the engine audit at the rest frame of each scene, at master size (a draft canvas would
scale text below WCAG's large text threshold). Known false positive: HyperFrames reports
`content_overlap` for padded mask wrappers of stacked lines and for letters still hidden at the
first frame. No glyphs overlap, which the contact sheets confirm.

### D29. Social safe frame

`layout.frame: "social"` is the part of a 9:16 frame that TikTok, Reels and Shorts all leave
clear: about 11 to 72 percent of the width and 15 to 65 percent of the height, from HyperFrames'
platform zones, inset slightly. On other aspects it is the title frame. The earlier guess in
QUALITY_BAR (top 12, bottom 20, right 14) was too optimistic.

### D30. Dependencies and data added

zod 4.6.7 (MIT), fontkit 2.0.4 (MIT, already in the tree via HyperFrames) with its types, Bricolage
Grotesque 800 and Inter 600 (OFL), and 75 Lucide icons (ISC) vendored by `scripts/vendor-icons.mjs`
instead of installing the 75 MB icon package. Recorded in LICENSES.md.

### D31. CLI changes

`render` now renders a video.json project. The M1 behaviour (a raw HTML folder) is `render-html`.
New: `init`, `still`, `sheet`, `export`, `check`. `title-card`, `lint`, `snapshot`, `frames` and
`doctor` are unchanged.

### D32. The fallback engine is still not needed

Measured: a cold 10 second film renders in about 15 s at draft and 45 s at master per aspect on 4
cores, with one engine call per render. Revisit when the benchmark on a 2 core machine (still open,
see PROGRESS) says otherwise.

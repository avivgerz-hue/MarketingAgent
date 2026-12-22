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

## M3: the audio department

### D33. Word timing comes from the voice model, not from a transcript

Kokoro predicts how many 25 ms frames each phoneme lasts (the `/encoder/Cast` tensor, 600 samples
per frame at 24 kHz) and builds the audio from exactly that. The stock ONNX file hides it. We
append one protobuf field to the model bytes in memory (protobuf merges a repeated message, so a
second `graph` holding one extra `output` extends the graph; no `onnx` package, no copy of the
325 MB file) and read the durations: they sum to the audio length exactly. Word times are then exact
for the audio we got, and nothing is transcribed, so the script stays the ground truth.
faster-whisper was the planned fallback; it is not needed for Kokoro, its weights live on a host
this build environment cannot reach, and a model that guesses words is the wrong tool when the
words are known. Providers with no native timing (Chatterbox) are force aligned with PocketSphinx
(BSD), which is asked only WHEN each known word is spoken, using our own phonemes as pronunciations
so brand names align like any other word.

### D34. Sync is verified against the clean voice, one line at a time

PocketSphinx and Kokoro put word starts in slightly different places: on the launch film the
aligner starts words a constant ~85 ms earlier than the model's token boundaries (it counts the
transition into a word, the model counts the phoneme). Comparing the mix to the model's times would
blame the mix for a difference of definition. `mix` therefore aligns the final mix and the clean
voice stem with the same aligner and reports the difference: median 10 ms (the aligner's 10 ms
frame), mean about 20 ms, limit 80 ms. It also reports the raw difference to the captions and the
aligner's own bias for transparency. Each voice line is aligned inside its own window (the line
plus 0.4 s), never the whole file: with the whole file, a transition effect in a silence pulled the
word after it up to 1.3 s early, which was reported as drift that did not exist. A mix that delays
or shifts speech fails; a convention difference or a whoosh does not.

### D35. Our own text to phoneme front end

`kokoro-onnx` needs `espeakng-loader` and `phonemizer` (GPL-3.0 espeak-ng) and `misaki[en]` needs
`num2words` (LGPL-2.1) and spaCy with a downloaded model. Rule 1 forbids GPL and LGPL, so we use
the Kokoro model directly with: misaki's US gold and silver dictionaries vendored as gzip (Apache-2.0,
1.4 MB, the data is what we wanted from it), stem rules for plurals, past tense and `-ing`, our own
number, year, ordinal and money speller, acronym spelling, a small letter to sound fallback for
unknown words (reported as `unknownWords` so they can go in the lexicon), and a project lexicon
(`say` or `ipa`) that overrides everything. Heteronyms use the dictionary default. This is the
weakest part of the voice path and the first thing to improve if a word is mispronounced.

### D36. Python dependencies and the numpy and scipy exception

Direct: numpy, scipy, onnxruntime, pocketsphinx (all pinned). numpy and scipy are BSD-3-Clause,
but their PyPI wheels contain GCC runtime libraries (libgfortran with the GCC Runtime Library
Exception, libquadmath LGPL-2.1+) and zlib licensed code as separate shared libraries. They are
installed on the user's machine by uv, never bundled or redistributed by this repository, and
nothing permissive replaces FFT and filtering. This is recorded as an exception for the project
owner to confirm or overturn. `onnx` and `misaki` were removed from the dependency list during the
session once the two things we used from them (a graph patch, two dictionaries) were done in
twenty lines and 1.4 MB. Python moves from 3.11 to 3.12 because scipy 1.18 needs it.

### D37. CC0 sample library, built once, shipped small

Procedural synthesis alone sounds thin and "video game" for piano, harp, strings and mallets, so
the composer plays real recordings: Steinway B piano, concert harp, kalimba, marimba, glockenspiel,
vibraphone, tubular bells, cello, viola and violin sections, pizzicato strings and a handful of
percussion, from VCSL and VSCO 2 Community Edition, both CC0 1.0 (verified from the LICENSE file
of each repository). `audio/tools/build_samples.py` picks files, trims to mono 44.1 kHz FLAC (206
files, 17.5 MB), records each source file, its SHA-256, the library and commit in
`samples/manifest.json`, and measures pitch so the root note is right (libraries disagree on which
octave is C4: the shift is found per instrument). Drums, basses, pads, plucks, leads, the Karplus
Strong guitar, effects and reverb impulse responses are synthesized by us, so they are CC0 by
construction. A pack that is not in the repository would break "works offline after one download".

### D38. The composer: layers on an energy curve

A mood is data (tempo and key range, chord progressions, layers). Each layer has an `enter`
energy, patterns from sparse to busy, a gain relative to a measured reference (every instrument is
leveled by its own active loudness first, because recordings differ by 20 dB), a send to a
procedural reverb, optional sidechain pumping from the kick, and a register. Tempo is nudged so a
whole number of bars equals the duration exactly; the last bar resolves to the tonic and fades.
Risers, crashes and snare fills sit at energy jumps; named hits snap to the nearest beat and get an
impact. Melodies repeat a two bar motif built from the scale around the chord, with the fourth bar
varied. Taste cannot be heard here, so it is checked by numbers (loudness, true peak, spectral
balance per layer, onset density per half) and by spectrograms read by the agent.

### D39. Bugs the new work exposed in M2, fixed

1. `count` was not masked, so a counter sat visibly below its row before it started (a number
   showing "0" at the wrong place). It is now masked like `rise` and `drop`.
2. A masked unit travelled 110 percent through a mask that is padded 32 percent below, so the tops of
   tall letters showed as small dashes at rest. Units now travel 165 percent down and 135 percent up
   (`maskHiddenPercent`). `COMPILER_VERSION` is 3 because scene pixels changed.
3. `during` animations were forced to unit "block", which made a word by word highlight
   impossible. `highlight` keeps its unit.
4. A `pop` and a `bump` on the same layer whose times overlap are refused by the timeline at render
   time. `check` still does not see this; the render error names the two tweens. (Open: move this
   into `check`.)

### D40. Captions are one overlay scene mounted on every segment

Burned in captions are compiled like any scene (same text measurement, same audit) as one scene
the length of the film, with a transparent root, then mounted above each segment (and above both
scenes of a transition) with the time offset of that segment. A segment's cache key includes only
the cues that touch it, so editing a caption re-renders only the clips around it (tested end to end).
Captions are laid out in the lower third (rows 10 to 12 of the title frame; inside the `social` frame
on 9:16) and scenes keep that band free.

### D41. Loudness is controlled by measurement, not by trusting a filter

FFmpeg's `loudnorm` in linear mode cannot raise a mix whose peaks have no headroom, so a single
pass lands off target. `mix` runs the two pass normalization, measures the finished file with
`ebur128` (integrated loudness and true peak), and corrects the target and the true peak ceiling
up to four times until the result is within 0.3 LU and under the ceiling. Ducking is measured the
same way: the sidechain ratio is adjusted until the music dips by the requested amount while
speech is present. The report carries what was delivered, not what was asked for.

### D42. Left open

ACE-Step and Chatterbox are written against their public APIs, import lazily and are covered by unit
tests with stand in models, but have not run on real hardware (no GPU in the build environment, and
the model hosts are not reachable from it). The G2P letter to sound fallback is crude. Voices are
English only. `check` does not yet see two tweens on one property that overlap.


## M4: the design system

### D43. A pack is a folder of four JSON files, and its motion is data the compiler reads

`styles/<id>/` holds `tokens.json`, `motion.json`, `audio.json`, `caption.json`, a generated
`grade.cube` and a `README.md` study. The compiler assembles them into one `StylePack`. The
preset `auto` (for entrances and exits) and the transition type `auto` look up the pack's own
move for the layer's role and the pack's own transition list, so one `video.json` becomes a
different film in each pack with no edits. That is what makes `style-showcase` one file rendered
twelve ways, and `preview` a fair comparison.

### D44. Scene starts are fixed; transition overlap hangs off the end

A scene with no length of its own now runs until the next scene's `start` plus the overlap of the
transition between them. A pack's transition length therefore changes how long two scenes are on
screen together, not where any scene begins, and the film keeps its length in every pack.

### D45. Variable fonts are TrueType

fontkit cannot apply variation settings to a woff2 file (it rebuilds the font from a plain sfnt
directory, and woff2 stores glyphs transformed). The three variable families (Fraunces, Archivo,
Unbounded) are converted once to TrueType by `scripts/vendor-fonts.mjs`, and the same file serves
the browser through `font-variation-settings`. Text is measured at the exact weight and axes the
role asks for. Axis animation changes glyph shapes inside slots measured at the final setting.

### D46. Motion blur is sub-frame blending, only where something moves

Master renders blend sub-frames (4 per frame on bodies, 6 on transitions, a window of
`round(subframes x shutter / 360)` of them). To keep the cost down, `planSegments` splits a body
into still pieces rendered once per frame and moving pieces (where a movement preset, a counted
camera move or a moving transition is active, padded by two frames) rendered at 4 or 6 times the
frame rate; each frame rate is its own render project. A shutter under about 130 degrees means no
blur and no extra cost. The blend is done by numbered images, never by timestamps: FFmpeg's
`select` and `setpts` on a 180 fps image sequence gave wrong frame counts, so every clip is also
checked to have exactly the frames the plan expects before it is cached.

### D47. The finishing pass is applied at assembly, not per clip

Grade (a 17 point `.cube` generated from the pack's recipe, mixed in by `finish.grade`), chromatic
aberration (the red channel scaled up slightly), light leaks (a soft moving blob drawn small and
screened over), vignette and grain (fixed seed) are one FFmpeg filter graph over the assembled
film. Clips stay raw, so changing a finishing value never re-renders anything. Depth of field and
parallax are in the markup (layers grouped by `depth`) and so are part of the clip key. The bitrate
of a master is capped (18 Mbit/s at 1080p) because grain does not compress: an uncapped finished
10 second film was 87 MB.

### D48. Three typefaces, not two

A pack has a display, a text and an accent slot (labels, notes, captions). The lint rule became
`max-three-typefaces`.

### D49. Brand adaptation moves lightness, never hue

`brand` reads colors from an SVG (fill, stroke and stop attributes) or from an image through
FFmpeg, clusters them, and sorts brand colors from neutrals by chroma and lightness in OKLCH. The
strongest becomes `accent`, the second `accent2`. Contrast is repaired by stepping lightness until
the pack's own floors are met, so a pale brand color becomes a darker version of itself rather than
a different color. The pack's fonts and motion are untouched.

## Milestone M5: genres and the scene library

### D50. A template is a pure function from params to layers, expanded before timing

A scene may carry `template` and `params` instead of `layers`. `expandVideo` runs first in
`compileFilm`, validates the params with the template's zod schema, and replaces the scene with the
layers the template builds. Everything after it (timing, layout, checks, caching, the audio steps
that read `film.video`) sees ordinary layers, so templates need no special cases anywhere. Wrong
params become an empty scene plus an error naming the field, never an exception. Templates know
nothing about pixels: they use roles, color tokens and grid boxes, with the 16:9, 9:16 and 1:1
boxes written out by hand (a square canvas defaults to the 9:16 boxes, which fit it better than the
wide ones).

### D51. Composite components expose units; animations pick parts by unit and index

A chart, a diagram, a code block, a device and a logo are single layers made of many parts. Each
part carries a data attribute and the component reports selectors for `items`, `paths`, `labels`,
`notes`, `lines`, `chars`. Presets already worked on units, so a bar chart grows its bars with
`grow` on `items`, draws its line with `draw` on `paths` and fades its value labels in after with
`fade` on `labels`, with no chart specific code in the motion package. Two small additions make one
layer's parts arrive on separate cues: `only` (indexes) and `enter` (play hidden to shown inside a
`during` list). A diagram step lands on the word that names it with
`{ "preset": "pop", "unit": "items", "only": [2], "enter": true, "at": { "word": 14 } }`. Counts are
derived from the markup, and an animation that names a unit the component does not have is a
compile error (`no-units`) instead of a render time failure.

### D52. Motion that depends on geometry is computed by the component, played by one preset

A cursor that glides to an element, a zoom into a region and a ring around a target need pixel
positions, which a template cannot know per aspect. The device component computes keyframes in its
own screen coordinates (a cursor path with a slight arc and a hand like ease, click ripples, zoom
transforms, rings) and writes them as `data-kf`. The `track` preset only interpolates keyframes at
the current time. `race` works the same way for bar races. Both are pure functions of time.

### D53. Text in code and charts is typeset by us, highlighted and formatted at compile time

Shiki (sync core, JavaScript regex engine, 16 grammars imported statically) highlights code into
nine categories painted with the pack's own colors, adjusted until they reach a contrast floor on
the panel. The monospace face is exempt from the three typeface limit and so are KaTeX's math fonts
(the lint rule exempts them by name). d3 scales, shapes, formats and geo do the chart math; world-atlas
gives the map. Numbers are formatted for people (12.4K, $4.8M, 42%). Nothing runs at render time.

### D54. The 3D logo turn is CSS 3D, not Three.js

WebGL needs a GPU or a software rasterizer and its output varies between machines, which breaks the
"same frames from the same video.json" rule. The turn is a stack of the mark's layers translated in
Z (an extrusion) rotated about the vertical axis. It is honest to call it a CSS 3D turn. Three.js
scenes are not built.

### D55. Screens are captured by driving a page with Playwright core and a system Chrome

`capture` takes a spec (a URL or a static folder served on a local port, a viewport, a scale, shots
with `setup` and `then` steps), photographs each shot at 2x, and records the bounding box of every
element it will interact with as shares of the screen. The `app-shot` template reads that manifest.
Clips are sequences of screenshots swapped on cue (`screens`), not video. Capture is a build time
step like `voice`; rendering still needs no network.

### D56. Platform safe zones are data

`data/safe-zones.json` holds the interface areas of TikTok, Reels and Shorts as pixel rectangles on
a 1080 by 1920 frame, from the platforms' public guidance. They are approximate and say so. The
`social` frame (the intersection) already keeps scenes clear of all three. `check --platform` warns
when a layer's ink overlaps a zone by more than 4 percent, and `safezones overlay` draws the zones
on any image so a person or an agent can look.

### D57. Playbooks are data with a schema; the prose lives in the skill

`genres/<id>/playbook.json` is validated by a zod schema (JSON Schema in `schemas/`) and cross
checked against the template registry, the style packs and the transition list (`genres validate`).
`genres plan <id> --duration N` turns the beats into a scene list whose lengths add up. The reference
page for each genre in `skills/marketingagent/references/genres/` is generated from the playbook plus
a hand written paragraph on how a professional approaches the genre, so the two cannot disagree.

### D58. Captions and the progress bar share one overlay scene

The progress bar is a line that grows across the whole film, mounted on every segment as part of the
caption overlay scene (which already existed, spans the film and is keyed by the cues near each
segment). A film with a progress bar and no captions still gets the overlay.

### D59. The roadmap after M5 is reordered around measurement (M6 to M11, then ratchet rounds)

Until M6 the agent judged films from contact sheets, which cannot show motion, timing or sound, so
motion scores were capped at 8. The program is now: M6 The Eye (see and measure everything), M7 motion
craft and visual vocabulary, M8 the director and sound, M9 real material (demos, brand, repo to
video), M10 cinematic, 3D and characters, M11 edits, speed and launch, then repeating ratchet rounds
that may only raise the committed eval baseline. Kept from the old plan: the lint rules of the old
M6 (all folded into M6), the edit model, vocabulary maps, installers and agent tests (old M7, now
M11), the hard genres and Lottie and Three.js (old M8, now M7 and M10), and the launch kit (old M9,
now M11). New: the director, sound design, real material, speed work and the ratchet.

### D60. Motion data comes from running the real runtime on stand in elements, not from a second model

`motion.json` is produced by building each scene's real `Timeline` in Node on plain stand in
elements and reading its tracks back (every keyframe segment, with start, end, from, to and the ease
name). One model means the graphs, the lint rules and the browser cannot disagree. It also moves
"two tweens on one property overlap" from a render time failure into `check`.

### D61. Critique analyses at the film's own frame rate and renders a small preview

`critique` compiles at draft size but at the film's frame rate (30), so every rule about frames and
beats answers as the master would: a 15 fps compile moved cut times by up to 33 ms and made good
cuts look late. The preview it renders is a draft (540p, 15 fps) by default and an animatic (270p,
10 fps, `--animatic`) for the evals, which cuts a 30 second film from about 80 s to about 25 s.
Shimmer needs a real draft and is skipped in an animatic.

### D62. Banding is judged on pictures that can band; Chrome dithers its gradients

Chrome dithers CSS gradients, and the draft encode keeps the dither, so a gradient made by the
renderer does not band. Banding comes from images, from FFmpeg filters and from a grade without
grain. The check reads the lossless still of each scene (a staircase of six or more flat runs, each
one level from the last) and downgrades to a note when the pack's master grain hides it. The
museum's banding film uses a 16 level image for that reason.

### D63. Shimmer is measured, and `will-change: transform` on worlds and text blocks halves it

The critique follows the centroid of a scene's main text across 24 frames and reports what is left
after a smooth fit. Slowly drifting text jittered by 0.17 px; putting `will-change: transform` on
`.world` and `.tb` composites those layers and brings it to 0.07 px, under the 0.1 px limit. It
changes pixels, so the compiler version is 6.

### D64. Text contrast is measured around the letters, not over the layer's box

A layer's box can hold a pill, a card or a bright patch of the ground, and a median over the box
read a CTA button as 2.2 to 1 when it is 4 to 1. The measurement now walks out of each glyph pixel
(pixels of the text color) to the first other pixel and a little past the antialiased edge, and takes
the worst of the 10th and 90th percentile of what it finds. Text that is nearly the color of its
whole region is reported as lost (1.2 to 1). Under 4.5 is a warning, under 2.6 an error; large type
needs 3.

### D65. The eval builder is deterministic and uses no model

`evals/lib/build.mjs` turns a brief into a video.json with the genre planner, the first buildable
template of each beat and a campaign's copy. It stands in for an agent that follows the skill, so
the suite measures the toolbox (templates, playbooks, compiler, lint, audio) and not a language
model, runs in CI without secrets, and gives the same films every time. The cost is that the films
are plainer than an agent's; the ratchet only cares that they do not get worse.

### D66. The MA Score and the ratchet

The score is the weighted mean of ten parts, each 0 to 1 from objective numbers (see
`evals/README.md`); parts that do not apply to a film are left out. The baseline is committed;
`pnpm eval` fails when a score falls more than 1 point or any count of findings grows; raising the
baseline is `pnpm eval:accept`, which refuses to run over a regression. Render speed has a wide
tolerance because CI machines differ.

### D67. The museum is generated and committed

`evals/bad/make.mjs` writes 30 films (video.json, case.json, sometimes a script that makes audio with
FFmpeg) and the folders are committed, so people and agents can open them. A test requires, for
each, the right rule, scene, element, a frame number and a fix of more than a few words. Audio films
are made from synthetic tones so no model is needed.

### D68. Hold time understands narration and transitions

A text block the voice says while it is on screen needs `max(0.9, words / 3.3 + 0.3)` seconds, not
twice the reading time, and never more than the plain rule. A transition still shows the leaving
scene, so 40 percent of it counts as readable time. The tolerance went from 0.05 s to 0.1 s (three
frames at 30 fps). Together they removed the false positives that M3 left in launch-30s.

### D69. Words behind a mask are not reported by the browser audit

The 9:16 audit measured words that wait below their mask or have left through it and reported them
outside the safe zone. A finding about a word is now dropped when every layer holding that word is
still entering or already leaving at that moment; the settled sample of each scene still catches
the real ones.

### D70. A perceptual hash regression suite for the examples

`evals/hashes.json` holds, for each example film, a 64 bit dhash and a color signature of the
settled frame of every scene and the middle of every transition. A test renders those frames and
compares: a few bits of difference is noise, more is an unintended change. `node
scripts/hash-examples.mjs --update` moves the baseline when a change is meant.

### D71. The render timeout grows with the frame count

The engine stopped any render after 20 minutes. A 30 second master at 120 fps (3168 frames, one
worker, about 2.5 frames a second) needs about 27 minutes, so it died at frame 2680 twice. The
limit is now the larger of 20 minutes and 1.5 s per frame (`renderTimeoutMs`). An explicit
`timeoutMs` still wins.

### D72. The shimmer film leaves the museum, the clipped text check learns its limits

Marking text and worlds `will-change: transform` (compiler version 6) made slow drifts, scales and
pushes smooth in the draft, so no honest film shimmers any more in the museum; the case was
replaced by `hold-too-short`. The shimmer rule stays, with unit tests on synthetic frames, because a
few shipped films still show 0.16 to 0.33 px of crawl. The clipped text check now accepts a
neighbouring letter after a cut stroke (the old check wanted bare ground 60 px in), and when the
camera is still it only counts edge pixels near the words' own box, so a divider tip on the frame
edge is not a clipped word. The focal conflict case uses two loud entrances: masked rises count as
quiet reveals.

### D73. Principles are effects over tweens, derived from one vector per pack

Arcs, squash and stretch, drag and idle drift are not tweens. They are pure functions of time added
to an element's transform by `Timeline.addEffect`, reading the tweens that already move it (`sample`),
so they can never raise "two tweens on one property". Every pack carries a motion vector (energy,
bounce, precision, weight, rhythm). `principlesFromVector` is the only place that turns it into
numbers (overshoot, settle time, spring stiffness and damping, anticipation, follow lag, idle size,
arc, squash, drag, handheld). The twelve vectors were chosen to match the durations, staggers and
overshoots the packs already had, and a test measures the compiled motion of one scene in every pack
and checks it against its vector, so the personality cannot drift from the numbers.

### D74. The choreographer only fills what the author left open

It places an entrance whose `in` has no `at`, never moves an explicit one, and never overwrites a
`direction`. Templates give every layer an `at`, so they render as before. The scene is built twice:
once to learn each layer's unit counts and durations, once with the hints. Its decisions, with a
reason each, are in `motion.json` so the critic can explain a scene.

### D75. A magic move is a carrier layer, not a trick on the transition

Elements inside a faded or wiped scene cannot escape the scene's transition, so the keyed object is
copied into a synthetic overlay scene mounted above both scenes of the transition (like the caption
overlay). The originals are hidden by a one frame switch half a frame before the carrier starts and
half a frame before it ends, and the carrier is at rest one frame before the transition ends, so
the hand over is exact at every frame rate (checked on a draft: the same pixels before and after).
Camera moves of both scenes are folded into the carrier's start and end positions. Rotation is
ignored. Text that wraps differently in the two scenes jumps; the compiler warns when the words differ.

### D76. Kinetic typography is a registry, shapes morph without a library, shaders are 2D canvas

44 animators live in one table with metadata (unit, slots, reading share, seeded, properties) that
the compiler, `animators list` and the docs all read. Animators built on an existing preset are
aliases resolved at compile time. Path morphing is about 300 lines of our own (flatten, resample to
equal arc length, align winding and rotation, blend, smooth with Catmull-Rom) instead of flubber, so
no dependency was added. Shader backgrounds draw with the 2D canvas on the CPU at three quality
levels, redrawn from the film clock on every seek. `luma-dissolve` is a luminance mask whose matte is
seeded SVG noise, regenerated per frame at 192 by 108 pixels. Not done: Rough.js (the sketch look is
our own seeded wobble), Lottie, D3 adapters.

### D77. The director's tools give structure and validation; the words stay the agent's

`concepts` scaffolds three directions (problem first, transformation, bold claim, and a fourth angle
for `--n 4`) from the genre playbook: beats, lengths, a template per scene (with that template's
example copy in its params), a pack per concept, an energy curve that follows the beat names. It does
not write copy. `concepts --check` is what makes that safe: it fails on an empty title, logline,
metaphor or hook, on example copy left in a scene, on invalid params, on a hook that is not in the
first scene, and on concepts that are alike (hook words, logline, metaphor, pack). A tool that wrote
the copy would produce three films that share a voice, and an agent that trusted it would stop thinking.
`storyboard` renders real frames of the real compiled concept (one engine call per concept), so the
choice is made on what will be rendered, not on a mock-up.

### D78. Copy craft is rules with rewrite rules, in `check` and `copy`, not in the MA Score

Every finding carries a rewrite rule (what to do, not just what is wrong). The linter is pure over
copy and numbers; the motion data supplies when the first words appear. It sits in `check`, `copy` and
the new sub-scores, not in `critique`'s findings, because the stand in builder of the eval writes
fixed campaign copy and a new rule there would only move numbers, not teach anything. The builder now
opens on a promise (the campaign's tagline), as the skill teaches, which is the change the hook
sub-score measures. The type engine learned two copy rules at the same time, because a lint that the
engine then violates is worse than none: two sentences that each fit a line are set as two lines,
and line breaks are chosen by a small dynamic program that penalises ending a line on a, the, of,
to, your and so on and uneven lines (compiler version 8).

### D79. Sound is spotted from motion data and placed by each sound's own peak

`spotEvents` reads `motion.json` (what really moves, when, how fast, how far, how big, where on the
frame) plus the authored device cursors, and `sfx` (auto by default) chooses by velocity, distance,
size and position, colors by the pack's material (glass, paper, synth, wood, digital), pans by x and
sends to the pack's room. A sound is placed so that its loudest instant, found with a 3 ms window for
a tap and 40 ms for a swell, is on the visual event; the plan file records event time, peak time and
the offset, and `critique` measures it again from the dry track (not the wet one: a reverb smears a
swell's peak by tens of milliseconds and the room is not part of the hit). The whoosh of a transition
peaks on the middle of the overlap, where the picture changes. `--classic` keeps the old placement.
Honest limit: the visual event is a time in the plan, and a viewer sees it on the next frame (33 ms
at 30 fps), so "within 20 ms" is against the plan.

### D80. Music reads the film: the tempo serves the cuts, the ending is a decay to the last sample

The composer chooses, among bar counts within 12 percent of the requested tempo, the one whose beats
put the cuts closest, counting how far each beat is from a frame (a cut can only sit on a frame), so
a 30 fps film prefers 15 frame beats (120 bpm). A reveal scene becomes a drop (energy ramp over two
bars, the last beat hollowed out, crash and impact on the downbeat), a `logo` hit a sting, dense
speech a breakdown. A slow macro gain (about 7 dB across the energy range) is applied after the
compressor so a build is felt, because the bus compressor and normalisation otherwise squash it. The
last chord is struck on the last downbeat and falls 36 dB along a real decay curve, closing to zero
in the last few milliseconds, so it is audible until the final frame. Stems are cut from the finished
music by short term energy shares that sum to one, so they add back to `music.wav` exactly (tested).

### D81. Speech aware ducking is a role matrix, not a fixed sidechain

Each stem steps aside by its role (lead 15 dB, harmony 11, fx 10, drums 6, bass 5), starting 150 ms
before a phrase, deeper for denser speech, released over half a second, with 2 to 4 kHz carved a few
dB in the stems that live there. Drops and stings are exempt for half a second. The FFmpeg sidechain
stays, set to a light 2.5 dB, to catch what the matrix cannot. The mix measures the result (voice 10
dB over music while speaking on the Streakly film) and `critique` measures masking per phrase.

### D82. A brand name is built from words the dictionary has

The voice dictionary (misaki, Apache 2.0) is the only source; the new fallback composes it: a known
word plus an ending (`streak` + `ly`) or two known words joined (`ping` + `board`), before letter to
sound rules. No GPL or LGPL phonemizer was added. The word is still listed in `unknownWords` so the
author checks it, and `lexicon --check` says where every word's sound comes from.

### D83. The eval keeps its score and adds four sub-scores, with a legacy switch for before and after

The MA Score formula is unchanged (the ratchet would otherwise measure the formula, not the film).
`hook`, `message`, `rhythm` and `sound` (0 to 100, `critique/src/subscores.ts`) are stored with each
brief and may not fall by more than 3 points. `MA_EVAL_LEGACY=1` runs the pipeline as it was before
M8 (the old composer without cues or stems, classic effects, the old builder's introduction hook), so
before and after are measured on one machine on the same briefs.

### D84. A sound is "in sync" when its dry peak is within 20 ms, and a neighbour's tail is not a measurement

Sync is read from the dry effects track (`sfx.dry.wav`), where the reverb send cannot move a peak. A
sound whose window is covered by another, louder sound that is still ringing cannot be measured
independently, so it is judged from the plan's own computed offset and not from the waveform (the
first full eval flagged 11 films for a 55 ms "error" that was a whoosh's tail under a swish). A roll
of counter ticks or typed characters is one sound for the density lint, not twelve. Films under
10 seconds skip the per second rate and the loudness range (a 3 second sting is all hits and has no
range to measure).

### D85. Every mood must still be ringing when the film ends

The music ending lint measures the last chord against its own peak (45 dB down). Three moods (warm
acoustic, playful, playful pizzicato) died 0.3 to 1.2 s early because their ending instrument is
plucked. Each now adds a sustaining string line to the last chord only, and a test composes every
mood and requires the tail to be audible within 200 ms of the last frame.

### D86. Snap puts a cut on the nearest frame of the beat, and the animatic uses every core

The snap used to call a cut "on the beat" within a frame and a half (50 ms at 30 fps), so a tempo that
did not divide the frame rate left a mean 20 ms error. It now moves the cut by whole frames to the
frame nearest the beat (at most half a frame, 17 ms, remains). The animatic renders with every core
and encodes its clips side by side: a 30 second 16:9 animatic dropped from 90 s to 33 s on 4 cores.
The brief's 20 s target is not met (see PROGRESS): the browser capture costs about 70 ms a frame per
worker and the fixed start up is 9 s.

### D87. The caption safe layouts trade size for safety on 9:16

A template that keeps its content out of the caption band by living in the social frame is smaller
than one that fills the tall canvas. It is the right trade (a caption on top of a headline is an
error), and it costs a lower measured contrast where a gradient sits behind small text, so the muted
ink of `soft-gradient-saas` was darkened a step.

## M9 Real material

### D88. Capture, brand fetch and repo clone are authoring time and opt in

Three commands touch the network or run a browser against something that is not ours: `capture <url>`,
`brand --from <url>` and `repo <github url>`. They run only when the agent calls them with an address
(or a folder, which needs no network at all), and they never run as part of `render`, `check` or any
other command. `render` stays offline: `pnpm check:offline` still passes. A local folder or a static
site is served from a loopback port and the capture is allowed to visit that origin only (more with
`allowOrigins`). The repo clone is a read only, blobless, hook free `git clone` of a public address
with `GIT_TERMINAL_PROMPT=0`, into a temp folder that is removed after the scan. `repo` never runs the
repository's code unless `--help-cmd` is given, and the help command's output is the only output shown.

### D89. A capture is a fresh, redacted browser profile

Every capture opens a new browser context: no cookies, no storage, no cache, no logins, service
workers blocked, reduced motion on. Elements matching `redact` selectors are blurred in every shot, and
emails, phone numbers and API key shaped strings in the visible text are blurred automatically unless
`blur.auto: false` or the string is in `blur.allow`. The command prints a report of how many were
blurred in which shot, so the agent can say so to the user. Nothing in the capture is sent anywhere.

### D90. The demo scene is a plan, not a recording

The cursor, camera, typing and scroll are computed from the capture manifest by a pure planner
(`packages/scenes/src/demo`): Fitts law timing along a curved path with a seeded overshoot, a critically
damped spring camera with a minimum hold and a pack maximum zoom, typing with a seeded human rhythm,
and scroll from a full page screenshot. The same plan feeds the component, `demo plan`, the demo lint
and sound spotting (click, typing and swap events), so they cannot disagree. A scene that gives neither
`duration` nor `end` takes its length from the template (`TemplateOutput.duration`), so a demo is as long
as its plan.

### D91. Screens mode puts hotspots in video.json

`screens` copies stills in, guesses the device from the aspect ratio and writes a `screens-demo` scene.
Where to tap is judged by the agent looking at the image, so the coordinates live in `video.json` as
shares of the image (`x, y, w, h`), where the agent can write and the linter can check them. The tool
does no image recognition.

### D92. Brand extraction clusters, then fixes contrast

`brand --from` reads a page or a folder and clusters its colors in a perceptual space into a palette
whose roles (ground, ink, accent, muted) are then adjusted until the contrast pairs pass the same
thresholds the style packs are validated against. Fonts map to the nearest bundled OFL family by class
and weight, not by name. The result is a custom style pack made from the nearest built-in pack, written
into the project's `styles/` folder and checked with `styles validate`. Brand data is written to
`brand.json` so later commands (logo, repo) read tone and energy from it.

### D93. Logo reveals are chosen from what the file is

`logo` parses an SVG into parts (paths with their fill, stroke, bounding box and transform baked) and
picks the reveal from facts about them: line art draws on; three or more separate pieces assemble; one
or two simple solid shapes morph out of a circle; a gradient or an intricate mark takes a light sweep;
overlapping shapes and wordmarks mask in. A bitmap logo gets only the mask or sweep reveal: tracing a
bitmap needs potrace or similar, which are GPL, so it is not done. A 5 second sting lands the logo on a
downbeat with the sonic logo on the hit (`markers.hits.logo`), and a 2 second outro reverses the reveal.

### D94. `repo` writes the draft, the agent writes the film

`repo` reads the README, manifest, license, changelog, tags, git history, pictures and code and writes a
brief, three scaffolded concepts (the M8 tools), the concept it picked and why, and a 30 second film
and a 15 second vertical short whose scenes are filled with the repository's own words, code and
terminal output. Copy is cut to what the screen can hold (a hook of at most 7 spoken words, bodies of at
most 6) and never invented: a fact that is not in the repository (a star count, a download count,
terminal output the repository never printed) is left out. The result passes `check`, and is a first
draft: the skill tells the agent to rewrite the voice lines and look at every frame.

### D95. The release workflow reads no secrets and renders silent

`init-action` writes one workflow file. It builds this tool on the runner from a pinned ref, makes the
film with `repo --no-voice` (the voice model is a 350 MB download), renders both aspects and attaches
the files to the release with the run's own `GITHUB_TOKEN`. It declares `contents: write` and nothing
else. A test parses the YAML and fails on any `secrets.` reference or any expression other than
`github.token`.

### D96. The Made with card and the badge are off unless asked for

`badge` writes a static SVG badge (nothing is fetched when a README shows it) and prints the Markdown.
`badge --end-card` appends a 2.5 second "Made with" scene to a project; `repo` adds it by default because
a repository film is the project's own. Client work never gets it unless the agent adds it.

### D97. A 9:16 device stays above the caption band unless the scene says captions go up

The caption band on 9:16 starts at row 8, and the lint measures the real caption ink, so a phone in
rows 2 to 11 collided with it. The demo templates now keep the device in rows 1 to 6, about half the
frame. That wastes the lower half, so `demo` and `screens-demo` take `captions: "upper"`: the device
moves low and large, and the film sets `captions.position` to `upper`. The two settings are separate
on purpose (the template cannot see the film's captions); `check` reports `caption-collision` when
they disagree. Scene pixels changed, so the compiler version is 11.

## M10 decisions

### D98. Three.js 0.170 is bundled, rendered by Chrome's software GL, with generated environments

`scene3d` is one layer: Three.js is bundled into one browser file by `packages/scene3d` (MIT, pinned in LICENSES.md) and drawn by
Chrome's SwiftShader, so a CPU only laptop renders it. Reflection maps are generated in code (five
environments), never loaded from files, so nothing is fetched and nothing needs a licence. Everything is a
pure function of the clock and a seed. `pnpm check:determinism-3d` renders 30 frames in two processes and
compares every hash. Quality levels (`low`, `medium`, `high`) trade pixels, shadows and the reflection map for
time. The camera takes its own ease names (`smooth`, `in`, `out`, `inout`), not the layer easings.

### D99. Finishing effects are master only, except the letterbox bars

Bloom, flare, gate weave and the pack's grade stay in the FFmpeg finishing pass. The letterbox (a ratio such
as 2.39 inside any aspect) is drawn in every render, because the layout has to stay inside its window and the
draft must show the same framing. `grain-over-limit` is an error: a pack says how much grain it can take.

### D100. A character is nested SVG groups on a forward kinematic skeleton

Six original characters, 26 poses, 8 gestures, 8 expressions, walk and seeded blinks. Poses are data; a test
measures limb lengths in every pose so no pose can break a joint. Packs restyle the same art with their palette
and stroke. Characters face the camera: there is no side view, and walks are a front facing shuffle.

### D101. Lip sync is read from the phonemes the voice step already has

`voice.words.json` v2 keeps every phoneme with its line. Visemes lead the sound by about 0.06 s, hold at least
two frames, and are quantised to frames. `markers.speech` carries them per speaker, so two characters in one film
each follow their own voice. The planned mouth is tested against the phoneme times (mean error under one
frame); nobody listened to it.

### D102. Comedy timing is data and the voice step applies it

A genre playbook can carry a `timing` block. For comedy: 0.5 s of silence before a line marked `punchline`, a
hold of 0.6 to 1 s after it, a sting on it (a named hit `punchline-<id>`). The agent marks the line; it never
adds the pause by hand. `critique` checks the result (`punchline-no-beat`, `punchline-no-hold`,
`punchline-no-sting`). Trailers carry `silenceBeforeHit` and `slam-no-silence` measures the mix before each hit.

### D103. A pen is one schedule that the ink and the hand both read

The `pen` entrance computes stroke times at a steady speed from the geometry the browser reports; the `hand`
layer follows the same schedule, so the marker is always where the ink is, with a seeded wobble. Text is
written line by line with a clip, shapes stroke by stroke with a dash offset.

### D104. The genre sets the shortest scene, and 3D or a character counts as motion

A comedy beat of silence is half a second by design, so `scene-too-short` takes the shortest beat of the
film's genre when it is under 1.2 s. `no-hook` counts a 3D scene as moving from frame 0 (it is redrawn from
the clock) and a character on screen as the hook. Slow pushes on trailer cards and the stinger are one
camera move that eases out, not a constant speed crawl on the text, which the shimmer rule flags in a draft.

### D105. Render workers are chosen from cores and memory

The engine default was one capture worker. `recommendWorkers` picks `min(cores - 1, memory / 1.5 GB, 6)`. On 4 cores
a 30 second draft went from 67 s to 31 s. `--workers` still sets it.

### D106. Motion blur is optional per render, and its cost is documented, not hidden

`render --no-blur` skips the sub-frame captures. A master with blur takes 509 s against a 300 s target because about
half the captured sub-frames are discarded; fixing that needs non-uniform capture times and was not built.
See PERFORMANCE.md.

### D107. Paths in video.json and the clip cache are always POSIX

Windows gave backslash paths and `/D:/` URL paths. `toPosix` and `fileURLToPath` are the only way to turn a path or
URL into the text we store. `.cmd` and `.bat` files are spawned through a shell on Windows only.

### D108. Installers write documented locations and say so

`install-skill` copies the skill to each agent's documented skill folder and adds a marker delimited pointer block to
AGENTS.md or GEMINI.md. It is idempotent. The locations were not verified on live installs of every agent.

### D109. `styles add` accepts only permissive licenses

A pack from a git URL or folder must carry MIT, Apache 2.0, BSD, ISC, OFL or CC0 text, and it must pass
`styles validate`. Anything else is refused with the reason.

### D110. The baseline can take new briefs without moving old ones

`node evals/run.mjs --accept-new` records only briefs missing from the baseline. `--accept` still refuses a regression.

### D111. Vertical content stays in rows 1 to 7, and caption plates hug the text

In 9:16 the caption band starts at row 8. Templates that use the social frame must keep content above it, or
`check` reports `caption-collision`. A caption plate covers only the last two rows of the caption block. Compiler 14.

### D112. A real agent run judges a project with `check` and the files on disk

`marketingagent lint` reads HTML compositions, not projects. The agent run harness passes a prompt when a project
exists, `check` has no errors and a render exists, and an edit when a version was recorded (or, for a request the
film already satisfies, when none was).

### D113. A long film says more; it never repeats itself (R1)

The 60 second vertical short in the eval showed the same three point cards about fifteen times. Three causes, each
fixed where it lives: `planGenre` sized beats by seconds only, every beat (the hook and the call to action too)
was multiplied by length, and the eval's stand-in agent cycled its copy. Playbook beats now take `maxScenes` (1 for
a beat that says one thing), `planGenre` takes the real item count per beat (`genres plan --items`) and gives the
time a capped beat cannot hold to the beats that can, and a film whose content runs out is shorter, with a note. The
stand-in agent rotates through every template a beat allows and has more campaign copy for the long briefs, as a real
agent would write. `critique` reports `repeated-copy` (a line in two scenes warns, three errors; small print and a
first and last scene bookend are allowed).

### D114. Three pack techniques, set per pack in `motion.json` (R1)

Lead and follow (a second hero waits `follow` seconds; it is the one rule that moves authored starts, and a scene can
turn it off), the emphasis beat (accent words swell to `accentBeat` after their line lands) and text protection (a
glow in whichever of ink and ground contrasts with the text, at `protection` strength). They live in the pack because
they are part of a feel: swiss and terminal have no emphasis beat, only the packs with busy grounds protect text.
They are checked by `focal-conflict`, `accent-overload` and `text-over-media`. Compiler 15.

### D115. Builds pace themselves to their scene (R1)

A template that builds in steps (diagram, icon grid) spreads the steps over the first 65 percent of the scene when the
scene's length is known (`TemplateScene.seconds`), never slower than 2.4 s a step. A 12 second mechanism scene used to
finish building at 3 s and hold still for 8.

### D116. A list fits its box (R1)

A list taller than its box shrinks every item by one factor, down to 70 percent, before it reports an overflow, the
way a title with `fit` does. The recap in 1:1 overflowed by 40 px in the paper pack.

### D117. Two rubric anchors and the machine table tightened (R1)

Message and CTA at 10 now requires that no line is shown twice (a bookend excepted), and at 4 names the padded film.
Hierarchy at 10 now requires that the accent marks one to three words. Both became rules (`repeated-copy`,
`accent-overload`), so the anchor and the machine agree. Why: the five weakest films all lost most of their Message
score to padding and noise that a person spots in one look, and the bar did not name it.

### D118. A capped beat may stretch only so far, unless it is a hold (R1)

`planGenre` stretches a capped beat's scenes to at most the genre's dead air allowance plus 4.5 s. A beat marked
`hold: true` in its playbook (a logo sting, the trailer's title and cold open) may run to its full length, because the
stillness is the point. Why: stretching every capped scene to its maximum made films that sat still, and the dead air
rule rightly refused them. A scene that is long gets help from its template, not from a longer stand-in: feature
callouts, big numbers, code diffs, hero titles and punched words give the subject a small beat every 2.4 s
(`holdBeats`), so a long scene keeps unfolding without going busy.

### D119. Text in a pack color stays readable (R1)

Accent, second accent and muted text mix toward the pack ink, in 5 percent steps, until they reach 6.2 to 1 (4.6 to 1
for accented words inside a line) against the pack's ground and lifted ground. A color that already passes is left
alone, so packs with strong accents keep their look; a soft gradient pack no longer prints a 2.9 to 1 eyebrow.
Compiler 18.

### D120. Text that cannot be read does not ship, and 3D is not media (R1)

The text engine shrinks a line, down to 80 percent, to remove an orphan (a last line of one short word). The 9:16 floor
fades before the platform UI. A 3D world is the setting for type, so `text-over-media` ignores it. The contact sheet's
transition overlay carries its own time window, so a one frame slice no longer leaks its tween into later segments.

### D121. A design pass on the two weakest packs (R1)

Paper cutout and Y2K chrome scored lowest on the style review. Paper cutout: the hill layers sat at full strength under
the lower third, so they are lighter and lower contrast; the eyebrow label moved from a tiny script face to the pack's
text face; small print is darker. Y2K chrome: the sheen is calmer behind text and the label colors pass contrast.
The sheets before and after are in `docs/r1/`. The change lives in the packs' tokens and motion files, never in a film.

### D122. Every film snaps its cuts to the beat in the eval (R1)

The eval's stand-in agent now runs `snap` for every genre, not only the ones that cut on the beat. A genre that does
not cut on the beat is still better with its cuts on the music's grid, and the critique measures it. Why: the planner
changes made scenes longer, which moved cuts off the grid in genres that never snapped, and the cut-on-beat metric
regressed for no reason a viewer would accept.

### D123. Three more pack techniques: breath, tidy exits, eased camera (R2)

Set per pack in `motion.json` under `craft`. Breath: a scene whose every element has landed and that would otherwise hold
perfectly still swells its lead text to `breath` (1.02 to 1.04) every two seconds. It is marked as ambient, so it clears
`frozen-frame` but does not count as something new for `dead-air`: a long scene with nothing to say is still reported.
Tidy exits: an exit never starts before its entrance has finished (it moves the exit later when there is room, and the
`animation-overlap` error stays for the case where there is none). Eased camera: an authored camera move that is fast and
at constant speed is eased in and out. Packs that carry their own camera drift (cinematic dark, flat explainer and others)
do not breathe. Compiler 21.

### D124. A short outro adapts; a sting says less (R2)

`logo-outro` now reads its scene's length: a short outro shortens its exit, brings the URL in sooner and lets it stay to
the end, so nothing is still arriving when the logo leaves (the old outro ran its URL entrance past the end of a 0.9 s
scene). The logo sting plays its sound effects at `normal` density, because a three second film cannot carry `rich`.
The playbook's exit beat is 1.8 to 2.6 s. Explainer examples (charts) are capped at three scenes of 6 to 9 seconds, which is
what reading ten chart words needs. The chart's source line uses the pack ink, because the muted color failed on the
chart panel (3.6 to 1).

### D125. The platform zone rule ignores faint ground texture (R2)

`unsafe-zone` counted a dotted ground (neo brutalist) as detail under the apps' own interface, so every vertical short in
that pack failed it. The edge test now needs a strong edge (0.5 of the luma range, was 0.25). Text and shapes are far above
that; a ground pattern at half strength is below it. The museum film for the rule still fails.

### D126. Tighter bar: exits and camera moves (R2)

The quality bar now says an exit never overlaps its own entrance and a wide camera move is never constant speed. Both are
already enforced (`animation-overlap` is an error, `linear-easing` a warning), and the compiler now repairs them for packs
that set `craft.tidyExits` and `craft.easeCamera`, so a film that follows the bar no longer pays for it in lint warnings.

### D127. Retro synthwave: a calmer sweep, a floor on every card (R2)

The `light-sweep` transition lifted the outgoing scene to 140 percent brightness, which blew a headline out to white. It
peaks at 120 percent now (compiler 23). A solid accent ground in a pack whose pattern is `horizon` also draws the floor, so
hook and loop cards keep the pack's identity instead of reading as flat hot pink. Neo brutalist: `beat-card` content sits
lower and centered in the frame (rows 2 to 7), because vertical cards used only the top third.

### D128. Speech recognition for recordings: Whisper on onnxruntime, times from the aligner

Editing a user's recording needs a transcript. Whisper base.en (MIT) runs as two ONNX files on the onnxruntime already
pinned for the voice, so there is no new dependency. `faster-whisper` brings PyAV wheels that bundle GPL FFmpeg parts,
and `sherpa-onnx` wheels link espeak-ng, so only the model files are taken from the sherpa-onnx release, pinned by
SHA-256. Word times come from the PocketSphinx aligner used for our own voice lines: no timestamp decoding to
implement, and one way of timing words in the project.

### D129. Captions on footage are outlines we draw ourselves

`cut` draws captions and name plates as filled shapes from the pack's own font outlines (fontkit), rasterizes them to
transparent PNGs (`packages/project/src/raster.ts`) and lays them on with FFmpeg's `overlay` filter. The first version
used libass, which Homebrew's FFmpeg and some other builds do not include, so captions failed on a default Mac. Now any
FFmpeg works, the type is the pack's on every machine and the same input gives the same pixels. Only frames that differ
are painted; the rest are hard links to them.

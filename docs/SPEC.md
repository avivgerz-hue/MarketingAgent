# MarketingAgent product spec

Status legend used throughout: **built** (works today and is tested), **partial** (some of it
works), **planned** (designed here, not built). `skills/marketingagent/SKILL.md` must always agree
with this legend.

## 1. Vision

MarketingAgent is an open-source Agent Skill. A user tells their coding agent "make me a launch
video for my app" and gets back a finished animated video that a viewer cannot tell apart from a
skilled freelance motion designer's work for that kind of brief. Everything runs on the user's own
machine, for free, with no accounts, API keys or network calls at render time.

It is a skill and a toolbox, not a hosted service. The skill teaches the agent a production
workflow. The toolbox is a set of non-interactive CLI commands the agent calls. Quality comes from
encoded taste: style tokens, genre templates, and lint rules that fail bad output, so quality does
not depend on the agent remembering good advice.

**Animated and designed video only.** Never live-action, never photoreal footage, never
generative video models.

### Who it is for

- Founders, indie developers and marketers who need a launch or demo video and have no motion
  designer.
- Teachers and creators who need explainers and shorts.
- Anyone with a coding agent who wants a video without learning After Effects.

## 2. Principles

1. Free forever and local (see AGENTS.md rule 1). This constrains every design choice below.
2. Deterministic. A video is data plus a seed. Same inputs, same frames and audio.
3. Agent-agnostic. A CLI with JSON output, plus skill files in plain Markdown.
4. Works on a weak laptop. CPU-only path is complete. GPUs make it faster or nicer.
5. Taste is code. Tokens, templates, lint rules.
6. Edits never restart. A video is a document that changes by small, versioned edits.
7. Look at the work. The agent must view frames before it says something is done.

## 3. Genres

A genre playbook defines structure, pacing, typical length, scene types, copy conventions and
what a good one looks like. The first eight are in milestone M5, the rest in M8.

| Genre | Typical length | Shape |
| --- | --- | --- |
| Product launch and marketing | 30 to 90 s | Hook, problem, product reveal, 3 features, proof, call to action |
| App and software demo | 30 to 120 s | Task framing, annotated UI walk through, result |
| Flat explainer | 60 to 180 s | Question, simple vector scenes, narration led, recap |
| Whiteboard explainer | 60 to 180 s | Hand-drawn strokes drawn on in sync with narration |
| Kinetic typography | 15 to 60 s | Words as the visual, timed to a voice or music beat |
| Vertical short (TikTok, Reels, Shorts) | 15 to 60 s | 9:16, hook in 1 s, big captions, fast cuts |
| Animated data and chart story | 30 to 90 s | One insight per scene, charts that build up |
| Cinematic trailer and title sequence | 30 to 90 s | Slow reveals, depth, sound design led |
| Comedic and character-based short | 30 to 90 s | Simple rigged or sprite characters, timing led jokes |
| Code walkthrough | 60 to 300 s | Syntax highlighted code, focus moves, diff animation |
| Logo intro and outro | 3 to 8 s | One signature motion, sonic hit |
| Invitation and greeting video | 10 to 45 s | Warm style, names, date and place as variables |

## 4. The workflow the skill runs

The agent follows these ten steps. Each step names the command that supports it and its status.

1. **Intake** (at most 3 questions). Goal and audience, platform, tone. Skipped when the prompt
   already answers them. *Built (M8): `intake` keeps the questions the brief does not answer, each
   with a default, and prints the one line for a "just make it" request.*
2. **Brief.** The agent writes `brief.md`: goal, audience, platform and aspect ratios, length,
   tone, key message, call to action, constraints. *Planned: `marketingagent brief` validates it.*
3. **Style previews.** The same hero frame rendered in 3 to 4 style packs as a contact sheet. The
   user picks or mixes. *Planned (M4). `marketingagent snapshot` and `frames` already produce
   contact sheets.*
4. **Script to a word budget.** About 2.3 spoken words per second, so `seconds x 2.3` words. The
   script is split into beats, one idea each. *Planned (M3).*
5. **Audio first.** Voice is generated first and its word timestamps become the timing grid.
   Music tempo is chosen so cuts land on beats. *Planned (M3).*
6. **Storyboard.** One keyframe per scene, reviewed visually before building. *Built (M8): `concepts`
   writes three directions, `storyboard` draws 6 to 9 captioned keyframes of each in its own pack.*
7. **Build** `video.json` and HTML compositions from genre templates plus style tokens.
   *Partial: `video.json`, the compiler and seven components exist (M2). Genre templates are M5.*
8. **Draft render, check, critique.** `render --draft`, `check`, `sheet`, then the agent looks at
   the sheet, fixes, and renders again, up to 3 passes. *Works. `critique` (M6) writes the pictures and the rubric.*
9. **Master.** Full render, audio mix, captions, every aspect ratio (16:9, 9:16, 1:1, GIF).
   *Partial: `render --master --aspect all` and `export` (mp4, webm, gif, png, poster) work.
   Captions and the audio mix are M3.*
10. **Deliver** with 3 suggested follow-ups ("make it punchier", "try the retro style", "cut a
    15 second version"). *Skill text only.*

## 5. Architecture

```
 user prompt
     |
     v
 coding agent  <----- reads ----- skills/marketingagent/SKILL.md + references/
     |
     | calls (non-interactive, --json)
     v
 marketingagent CLI  (packages/cli)
     |
     +-- lint ------> packages/lint      (parse5, acorn, postcss; rules)
     +-- build -----> packages/scenes    (templates + style tokens -> HTML project)
     |                    uses packages/motion (browser runtime MA.Timeline)
     +-- audio -----> audio/ (Python)    (voice, music, sfx, mix)         [planned]
     +-- render ----> packages/engine    (RenderEngine interface)
                          |
                          +-- HyperFrames adapter (default)
                          |       Chrome seeks each frame, FFmpeg encodes
                          +-- Playwright + FFmpeg seek and capture renderer (fallback, not built)
```

### Packages

- **engine**: the `RenderEngine` interface (`probe`, `lint`, `snapshot`, `render`), the
  HyperFrames adapter, `probeMedia`, `extractFrames`, `contactSheet`, `frameStats`,
  `videoFrameDigest`, browser discovery and `runDoctor`. The adapter runs the pinned HyperFrames
  CLI as a subprocess with telemetry, update checks and cloud features switched off.
- **motion**: pure, seekable motion primitives (section 12 of this file lists the API shape).
  Compiled twice: as a Node module for tests and tooling, and as one browser file that every
  project carries in `assets/ma-motion.js`.
- **scenes**: functions that take validated parameters and return a project: a map of file path
  to content. Projects are written to a work folder, linted, snapshotted and rendered.
- **lint**: the rule engine. Rules are small pure functions over a parsed project.
- **cli**: argument parsing, JSON envelopes, exit codes.

### Rendering a film (built)

`video.json` is compiled per aspect and mode into one composition per scene. The film is cut into
segments (each scene's body, and each transition where two scenes overlap), each keyed by a hash
of everything that affects it. Cached clips are reused, the rest are stitched into one project and
rendered in one engine call, and the clips are joined and encoded once. See DECISIONS D19 to D28.

### Render engine seam

Callers use only `RenderEngine`. HyperFrames is chosen because it is Apache 2.0, renders HTML in
real Chrome (so CSS, SVG, canvas, WebGL, Three.js, Lottie and web fonts all work), seeks frames
deterministically, and mixes audio. If it ever stops meeting our needs, a Playwright plus FFmpeg
engine can implement the same interface: open the page, call `timeline.seek(t)` for each frame,
screenshot, pipe to FFmpeg. The composition contract (`window.__timelines`, `data-*` attributes)
would stay the same.

### Hardware tiers

| Tier | Machine | Behavior |
| --- | --- | --- |
| CPU only (baseline) | 2 cores, 4 GB, no GPU | Full pipeline. Procedural music and SFX, Kokoro voice on CPU, draft previews at 1280x720, 1 worker. Slower, complete. |
| Better CPU | 4 or more cores | `doctor` recommends worker count. Parallel frame capture. |
| GPU | Any CUDA or Metal capable card | Optional: Chatterbox voice, ACE-Step music, GPU encode. Never required. |

## 6. `video.json` (built in M2, genre templates in M5)

A video is one JSON document plus style tokens. It is the source of truth for edits.

```jsonc
{
  "schema": 1,
  "id": "acme-launch",
  "seed": 1337,                       // every random choice derives from this
  "genre": "product-launch",
  "style": { "pack": "editorial-warm", "overrides": { "accent": "#ff5a2c" } },
  "canvas": { "fps": 30, "ratios": ["16:9", "9:16", "1:1"] },
  "audio": {
    "voice": { "engine": "kokoro", "voice": "af_heart", "speed": 1.0 },
    "music": { "engine": "procedural", "mood": "uplift", "bpm": 112 },
    "targets": { "lufs": -14, "truePeakDb": -1 }
  },
  "scenes": [
    {
      "id": "hook",
      "template": "kinetic-headline",
      "beat": { "words": "Stop losing leads", "start": 0.0, "end": 2.4 },
      "params": { "headline": "Stop losing leads.", "emphasis": ["losing"] },
      "motion": { "energy": 0.7 }      // maps to durations, eases, stagger
    }
  ],
  "captions": { "style": "word-highlight", "position": "lower-third" }
}
```

Rules for the schema:

- Every scene's timing is derived from the audio timing grid (word timestamps) when audio
  exists, otherwise from beat durations. Edits to copy re-derive timing.
- Scene `params` are validated against the template's JSON schema. Unknown keys are an error.
- Motion intent is expressed as a few named parameters (`energy`, `bounce`, `tempo`) that
  templates map to concrete durations and eases. This is what makes "punchier" a one line edit.
- The file contains no absolute paths and no timestamps of when it was made.

## 7. Style packs (built in M4)

A style pack is a folder `styles/<id>/` of four JSON files, a color table and a study:

| File | Holds |
| --- | --- |
| `tokens.json` | Palette by role (ground, groundLift, surface, line, ink, muted, accent, accent2), three font slots (display, text, accent) with weights and variable axes, the six type roles, optical tracking and hanging punctuation, a type scale per aspect, grid margin and gutter per aspect, shape (radius, stroke, depth), the ground pattern, texture, and the finishing values with the grade recipe |
| `motion.json` | Durations, easing set, stagger, overshoot, an entrance and an exit for every role and component, the transitions the pack allows (first is its default) and their length, camera push, drift and parallax, hold times, shutter angle |
| `audio.json` | Voice and pace, music mood, tempo and energy, sound effect density and set |
| `caption.json` | Style, position, font slot, size, case, colors, plate |
| `grade.cube` | The pack's own 3D color lookup table, generated from its recipe by `styles luts` |
| `README.md` | The design study and the decisions (checked by `styles validate`) |

`styles validate` loads the files, checks the schema, that fonts and axes exist, WCAG contrast
(ink 7:1, muted 4.5:1, accents 3:1, captions 4.5:1 and 3:1 on their plate), the type scale order
and a 28 px floor, that every preset and transition named exists, and that the study and the
grade are there. Twelve packs ship: Swiss Minimal, Editorial Serif, Neo-Brutalist, Soft Gradient
SaaS, Cinematic Dark, Retro Synthwave, Y2K Chrome, Paper Cutout, Whiteboard Sketch, Flat
Explainer, Terminal / Code and Playful Cartoon. `style.mix` takes parts of the look from other
packs; `style.overrides` changes single tokens; `brand` writes overrides from a logo. `preview`
renders the same brief in several packs as one labeled sheet. The master finishing pass (motion
blur by sub-frames, depth of field, grade, grain, lens and light) reads each pack's values.
`styles/reference/video.json` is the film every pack is judged on; `docs/STYLE_REVIEW.md`
records the scores.

## 8. Genre playbooks and templates (built in M5; code walkthroughs included, repo to video in M8)

A genre is data plus teaching. `genres/<id>/playbook.json` (schema in `schemas/genre-playbook.schema.json`)
holds the beats with their templates and lengths, pacing, shot types, hook patterns and the hook
window, voiceover and music defaults, recommended styles, required assets, the script formula,
the common mistakes and a checklist. `genres list|show|plan|validate` read them; `validate`
cross checks every template, style pack and transition they name. The prose that teaches an agent
how a professional approaches the genre is `skills/marketingagent/references/genres/<id>.md`.

The eight genres: `product-launch`, `app-demo`, `explainer`, `kinetic-type`, `vertical-short`,
`data-story`, `logo-sting`, `code-walkthrough`. Genre and style stay separate axes: a playbook
never names a color or a font.

A scene template (`packages/scenes/src/templates`) is a pure function from validated params to
layers, expanded before timing. There are 36, listed by `templates list`:

- **Marketing:** hero-title, problem-statement, product-reveal, feature-callout (split, reverse,
  stacked), benefit-list, stat-proof, comparison, logo-wall, cta-end-card
- **App demo:** app-shot (a real screenshot on a device with cursor, zooms and rings, built from the
  output of `capture`)
- **Explainer:** concept-card, icon-grid, diagram (flow, cycle, timeline, stack; steps arrive on
  cues), metaphor, recap
- **Kinetic type:** kinetic-stack, scale-punch, word-swap, split-screen, along-path, statement-reveal
- **Vertical:** hook-card, beat-card, loop-card, follow-card, plus the film wide progress bar and
  the platform safe zones (`data/safe-zones.json`, `check --platform`, `safezones`)
- **Data:** chart (bar, hbar, line, area, donut, race, map; CSV or JSON), big-number, insight-callout
- **Logo:** logo-reveal (stroke, assemble, mask, glitch, turn, particles; lands on a downbeat),
  logo-outro
- **Code:** code-block (typed, with line focus), code-diff, terminal-run, file-tree, code-compare,
  math-formula

Components behind them: `device`, `chart`, `code`, `math`, `diagram`, `logo` (see `references/components.md`).
Not built: Three.js scenes (the logo turn is CSS 3D), video clips in devices (use screenshot
sequences), characters, Lottie, repo to video.

## 9. Audio pipeline (built in M3)

All local, Python 3.12 via uv, optional at install (a silent video is still a complete video).
The Node CLI writes a JSON request, calls `python -m marketingagent_audio <command> --json`, and
reads one JSON answer. The settings live in `video.json` (`audio.voice`, `audio.music`,
`audio.sfx`, `audio.master`, `captions`). Details for agents: `skills/marketingagent/references/audio.md`.

1. **Voice** (`voice`): Kokoro-82M on CPU through ONNX Runtime; Chatterbox optional on a GPU. A
   voice catalog, a pronunciation lexicon, per line synthesis with a content addressed cache,
   speed and pause control. Word timestamps come from Kokoro's own per phoneme durations, which
   are exact for the audio; providers without timing are force aligned with PocketSphinx.
   Nothing is transcribed: the script is the ground truth.
2. **Timing grid**: word timestamps become `markers.words`, anchors for animations. Pauses between
   lines are set by `pauseAfter`.
3. **Music** (`music`, `snap`): a procedural composer on CC0 sampled instruments and our own
   synthesizers, in 8 moods, shaped by an energy curve, with tempo nudged so whole bars equal the
   film length, a final bar that resolves, and a beat grid (beats, bars, downbeats, sections, hits).
   ACE-Step 1.5 on a GPU is an optional provider that generates candidates and keeps the one that
   best follows the energy curve. `snap` moves cuts onto the nearest beat within a tolerance.
   Beat detection works for music the user supplies.
4. **SFX** (`sfx`): a synthesizer of 15 sounds, seeded, placed from the film's own animation events
   under a density cap, quieter under the voice.
5. **Mix** (`mix`): one FFmpeg filter graph. Speech chain on the voice, music ducked by a sidechain,
   an effects bus, a limiter, two pass loudness normalization verified by measurement. Targets:
   -14 LUFS and -1 dBTP for social. The report is measured on the finished file. A sync check
   re-aligns the known script on the final mix.
6. **Captions** (`captions`): from the script and word timestamps, per aspect, with line length,
   phrase breaking, minimum duration and reading speed rules. SRT, VTT and word timed JSON; the
   JSON is burned in by the renderer as an overlay with a spoken word highlight.

Model licenses are verified and recorded in LICENSES.md before a model is added.

## 10. Linter checks

The linter is how taste and determinism become enforceable. Every finding has a rule id, a
severity, a file and line, and a concrete fix. Findings can be silenced on a line with a
`ma-lint-allow <rule-id>` comment, which makes exceptions visible in review.

**Built (M1)**

| Rule | Severity | Checks |
| --- | --- | --- |
| `no-wall-clock` | error | `Date.now()`, `new Date()` with no args, `performance.now()` |
| `no-unseeded-random` | error | `Math.random()`, `crypto.getRandomValues`, `crypto.randomUUID` |
| `no-timers` | error | `setTimeout`, `setInterval`, `requestAnimationFrame`, `requestIdleCallback` |
| `no-network` | error | remote `src`/`href`, CDN scripts, remote `url()` and `@import`, `fetch`, `XMLHttpRequest`, `WebSocket` |
| `no-banned-libraries` | error | GSAP, Remotion |
| `no-css-transitions` | error | any CSS `transition` |
| `no-css-animations` | warning | CSS `animation` and `@keyframes` use |
| `no-linear-easing` | error | `ease: "linear"` and CSS `linear` timing functions |
| `max-three-typefaces` | error | more than three font families in a project |
| `no-emoji-design` | warning | emoji in visible text |
| `script-syntax`, `css-syntax` | error | code that cannot be parsed, so cannot be checked |

The engine's own linter (HyperFrames) also runs as part of `marketingagent lint` and `render`.

**Built (M6): `marketingagent critique`**

`critique` reads the film three ways and writes `critique/` (see `skills/marketingagent/references/critique.md`
for every rule and its fix):

- **The plans** (`motion.json`, computed by running the real runtime on stand in elements, no render):
  simultaneous starts, linear easing, dead air, too busy, missing exits, overlapping tweens (also
  moved into `check`), direction inconsistency, focal conflict, off beat cuts, energy curve mismatch.
  Structure: wall of text, short scenes, missing call to action, no hook, fonts, colors, orphan
  words, transition speeds, caption collisions.
- **The pixels** (a draft or animatic render and lossless stills): black, frozen and flickering
  frames, real contrast of text against the pixels around its letters, clipped text, platform safe
  zones, banding, subpixel shimmer, logos too small.
- **The sound** (the final mix): loudness, true peak, clipping, silent gaps, voice over music,
  caption drift.

It also draws the images an agent looks at (contact sheet, onion skin strips, motion graphs,
attention maps, a whole film timeline, the audio) and writes a rubric of ten dimensions to score.
`pnpm eval` scores 40 briefs (the MA Score, 0 to 100, objective only) against a baseline that only
moves up; `evals/bad/` holds 30 deliberately broken films that must be rejected; `evals/hashes.json`
holds perceptual hashes of the example films.

Still planned: audible review (a model cannot hear), type size minimums by ratio and grid alignment
across scenes as rules, a color script across a film.

## 11. Edit model (planned, M7)

A user message like "punchier", "slower", "more playful", "switch to retro", "change the headline
in scene 2" is mapped by the agent, using `references/edits.md`, to a patch on `video.json` or
its style overrides, never to regenerating from scratch.

- `marketingagent edit <project> --patch patch.json` applies a JSON patch, validates, bumps a
  version, and records it in `versions/` with the parent version and a one line description.
- Only scenes whose resolved parameters changed are re-rendered. Each scene render is cached by
  a content hash of its HTML, assets, seed and engine version. Audio is re-mixed only if audio
  inputs changed.
- Every edit is a version. `marketingagent versions` lists them, `marketingagent restore <v>` goes
  back. The agent can always say what changed.
- Vocabulary maps (examples): "punchier" raises `motion.energy`, shortens entrances, tightens
  stagger, raises music tempo one step. "Slower" does the inverse and extends holds. "More
  playful" raises spring bounce, switches transition set. "Switch to retro" swaps the style pack
  and re-renders all scenes.

## 12. Motion runtime (built)

`MA.Timeline` is the object every composition registers. All values are computed from absolute
time on every seek, with no memory of earlier frames.

```js
const tl = new MA.Timeline({ duration: 5 });
tl.fromTo("#headline", { opacity: 0, y: 24 }, { opacity: 1, y: 0 },
          { at: 0.4, duration: 0.8, ease: "out" });        // absolute seconds
tl.fromTo(chars, { yPercent: 115 }, { yPercent: 0 },
          { at: 0.2, duration: 0.9, ease: "out", stagger: 0.04 });
tl.set("#cta", { opacity: 1 }, 3);
window.__timelines["main-title"] = tl;                      // literal, for the linter
```

- Properties: any CSS property (numbers get `px` unless unitless), the transform shorthands
  `x y xPercent yPercent rotate skewX skewY scale scaleX scaleY` composed into one `transform`,
  and plain object properties for canvas and 3D. Strings blend when their numbers line up
  (`blur(8px)` to `blur(0px)`), colors blend in OKLab.
- Eases: `standard`, `out`, `outSoft`, `outExpo`, `outQuart`, `outCubic`, `in`, `inExpo`, `inOut`,
  `inOutQuart`, `backOut`, `spring`, `springSoft`, `springBouncy`, plus `drift` (constant speed,
  for continuous mechanical motion only). There is deliberately no `linear`.
- Two tweens may not overlap on the same property of the same element. This is an error, not a
  silent override.
- `MA.createRandom(seed)`, `MA.splitText(el, { mode, mask })`, `MA.spring(bounce)`,
  `MA.cubicBezier(...)`.
- Planned adapters: D3 (data), Three.js (3D), Rough.js (hand-drawn), Shiki and KaTeX (code and
  math), lottie-web (Lottie import), Lucide and Phosphor icons, Anime.js v4 and WAAPI for
  existing code. All driven from the same `seek(t)`.

## 13. Cross-agent install (partial)

The product is the repository. To install the skill, an agent or a person copies or links
`skills/marketingagent/` into the agent's skills folder, and the repo's CLI is on PATH or called
by absolute path.

| Agent | How it finds the skill |
| --- | --- |
| Claude Code | `skills/marketingagent/` copied to `~/.claude/skills/marketingagent` (or the project `.claude/skills`). `SKILL.md` has the standard frontmatter. |
| Codex, Cursor, Gemini CLI, others | They read `AGENTS.md`. The skill folder is plain Markdown, so the user points the agent at `skills/marketingagent/SKILL.md`. |

Planned (M9): `marketingagent install-skill --agent claude|codex|cursor|gemini|all`, which copies
or links the skill into the right place for each, non-interactively, and a one line installer
(`npx`-free: clone, `pnpm install`, `pnpm build`, `marketingagent doctor`).

The skill never assumes a vendor feature. It only asks the agent to run shell commands, read and
write files, and look at images.

## 14. Repo-to-video (planned, M8)

Point the agent at a repository (local path or already cloned, never fetched at render time) and
get a launch or code walkthrough video of it.

1. `marketingagent repo-scan <path> --json` reads the README, package manifest, license, language
   statistics, top level layout, recent commit subjects and release notes, and writes
   `facts.json` (name, one line pitch, features, install command, notable files, a few real code
   snippets chosen by size and centrality). All local, read-only.
2. The skill turns facts into a brief and script. Claims must be traceable to `facts.json`.
3. Code walkthrough scenes use real snippets, highlighted with Shiki, with focus moves and diff
   animation. Terminal scenes replay the real install command. UI screenshots are only used if the
   repo already contains them.
4. The same render, lint and critique loop as every other genre.

## 15. Testing and evals

- Unit tests for every pure module, end to end tests that really render, and a determinism test
  that renders twice and compares decoded frames.
- `evals/` (built in M6) holds 40 briefs with expected properties (length, aspect, genre, must have
  elements), the MA Score computed from objective metrics, a committed baseline and a ratchet, the
  bad film museum, and perceptual hashes of the examples. Evals run the real pipeline.
- Every session ships a real video (Definition of Done), which doubles as a regression artifact.

## 16. Out of scope

Live-action or photoreal footage, generative video models, hosted rendering, accounts, paid
APIs, telemetry of any kind, and any dependency that fails the license rule.

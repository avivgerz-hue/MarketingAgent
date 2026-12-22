# What works today

The full table. `SKILL.md` carries the short version; this page is the detail. Be honest with the
user about anything marked **not built**, and offer the closest thing that works.

| Capability | Status |
| --- | --- |
| Check the machine: `doctor`, `doctor --smoke-test` | works |
| Make a project: `init`; edit its `video.json` | works |
| Scenes of text, titles, lists, shapes, icons, images and backgrounds on a 12 by 12 grid | works |
| Named animation presets, eased and staggered; a 2D camera per scene | works |
| 21 transitions between scenes (push, wipe, cover, reveal, dissolve, match cut, mask wipe, zoom through, shape morph, whip pan, ink and paper reveals, light sweep, glitch, iris, split open, luma dissolve, blinds, flip, dip, flash) | works |
| 12 style packs (type, palette, motion, transitions, captions, sound) with a design study each; `styles list|show|validate|luts|reference` | works |
| Style previews: the same brief in several packs, or a mix of parts, as one labeled sheet: `preview` | works |
| Brand colors from a logo (SVG, PNG) or hex values, contrast re-checked: `brand` | works |
| Master finishing pass: motion blur, depth of field, color grade, grain, lens effects, parallax camera | works (`render --master`; `--no-finish` to skip) |
| 22 bundled fonts, variable font axes, type engine (optical tracking, balanced breaks, fill to box, hanging quotes), text on a path, new text presets | works |
| A labeled grid video of several films: `grid` | works |
| One `video.json` reflowing to 16:9, 9:16 and 1:1 | works |
| Check every aspect for text that does not fit, overlaps, and text too short to read: `check` | works |
| Draft (540p, 15 fps), master (1080p, 30 or 60 fps) and 4K renders; unchanged scenes reused from a cache | works |
| Look at the work: `sheet`, `still`, `frames` | works |
| Export mp4, webm, a size limited gif, a png frame and a poster | works |
| Timing from word, beat, bar and named markers | works: `voice` and `music` write the markers for you |
| A voice over from a script: 28 English local Kokoro voices, a pronunciation lexicon, exact word times: `voice` | works (needs `doctor --install-models` once) |
| Captions burned in (the spoken word lights up) plus SRT and VTT: `captions` | works |
| Music for the exact length of the film in 8 moods, shaped by an energy curve, with a beat grid: `music` | works on any CPU. The GPU model (ACE-Step) is written but **not tested on real hardware** |
| Cuts moved onto the beat: `snap` | works |
| Sound effects placed from the film's animations, under a density cap: `sfx` | works |
| Mix and master (-14 LUFS, -1 dBTP, music ducked under the voice) with a measured report and a sync check: `mix` | works |
| Picture and spectrogram of any audio, to review it without listening: `inspect` | works |
| Chatterbox voice (GPU), music supplied by the user (beats found), other languages | Chatterbox and your own track: written, lightly tested. Other languages: **not built** |
| Eleven genre playbooks (product launch, app demo, explainer, kinetic type, vertical short, data story, logo sting, code walkthrough, trailer, comedy, invitation): beats, pacing, hooks, voice, music, styles, mistakes: `genres list|show|plan|validate` | works |
| 53 scene templates that build a whole scene from a few parameters, laid out for every aspect: `templates list|show|example` | works |
| Devices drawn in code (laptop, phone, tablet, browser) with your screenshots, a gliding cursor, click ripples, zooms and highlight rings | works |
| Real app screenshots captured from a URL, a dev server or a static folder by a list of steps: `capture` | works (needs Chrome). Real footage: `clip` command and component play a video as frames (no sound, at most 600 frames), with idle trimming, auto zoom, an app window and a follow camera on 9:16. **Tested on draft and master renders; auto zoom tried on recordings of the sample app only** |
| Flow capture (goto, click, type, hover, scroll, wait, select, press) with element boxes, typing frames, full page scrolls, redaction and automatic blur of emails, phones and keys, in a fresh profile: `capture --flow` | works (needs Chrome). No login: it starts logged out |
| The `demo` scene: a cursor on curved paths with Fitts timing, click pulses, spring auto zoom, seeded typing, smooth scrolls, callouts, in a device frame; `demo plan`; sound spotted from the plan; demo lint | works |
| App demo from screenshots with hotspots: `screens`, the `screens-demo` scene | works. You write the hotspots by looking |
| A brand from a URL or folder (palette with fixed contrast, fonts mapped to bundled families, logo, tagline, tone) and a custom style pack: `brand --from` | works. A URL is fetched at authoring time, a folder needs no network |
| Logo reveals chosen from the file (draw on, assemble, morph, light sweep, mask), a 5 s sting with the sonic logo and a 2 s outro: `logo` | works for SVG. Bitmaps get mask and sweep only: **no tracing** (the tracers are GPL) |
| A launch film from a repository: README, manifest, license, changelog, history, pictures, code and terminal output into a 30 s film and a 15 s 9:16 short: `repo` | works as a first draft you must edit. No star counts or other numbers that need an API |
| A GitHub Actions release workflow and the Made with badge and end card: `init-action`, `badge` | works. The workflow's run time is documented in `references/real-material.md`; it was tested by running its steps in a scratch repository, not on GitHub |
| Charts from CSV or JSON: bar, horizontal bar, line, area, donut, bar race, world map; formatted numbers, highlights, callouts | works. Maps use country names |
| Code in Shiki highlighted editor and terminal windows with typing, line focus, diffs, a file tree, side by side compare; KaTeX math | works for 16 languages (`code-block`) |
| Diagrams (flow, cycle, timeline, stack, comparison) whose steps arrive on the narration | works |
| Logo reveals (stroke draw, shape assemble, mask, glitch, 3D turn, particle form) landing on a downbeat, with an outro | works. The 3D turn is a CSS 3D extrusion, **not Three.js** |
| Vertical shorts: hook, beat and loop cards inside the social safe zone, a film wide progress bar, `check --platform tiktok|reels|shorts` and `safezones overlay` | works. The platform areas are approximate (data/safe-zones.json) |
| See and measure a film: `critique` writes `critique/` with a contact sheet, onion skin motion strips, motion graphs, attention maps, a whole film timeline, the audio picture and `critique.json` | works |
| Motion lint from the animation plans without rendering: simultaneous starts, linear easing, dead air, too busy, missing exits, overlapping tweens, direction, focal conflict, off beat cuts, energy curve | works |
| Pixel lint on the rendered frames: black, frozen and flickering frames, real text contrast, clipped text, platform safe zones, banding, shimmer, small logos | works (shimmer needs a draft, not an animatic) |
| Structure lint: wall of text, short scenes, missing call to action, no hook, fonts, colors, orphans, transition speeds, caption collisions | works |
| A rubric of ten dimensions for your own vision pass, checked by `critique --verify` | works. You score it; the tool checks that you looked and cited frames |
| Evals (`pnpm eval`: 48 briefs, the MA Score, a baseline that only moves up) and a museum of 35 bad films | works (in the repository, for people changing the tool) |
| Edits as versions ("punchier", "switch to retro") | **not built** (M11). Edit `video.json` yourself |
| Lottie import | **not built** |
| Animation principles from a motion vector per pack (anticipation, spring settle, follow through, secondary motion, arcs, squash and stretch, drag, handheld) | works; see `references/animation.md` |
| A choreographer that orders, times and directs entrances and exits, with its reasons in `motion.json` | works for layers whose `in` has no `at` |
| Layer `key` and three object transitions: `magic-move`, `zoom-into`, `carry` | works |
| 44 kinetic typography animators (`animate`), `marketingagent animators list|show` | works |
| Shape morphing (`reshape`), liquid blobs, shape reveals, a true luma matte for `luma-dissolve` | works |
| Camera: multiplane parallax by `depth`, focus pull, whip pan blur, seeded handheld | works |
| Callouts, an illustration kit (96 objects, 12 poses, isometric blocks), marketing cards, shader backgrounds (CPU, three quality levels): `components`, `components --sheet --pack <id>` | works |
| Device toasts, scroll, modals, a desktop app window and a terminal window; stacked bars, a progress ring, chart readability checks; icon morph | works |
| Lottie import, Rough.js sketching (the Whiteboard pack uses our own seeded wobble) | **not built** |
| Transparent background video (alpha WebM or ProRes) and lower third overlays for an editor | **not built** (exports are mp4, webm, gif, png, poster, all on a background) |

| A goal with bets, post results and a weekly plan from them: `goal`, `goal week`, `research` | works. The ranking is arithmetic on the numbers you give it; it has not run on a real campaign, and nothing posts or collects numbers for you |
| Intake that asks at most three questions with defaults, and a "just make it" line: `intake` | works |
| Three creative directions for a brief, checked and picked into `video.json`: `concepts` | works. The tool gives structure and validation; **you write the words** (`references/director.md`) |
| A concept board of 6 to 9 captioned keyframes per concept, real scenes and pack: `storyboard` | works |
| Scene timing from the voice, in one command: `retime` | works |
| Community style packs: `styles add <git url or folder>` checks the license (MIT, Apache-2.0, BSD, ISC, CC0, OFL) and runs `styles validate` before copying the pack into the project | works |
| One line installers, `install-skill` for Claude Code, Codex, Cursor, Gemini CLI and OpenCode, `doctor --fix`, clip cache size limit (`cache`) | works (files written and tested; **not tested on a running copy of each agent**, and the Windows installer is **not tested on Windows**) |
| Plain request edits that change only what was asked, with a change guard on scene hashes, saved versions, `versions`, `diff`, `restore`: `edit` (`references/edits.md`) | works |
| Best of N for one scene (other templates for the same words, tones, layouts, exits), scored and drawn: `variants` | works |
| Copy craft: filler, passive voice, jargon, repeated words, line breaks, hook speed and length, call to action, word budget, one idea per scene: in `check` and `copy` | works |
| Pacing: measured energy (motion plus loudness) against the genre's target, flat and misplaced peak warnings: `check`, `critique` | works |
| Animatic: 480p, 12 fps, with beats, hit points and scene names burned in: `render --animatic` | works |
| Sound spotting from motion data (`sfx`, auto by default): velocity, size, distance and position choose the sound, the pack's material colors it, every peak lands on its picture | works |
| Music that follows the film: tempo for the cuts, build, drop on the reveal, breakdown under dense voice, sting on the logo, resolve on the last frame, stems | works |
| Speech aware ducking by stem role, voice room and finishing chain, emphasis markup, brand name fallback pronunciation | works |
| Sonic logo from the pack's material and the music's key, placed on a `logo` hit | works |
| Audio critique: masking, hit sync, effect density, music ending, loudness range | works (`critique`) |
| Twelve arrangement styles, one for every pack | works |
| GPU voice (Chatterbox) and music (ACE-Step) | written, **not run on real hardware** (no GPU in the build environment) |
| 3D scenes (Three.js 0.170, bundled): extruded text and logos, product shapes, lights, soft shadows, a generated reflection map, a mirror floor, dolly, orbit, crane, truck, pan, zoom and roll, seeded dust and handheld shake; three quality levels; same frames in two processes (`pnpm check:determinism-3d`) | works on the CPU (Chrome's software GL). Slow: see the timings below |
| Finishing effects in the master: bloom, anamorphic flare, chromatic aberration, light leaks, grain (capped per pack), gate weave, a letterbox of any ratio drawn inside any aspect, the pack's grade | works (`render --master`; `style.overrides.finish`). The letterbox bars are drawn in every render |
| Trailer genre: cold open, title sequence over 3D type or an image, slam cards, breath, 3D title reveal, stinger, credits crawl, credits data file | works. Cuts follow the music with `snap`; `slam-no-silence` checks the quiet before a hit |
| Six original characters (SVG parts on a skeleton, 26 poses, 8 gestures, walk, 8 expressions, seeded blinks), restyled by every pack | works. They face the camera: no side view |
| Lip sync from Kokoro phoneme times (mouth leads by about 0.06 s, mean error under one frame in the test), several speakers, shot and reverse shot | works. The mouth is checked against the phoneme times, not by ear |
| Comedy genre: timing rules in data (beat before, hold after, sting on the punchline) and a lint for them | works. It checks timing, not whether the joke is funny |
| Whiteboard: the pen writes at a steady speed and a hand with a marker follows its tip (`pen` entrance, `hand` layer) | works |
| Invitations: event blocks, seeded confetti, balloons and sparkles (`party` layer), birthday, wedding, holiday and team formats, 9:16 first | works. Facts come from the user; nothing is invented |

## R1 additions (works)

| What | State |
| --- | --- |
| Planner stretch cap with `hold` beats; `holdBeats` in templates; contrast floor for accent and muted text; orphan shrink in the type engine | works |
| Lint rules `repeated-copy`, `accent-overload`, `text-over-media`; pack techniques lead and follow, emphasis beat, text protection | works |

## R2 additions (works)

- Pack `craft`: breath, tidy exits, eased camera (see animation.md). Compiler 22.
- `logo-outro` fits a short scene; logo stings use normal sound density; explainer chart scenes get 6 to 9 seconds.
- `unsafe-zone` no longer counts a faint ground pattern as detail.

## Editing a recording and the studio library

`transcribe` and `cut` are described in `editing.md`.

| What | State |
| --- | --- |
| `transcribe`: an English transcript with a time for every word (Whisper base.en on the CPU) | works. On LibriSpeech samples of real readers it differed from the reference in 3 of 77 words, all spelling. **Not tried on a noisy room, an accent, or several speakers.** Hesitations are often dropped or written as a small word |
| `cut`: edit by the transcript (drop, keep, reorder, fillers, pauses, 9:16 crop, punch-ins, captions in a pack's type, name plate, ducked music, -14 LUFS) | works (tested on generated footage and a synthetic voice; **not tested on a camera recording**). You choose the crop position; no face tracking, speaker labels, color or noise work |
| `tighten`: cut pauses from a talking recording, level it, center crop to 9:16 | works (tested on generated footage and on a synthetic voice; **not tested on a camera recording**). It finds pauses by level only: no filler words, no retakes, no face tracking for the crop |
| The library of outside skills, `references/studio.md` | text is in place and searchable. The picks were chosen from descriptions, not from trying each one |
| Python scripts that came with library skills (FFmpeg toolkit, Blender, previs, soundexpert) | **not run by this project**. Blender skills also need Blender installed by the user |

Two faults seen on 2026-12-22 that `check` does not report, so look at the frames:

- In a master render, `zoom-through` can leave a thin bright line at the left edge for two frames. The
  draft does not show it. Use `dissolve` or `light-sweep` if you see it.
- Captions can sit on top of large `kinetic-stack` text. Turn captions off or use another template.

## Story formats (works)

| What | State |
| --- | --- |
| `social` component and the six story templates; scroll stopper concept angle; `nothing-new` and `opens-on-words` rules | works |
| The story templates in a film with a voice keep to the smaller social frame above the captions, so vertical type is smaller there | known limit |

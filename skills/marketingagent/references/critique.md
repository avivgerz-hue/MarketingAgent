# Critique: seeing and measuring a film

`marketingagent critique` is how you judge a film. A contact sheet cannot show motion, timing or
sound. Critique shows all three, as pictures you can open and numbers you can trust. Run it after
`check` and a draft render, fix what it says, and run it again.

```bash
marketingagent critique                       # first aspect, writes critique/
marketingagent critique --aspect all          # critique/16x9/, critique/9x16/ ...
marketingagent critique --scene hook          # strips, graph and attention for one scene only
marketingagent critique --no-render           # plan level checks only, no pictures from the render
marketingagent critique --animatic            # a 480p, 12 fps preview: faster, less exact
marketingagent critique --verify              # check the rubric you filled in
```

Exit code 1 means at least one error. Warnings do not fail the command, but weigh every one.

## What it writes

| File | What it is |
| --- | --- |
| `critique.json` | Every finding, every measurement, the MA Score, and the rubric to fill in |
| `motion.json` | How the film moves, computed from the animation plans without rendering: every layer, its animations, the tracks of its pieces |
| `sheet.png` | The contact sheet: the settled frame of each scene, the middle of each transition |
| `strips/<scene>.png` | **Onion skin.** 10 frames of the scene ghosted over each other, brighter is later, each tagged with its film frame number where the picture changed. Shows where things travel and how they ease: a bunched trail at the end is an ease out, an even trail is linear |
| `graphs/<scene>.png` | **Motion graph.** Position, scale, rotation and opacity curves per element, keyframes as dots, one color per element, the voice words (green) and beats (amber) on the time axis. A straight line is linear. A curve that bends to flat is an ease out. Two curves starting together are a unison |
| `attention.png` | **Where the eye is pulled.** One tile per second, warm where the picture changed most, the scene's focal element dashed in blue. A warm spot outside the box is two things competing |
| `timeline.png` | **The whole film.** Scene bars, text on screen (grey) against the time it needs to be read (green, red where it gets less), voice words, music sections and beats, sound effects, cuts and transitions, the measured energy against the genre's target, and a marker for every finding |
| `audio.png` | Spectrogram, waveform and loudness over time of `audio/mix.wav` |

Every finding is `{ rule, severity, scene, layer, frame, message, fix }`. The message names the
scene, the element and the frame; the fix says what to change in `video.json`. Open the strip and
the graph of the scene a finding names, at the frame it names.

## The vision pass, step by step

1. Run `marketingagent check`, then `marketingagent render --draft`, then `marketingagent critique`.
2. Read the findings. Fix every **error** (a rule broken so clearly that a viewer would notice), then
   run critique again before you look at any picture: the pictures should show a film that already
   passes.
3. Open `timeline.png`. Is the hook first? Do text blocks have green bars inside their grey ones?
   Do cuts sit on beats? Is there a stretch with nothing in it? Does the blue energy line follow the
   amber one?
4. Open `sheet.png`. In every frame: one thing to look at first? Can you read every word? Is the
   palette one accent? Is anything cut off? Is the last frame finished?
5. Open `strips/<scene>.png` for each scene. Does each thing travel along one direction, arrive and
   settle? Are two big things moving at once?
6. Open `graphs/<scene>.png` for the busiest scene and one quiet one. Every curve eased? Staggers
   offset by a visible amount? Does the camera move stay small?
7. Open `attention.png`. Does the warm spot sit on the dashed box in every tile?
8. If there is sound, open `audio.png`: voice above the bed, no flat block, a clean fade.
9. Fill in the rubric in `critique.json` (below), then `marketingagent critique --verify`.
10. Fix what you scored lowest. Run critique again: it keeps the previous score and rubric under
    `previous` so you can show the film got better. Up to three passes.

Never say you looked at an image you did not open. `--verify` makes you list every image you opened.

## The rubric

Ten dimensions, scored 0 to 10, with written anchors for 4, 7 and 10 (`docs/QUALITY_BAR.md` section
8, and the `dimensions` list in `critique.json`): hook, hierarchy and readability, composition,
typography, color and contrast, motion craft, rhythm and sync, continuity and transitions, sound,
message and CTA.

```json
"rubric": {
  "viewed": ["sheet.png", "timeline.png", "strips/hook.png", "graphs/hook.png", "attention.png"],
  "scores": {
    "hook": { "score": 9, "frames": [], "notes": "" },
    "motion": { "score": 7, "frames": [86, 96], "notes": "the headline arrives by a straight line at f86 (graph)" }
  }
}
```

- Score from what you saw, not from what you intended. A 10 means you looked for faults.
- **Every score below 9 cites film frame numbers** in `frames` (the numbers printed on the strips
  and the graph axis) and says in `notes` what is at them.
- The bar for delivery is zero errors from the machine and a rubric average of at least 8.5.
- Be specific. "Feels slow" is not a note. "The hold at f210 to f290 has nothing moving" is.

## Rules, what they mean and how to fix them

Motion (read from the plans, no render needed):

| Rule | It fires when | Fix |
| --- | --- | --- |
| `simultaneous-starts` | more than 3 elements start on one frame with no stagger (7 or more is an error) | offset by 0.04 to 0.08 s: `stagger`, or later `in.at` for each |
| `linear-easing` | a move uses constant speed (error from 3 in one scene); slow pushes of a few percent are allowed | drop `ease` (the pack's own applies) or use `out` to arrive and `in` to leave |
| `nothing-new` | (vertical-short, comedy, product-launch) no new element, word or cut arrives for longer than a feed viewer waits (`freshSeconds` in the genre playbook); a slow push does not count | bring the next piece in earlier, cut to another shot, or shorten the scene |
| `opens-on-words` (info) | (vertical-short, product-launch) the first scene is only type on a background | open on something happening: a story template, a character, a demo or footage |
| `dead-air` | nothing moves and nothing new appears for longer than the genre allows (or the reading time of the words on screen) | add a supporting move, shorten the scene, or `"hold": true` on the scene if the stillness is the point |
| `too-busy` | more things move at once than the pack carries (`motion.lint.maxConcurrent`); a group of like layers doing one move counts as one | spread the entrances, drop the least important motion |
| `missing-exit` | text that was read long ago never leaves while more arrives, over 14 words on screen | an `out` animation that ends before the next arrives |
| `overlapping-tweens` | two animations on one property of one element at once (the render would fail) | start the later one after the first finishes |
| `long-straight-move` | a slide or tween travels more than 30 percent of the frame width in a straight line, in a pack that moves on arcs | add `arc` to the animation, or shorten `distance` |
| `exit-slower-than-entrance` | a layer leaves more slowly than it arrived | set the exit `duration` to about 65 percent of the entrance, or drop it and let the choreographer set it |
| `direction-inconsistency` | opposite entrance directions in one scene | one `direction` per scene |
| `focal-conflict` | two hero elements enter together | start the second 0.4 s after the first lands; mark the lead `"focus": true` |
| `off-beat-cut` | in a genre that cuts on the beat, a cut is more than 40 ms from a beat (error at 80 ms) | `snap`, or change the scene before by the printed milliseconds |
| `energy-curve-mismatch` | the picture's energy is far from the target curve | add or remove motion where the message says |
| `animation-failed` | a preset cannot be built (unit, count) | fix the setting the message names |

Structure (read from the compiled film):

| Rule | It fires when | Fix |
| --- | --- | --- |
| `wall-of-text` | over 22 words on screen at once (30 is an error), or one block over 20 | one idea per scene, 12 words at most |
| `scene-too-short` | a scene under 1.2 s outside a run of three | lengthen, merge, or make a rapid cut run |
| `missing-cta` | the genre needs a call to action and the film ends without one | the `cta-end-card` template (or `follow-card`), a verb and where |
| `no-hook` | motion starts after 0.4 s, or the hook words land after the genre's window | start the first entrance at 0 to 0.3 s |
| `too-many-fonts` | three typefaces warn, four error | the pack's display and text faces are enough |
| `too-many-colors` | hex colors outside the palette in layers (3 warn, 5 error) | use `ink`, `muted`, `accent` |
| `repeated-copy` | one line of 3 or more words in two scenes (warning) or three (error); a first and last scene bookend is allowed | every scene its own line; plan with `genres plan --items` and ship the shorter film |
| `accent-overload` | more than three `**accent**` words in one line, or three or more that are half the line | mark the one to three words the line is about |
| `text-over-media` | text over an image, device, demo or 3D scene with no plate between them, in a pack without text protection | move it off the picture, put a card under it, or pick a pack with `techniques.protection` |
| `orphan-word` | the last line of a block is one short word | `balance`, more columns, reword |
| `transition-speed-mismatch` | the slowest transition is twice (error: three times) the fastest | one length for all |
| `caption-collision` | scene content sits in the caption band while captions show | keep rows 10 to 12 free, or move the captions |
| `punchline-no-beat` | the line before a punchline is not followed by the genre's beat of silence | mark the line `"punchline": true` and run `voice` again |
| `punchline-no-hold` | the picture moves on before the genre's hold after a punchline | lengthen the scene after the line |
| `punchline-no-sting` | no sound sting lands on the punchline | run `sfx`; the hit `punchline-<line id>` is spotted for you |
| `slam-no-silence` | the genre's silence before a hit (0.3 s in a trailer) is not quiet: it is within 18 dB of the loudest second (needs the mix) | cut the music or the sound under the breath before the slam, or move the hit |

Pixels (read from the rendered draft and lossless stills):

| Rule | It fires when | Fix |
| --- | --- | --- |
| `black-frame` | a flat black picture for over 0.4 s (not the first or last moments) | put the first element on screen sooner |
| `frozen-frame` | the picture does not change at all for longer than the genre allows | motion, a camera push, or `"hold": true` |
| `flicker` | the whole picture alternates light and dark | remove rapid opacity toggles |
| `low-contrast` | text against the pixels actually around its letters is under 4.5:1 (3:1 for large type; under 2.6 is an error) | lighter or darker color, a solid shape behind |
| `clipped-text` | letters touch the frame edge, or the layer reaches outside the picture | fewer columns, a smaller `scale`, a safe frame |
| `unsafe-zone` | detail under a platform's own interface on a 9:16 short | the `social` frame |
| `banding` | a smooth gradient shows steps (a note when the master's grain hides it) | grain, or a shorter gradient range |
| `shimmer` | slowly drifting text crawls on whole pixels | move it faster with an ease, or let the camera push do it |
| `logo-too-small` | a logo under 9 percent of the short side | more grid cells |

Sound (measured on `audio/mix.wav` and the stems): `loudness-off-target`, `true-peak`, `clipping`,
`silent-gap`, `music-drowns-voice`, `caption-drift`. Fix by running `music`, `mix` and `captions` in
order; see `references/audio.md`.

Everything `check` reports (`overlap`, `text-overflow`, `hold-too-short`, `platform-ui` ...) appears
in the same list.

## Examples to learn from

`evals/bad/` holds 30 deliberately broken films, each wrong in one way, each with `case.json`
saying what must be reported. Run `marketingagent critique evals/bad/<id>` to see the message, the
strip and the graph of a failure, then look at its fix. `evals/briefs/` holds 48 briefs and
`pnpm eval` scores them: the MA Score (0 to 100) is computed from measurements only, and a
committed baseline stops any change from making a film worse.

## What critique cannot do

It cannot hear. It measures loudness, peaks, gaps, balance and sync, and draws the spectrogram, but
it cannot tell you the music is wrong for the story: that is your judgment, from the timeline.
It judges against the genre in `meta.genre`; set it, or the generic pace applies. Shimmer needs a
draft render, not an animatic.


## M8 additions: words, pace and sound

| Rule | Where | Meaning and fix |
| --- | --- | --- |
| `copy-filler`, `copy-jargon`, `copy-passive`, `copy-empty-adjective`, `copy-abstract-noun`, `copy-long-sentence`, `copy-one-idea`, `copy-word-budget`, `copy-line-break`, `copy-repeated-word` | `check`, `copy` | The words themselves. Each finding carries a rewrite rule; `references/director.md` has the table with good and bad lines |
| `copy-hook-long`, `copy-hook-intro`, `copy-hook-slow` | `check`, `copy` | The opening: at most 7 words, not an introduction, on screen within 1.5 s |
| `copy-cta-missing`, `copy-cta-weak`, `copy-cta-no-place`, `copy-no-number` | `check`, `copy` | The close and the proof: a verb, a reward and a place; one real number in the film |
| `pacing-flat` | `check`, `copy` | The film never changes gear. Give it a quiet stretch and a loud one |
| `pacing-peak-misplaced` | `check`, `copy` | The busiest moment is not where the genre puts its peak. Move the reveal or quiet the wrong stretch |
| `voice-masked` | `critique` | The music is within 6 dB of the voice in 1 to 4 kHz in over a quarter of phrases. Lower `music.level`, or let a breakdown cover the dense lines |
| `hit-out-of-sync` | `critique` | A sound's peak is over 20 ms from its picture. Run `sfx` again after the last scene edit |
| `sfx-too-dense` | `critique` | Over 1.2 sounds a second or 5 in one second. `density: sparse`, or mute minor hits with `overrides` |
| `music-ends-early`, `music-cut-off` | `critique` | The music is not audible to the last frame, or is cut off while loud. Run `music` for the final length |
| `loudness-range` | `critique` | Over 12 LU between quiet and loud parts. Raise the quiet sections, lower the biggest hit |

`timeline.png` plots the picture's energy and, with a mix, the loudness, against the genre's target
curve. The animatic (`render --animatic`) has a square on the top right that flashes on every beat (red
on the downbeat), an orange one on named hits, and the scene's name top left: judge rhythm there first.

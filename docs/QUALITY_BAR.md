# Quality bar

The target: a viewer cannot tell the result from a skilled freelance motion designer's work for
that genre's typical brief. "Professional" is not a feeling here. It is the list below. Where a
rule can be checked by a machine it becomes a lint rule (see the table at the end), so the
standard does not depend on anyone remembering it.

## 1. Timing

- **Text holds long enough to read twice.** Once a block of text has finished arriving, it stays
  fully visible and still for at least `max(1.5, 2 x words / 3.3)` seconds. Five words need 3.0 s.
  Ten words need 6.1 s. If that does not fit the scene, cut words, not time.
- **One idea per beat.** A scene carries one message. If the script needs "and" twice, split it.
- **Entrances are quick, exits are quicker.** Entrance motion lasts 0.25 to 0.9 s. Exits last 60
  to 70 percent of the entrance. Nothing eases in for more than 1.2 s.
- **An exit never overlaps its own entrance.** An element starts to leave only after it has finished
  arriving, and a camera move that is longer than a second and wider than 12 percent is eased, never
  constant speed.
- **Stagger, do not unison.** Several items entering together are offset by 30 to 80 ms each, and
  a stagger never adds more than 0.6 s in total.
- **Cut on the beat.** With music, scene cuts land within 80 ms of a beat. With voice only, cuts
  land on the pause after a sentence or at a stress word, never mid-word.
- **Minimum scene length is 1.2 s** except in a deliberate rapid-cut sequence of at least three
  scenes with a consistent rhythm.
- **Breathe.** After a busy moment, give the viewer a still beat of 0.4 to 0.8 s. Constant motion
  reads as noise.
- **No dead air at the open.** Motion begins within 0.4 s of the first frame, and the hook is
  complete within 2.5 s for social formats (1 s for vertical shorts).
- **Last frame is composed.** The final frame holds a finished layout for at least 1 s, never a
  half-faded element.

## 2. Motion

- **One hero motion per scene.** Exactly one element carries the eye with a large or distinctive
  move. Everything else supports it with small, quiet motion.
- **Never linear easing on UI motion.** Constant velocity looks mechanical. Use the eased curves
  (`out`, `standard`, `inOut`, springs). Constant speed (`drift`) is only for continuous
  mechanical motion such as a slow push in, a spinner or scrolling credits.
- **Ease out to arrive, ease in to leave.** Things entering decelerate. Things leaving accelerate.
- **Overshoot is rare.** At most one overshooting or bouncing element per scene, and bounce only
  in playful styles.
- **Motion has direction and a reason.** Elements enter from where they logically come from, move
  along consistent axes within a scene, and share one easing family per scene.
- **Camera moves are small.** Ambient push ins are 2 to 5 percent over the shot. Larger moves are
  deliberate and motivated.
- **Everything is a pure function of time.** No randomness without a seed, no wall clock. This is
  what makes edits and re-renders trustworthy.

## 3. Type

- **At most two typefaces** in a whole video: one display, one text. Differences in weight, size
  and case do the rest of the work.
- **Sizes by role, at 1080p:** headline 96 to 200 px, subhead 56 to 80 px, body 36 to 48 px,
  caption or label never below 28 px. Scale proportionally for other canvases. Mobile (9:16) body
  text is at least 44 px.
- **Line length:** at most 42 characters per line for captions and body, at most 3 lines on
  screen. Headlines at most 3 lines, balanced.
- **Tracking:** large display type is tightened (about -0.03 em), small uppercase labels are
  opened (0.1 to 0.18 em). Never track lowercase body text.
- **Hierarchy through contrast, not decoration.** No drop shadows to fake contrast, no outlines on
  body text, no gradient text unless the style pack calls for it.
- **Real fonts, bundled.** OFL fonts from `styles/fonts`, never system fallbacks. A font with no
  `@font-face` is an error.
- **No emoji as design elements.** Use icons or drawn shapes. Emoji render differently on every
  machine.

## 4. Color

- **A palette has a job for every color:** ground, ink, muted, one accent, and semantic colors if
  data needs them. Accent covers less than 10 percent of the frame.
- **Contrast:** text against its background is at least 4.5:1, small text and captions at least 7:1.
  Checked by computation, not by eye.
- **No default purple to blue gradients.** They are the signature of generic AI output. If a
  gradient is used it is subtle, within one hue family, and chosen by the style pack. Prefer flat
  grounds with a gentle vignette or texture.
- **Pure black and pure white are rare.** Use warm or cool near blacks and off whites (for example
  `#0e0d0b` and `#f4efe6`) and tint shadows toward the ground color.
- **Blend in OKLab or OKLCH,** not sRGB, so gradients and fades do not go muddy in the middle.
- **Color carries meaning consistently.** If green means "good" in scene 2, it means that in
  scene 6.

## 5. Layout

- **A consistent grid.** Every style pack defines columns, margins and a baseline unit per aspect
  ratio. Elements snap to it. Optical alignment beats mathematical alignment for type.
- **Safe areas:** all content inside the 90 percent action-safe box, key text inside the 80
  percent title-safe box. For 9:16 that is going to TikTok, Reels or Shorts, keep text inside the
  `social` frame: about 11 to 72 percent of the width and 15 to 65 percent of the height, the
  part all three platforms leave clear of their buttons, captions and profile bars.
- **Generous space.** A scene has one focal point and at least 30 percent empty space.
- **Alignment is shared.** Left edges, baselines and centers line up across elements in a scene.
- **Depth is subtle.** Shadows are soft, low opacity, and consistent in direction across the film.

## 6. Audio

- **Loudness:** about -14 LUFS integrated and -1 dBTP true peak for social and web delivery.
  Measured on the final encode, not the mix bus. Within 1 LU of target.
- **Voice first.** Voice sits at roughly -16 LUFS short term in the mix. Music ducks 8 to 12 dB
  under speech with a 150 ms attack and 400 ms release.
- **No clipping, no clicks.** Every cut and loop point is crossfaded (5 to 20 ms minimum).
- **Sound on action.** Every visible hit, whoosh or reveal in a film over 15 s has a matching
  sound. Silence is a choice, made on purpose.
- **Music has structure.** Intro, build, payoff, and an ending that resolves, not a loop that is
  cut off.
- **A silent video is still complete.** Social video is often watched muted, so captions carry the
  message on their own.

## 7. Anti "AI look" rules

These are the tells. A video that shows any of them fails review.

1. No default purple to blue gradient backgrounds.
2. No linear easing on UI motion.
3. One hero motion per scene, not five things animating at once.
4. Text holds long enough to read twice.
5. At most two typefaces.
6. A consistent grid, not elements placed by eye.
7. No emoji as design elements.
8. No stock "tech" glow orbs, floating spheres, or lens flares as filler.
9. No generic sparkle or confetti unless the genre is a celebration.
10. No centered everything. Use asymmetry and scale contrast with intent.
11. No walls of text. If a slide has a paragraph, it is not a video.
12. No fake UI with lorem ipsum or placeholder names. Use the real product or clearly stylized
    shapes.
13. No unmotivated motion. If you cannot say why it moves, it does not move.
14. No inconsistent corner radii, stroke widths or shadow styles inside one film.

## 8. The vision pass (the critic pass)

Before delivering, the agent runs `marketingagent critique` and then looks at **every image** it
wrote, one at a time, because each one shows something the others cannot:

| Image | What it shows |
| --- | --- |
| `sheet.png` | The settled frame of each scene and the middle of each transition: layout, type, color |
| `strips/<scene>.png` | Onion skin: 8 to 12 frames ghosted over each other with their frame numbers, so one still shows where things travel and how they ease |
| `graphs/<scene>.png` | The motion graph, like an After Effects graph editor: position, scale, rotation and opacity curves per element with keyframes, the voice words and the beats on the time axis |
| `attention.png` | Where the picture changes most each second, with the scene's focal element outlined: a warm spot outside the outline is a focal conflict |
| `timeline.png` | The whole film: scenes, text on screen against the time it needs to be read, voice, music, sound effects, cuts, the energy curve against the genre's target, and every finding |
| `audio.png` | Spectrogram, waveform and loudness over time of the final mix |

Then it fills in the rubric below, in `critique.json`, and runs `marketingagent critique --verify`.

### The rubric

Ten dimensions, each scored from 0 to 10. The anchors say what a 4, a 7 and a 10 look like; score
between them honestly. **Every score below 9 must cite the film frame numbers that justify it**
and say in `notes` what is at those frames. A 10 means you looked for faults and found none.
Averaging 8.5 or more with zero errors from the machine checks is the bar for delivery.

<!-- rubric:start -->
| Dimension | Ask | Open | 4 | 7 | 10 |
| --- | --- | --- | --- | --- | --- |
| **Hook** | Does the first second stop a viewer and promise something? | `sheet.png`, `strips/<first scene>.png`, `timeline.png` | Opens on a logo, a blank frame or a slow fade. The idea is not clear until several seconds in. | Motion starts at once and the first line is clear, but it is generic (a greeting or the product name) and the payoff comes late. | Within one second something moves and a specific promise or problem is on screen in six words or fewer. You could not skip it without losing the thread. |
| **Hierarchy and readability** | In every frame, is there one thing to look at first, and can every word be read? | `sheet.png`, `attention.png`, `timeline.png` | Several things compete, some text is small or faint, a reader would have to pause the video. | A clear lead in most scenes. A few supporting lines are small or arrive too late to read once. | One focal element in every scene, sizes step down clearly, every block holds long enough to read twice, and the attention map agrees with what you meant. |
| **Composition** | Is the frame arranged on purpose, with space, alignment and scale contrast? | `sheet.png`, `strips/<scene>.png` | Everything is centered or stacked by default, edges are crowded, nothing is aligned with anything. | Sound grid and spacing. Some scenes fall back on a centered default or leave an awkward empty area. | Asymmetry and scale contrast are chosen, at least a third of every frame is empty, edges and baselines line up across scenes, and 9:16 is recomposed, not shrunk. |
| **Typography** | Are type choices, sizes, spacing and line breaks professional? | `sheet.png`, `strips/<scene>.png` | Mixed faces, uneven sizes, widows and orphans, awkward breaks, tracking left at default. | Two faces, a sensible scale. A few ragged lines, a stray orphan or a size that is close to its neighbour. | One display and one text face, a clear scale, tracking tuned for size, balanced breaks with no orphans, numbers and punctuation set with care. |
| **Color and contrast** | Does the palette have a job for every color, and is everything readable against what is behind it? | `sheet.png`, `critique.json metrics.pixel` | Too many colors, or accents everywhere. Some text sits on busy or similar colors. | A coherent palette with one accent. One or two moments of weak contrast or a color that changes meaning. | Ground, ink, muted, one accent that covers under ten percent of the frame, measured contrast of 7:1 or better for body text, color meaning kept the same across scenes. |
| **Motion craft** | Do things move with weight, easing and purpose, and does one move lead at a time? | `strips/<scene>.png`, `graphs/<scene>.png`, `attention.png` | Linear or unison movement, several things start at once, motion with no reason. | Eased and staggered, one family of easing. A few moves are mechanical or overlap their neighbours. | Every curve in the graphs is eased with a visible arrive and settle, staggers read as a sequence, exits are quicker than entrances, and only one hero move runs at a time. |
| **Rhythm and sync** | Do cuts, words and sounds land together, and does the pace breathe? | `timeline.png`, `audio.png` | Cuts fall between beats or mid word, the pace is flat or frantic, picture and sound feel independent. | Most cuts land on beats and words. Some stretches rush or sag, and a few sounds are late. | Cuts on the beat within a frame, key words land with their visuals, energy follows the target curve, with busy moments followed by still ones. |
| **Continuity and transitions** | Do scenes connect, and do transitions look chosen? | `sheet.png`, `timeline.png` | Transitions of different speeds and kinds with no logic, jarring jumps in color or scale between scenes. | One family of transitions. Some boundaries do not carry an element or a color from one scene to the next. | One transition language at one speed, motion direction continues across cuts, a shared element or color links each pair of scenes. |
| **Sound** | Is the voice clear, the music supportive and the mix finished? | `audio.png`, `critique.json metrics.audio` | Voice masked or music loud, clipped peaks or long silences, sounds with no picture. | Voice clear, music ducked, loudness near target. Some effects are generic or a section of the music does not suit the picture. | Loudness within half a LU of target, true peak under -1 dBTP, the voice 10 dB or more over the music while speaking, effects placed on the picture's hits, music structure matches the story. |
| **Message and CTA** | Is the point obvious, and does it end with one clear thing to do? | `sheet.png`, `timeline.png` | The viewer could not say what it is for. No ending action, or several competing ones. | The message is clear but generic. The ending says what to do but not where, or the last frame is crowded. | One idea per scene, in the viewer's words, building to one specific action with where to do it, held long enough on a finished final frame. |
<!-- rubric:end -->

### The questions that remain

- Would I mistake this for a template pack from a stock site? What makes it specific to this brief?
- Does the last frame look finished?

Then it fixes every error, weighs every warning, and runs `critique` again. Up to three passes.

## 9. What is enforced by machine today

`marketingagent critique` reads the animation plans (`motion.json`, no render needed), the rendered
frames and the mix. Every finding names the scene, the element, the frame and the fix.

| Quality rule | Status |
| --- | --- |
| No wall clock, unseeded random, timers, network, CSS transitions | Lint rules, built |
| No linear easing | `lint` (ease strings and CSS) and `critique` `linear-easing` (from the plans: errors when three or more moves are linear), built |
| At most three typefaces (display, text, accent) | `lint` rule; `critique` `too-many-fonts` warns at three, errors above |
| No emoji in visible text | Lint rule (warning), built |
| No GSAP or Remotion | Lint rule, built |
| Read-twice hold time | `check` warns (`hold-too-short`) from the real animation timing. Text the voice says while it is on screen needs less (spoken once, read once); 40 percent of a transition still counts as readable time. Built |
| Text fits its box in every aspect, no overlap while on screen, inside the safe area | `check` errors, built; `check --browser` audits it in a real browser (words waiting behind a mask are not reported) |
| Contrast of text | Style pack tests; `check --browser`; and `critique` `low-contrast`, measured on the rendered pixels around the letters, built |
| Minimum type size 28 px | Style pack test, built |
| Wall of text, scenes under 1.2 s, orphan words, transitions at different speeds, loose colors | `critique` structure rules, built |
| The same line in two scenes (three is an error), an accent on more than three words (or three that are half the line), text over a picture with nothing protecting it | `critique` `repeated-copy`, `accent-overload`, `text-over-media` (R1), built |
| A long film says more, it does not repeat: no beat gets more scenes than it has items, and a beat that says one thing (a hook, a call to action) gets one scene | `genres plan --items` and `maxScenes` in the playbooks (R1), built |
| Hook in the first 0.4 s, a call to action where the genre needs one | `critique` `no-hook`, `missing-cta`, built |
| Several things starting on one frame, too many things moving, dead air, text that never leaves, entrances fighting the layout, two heroes at once, two tweens on one property | `critique` motion rules, built |
| Cuts on the beat (40 ms, error at 80 ms) and the energy curve against the target | `critique` `off-beat-cut`, `energy-curve-mismatch`, built |
| Black, frozen and flickering frames; clipped text; content under platform interface; banding; shimmer; logos too small | `critique` pixel rules, built |
| Loudness within 1 LU of target, true peak, clipping, silent gaps, voice over music | `mix` reports it; `critique` measures the final file again (`loudness-off-target`, `true-peak`, `clipping`, `silent-gap`, `music-drowns-voice`), built |
| Captions: 2 lines, line length per aspect, phrase breaks, no orphan word, at least 1 s, reading speed | Enforced by `captions`, built. Burned in captions against scene content: `critique` `caption-collision` |
| Captions line up with speech (drift under 80 ms) | `mix` re-aligns the script on the final mix; `critique` reports `caption-drift`, built |
| Scene cuts on beats | `snap` moves them; `critique` measures them, built |
| Sound effects never fight the voice | Placement rules (quieter under speech, density cap), built |
| Anything not in a rule | The rubric above, filled in by the agent after looking at every image |

Deliberately broken films for every rule above are in `evals/bad/`; a test makes `critique` reject
each one. `pnpm eval` scores 48 briefs and a committed baseline stops quality from slipping.

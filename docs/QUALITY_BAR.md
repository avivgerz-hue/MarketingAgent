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

## 8. Self review checklist (the critic pass)

Before delivering, the agent looks at a contact sheet of at least 8 frames (hook, mid scene
moments, and the last frame) and answers:

- Can I read every word of every text in the time it is on screen?
- Is there exactly one thing my eye goes to in each frame?
- Does the palette have one accent, and is contrast fine?
- Is anything cut off, off-center by accident, or overlapping?
- Would I mistake this for a template pack from a stock site? What makes it specific to this
  brief?
- Does the last frame look finished?

Then it runs `marketingagent lint`, and fixes every error. Up to three passes.

## 9. What is enforced by machine today

| Quality rule | Status |
| --- | --- |
| No wall clock, unseeded random, timers, network, CSS transitions | Lint rules, built |
| No linear easing | Lint rule, built (`ease` strings and CSS timing functions) |
| At most two typefaces | Lint rule, built |
| No emoji in visible text | Lint rule (warning), built |
| No GSAP or Remotion | Lint rule, built |
| Read-twice hold time | `check` warns (`hold-too-short`) from the real animation timing, built |
| Text fits its box in every aspect, no overlap while on screen, inside the safe area | `check` errors, built; `check --browser` audits it in a real browser |
| Contrast of text | Style pack tests (ink 7:1, muted 4.5:1, accent 3:1) and `check --browser` (WCAG AA), built |
| Minimum type size 28 px | Style pack test, built |
| Line length, grid alignment across scenes | Planned (M6) |
| Loudness within 1 LU of target, true peak, clipping, ducking depth, voice over music | Measured by `mix` on the finished file and reported pass or fail, built. A `check` rule for supplied audio is planned (M6) |
| Captions: 2 lines, line length per aspect, phrase breaks, no orphan word, at least 1 s, reading speed | Enforced by `captions`, warnings reported, built |
| Captions line up with speech (drift under 80 ms) | Measured by `mix` by re-aligning the script on the final mix, built |
| Scene cuts on beats | `snap`, reports every cut and its distance to a beat, built |
| Sound effects never fight the voice | Placement rules (quieter under speech, density cap), built |
| One hero motion per scene, entrance durations, scene length | Planned (M6). The compiler already has the plan data |
| Black or frozen frames, clipped text in the render | Planned (M6) |

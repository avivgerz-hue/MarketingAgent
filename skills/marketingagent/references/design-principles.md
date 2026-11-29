# Design principles (short form)

The full bar is in `docs/QUALITY_BAR.md` in the repository. This is what you need while working.

## Always

- One focal point per scene. One hero motion. Everything else is quiet.
- Text stays fully visible and still for at least `max(1.5, 2 x words / 3.3)` seconds after it
  arrives. A 5 word tagline needs 3.0 s of hold. If it does not fit, cut words.
- At most three typefaces, and the style pack chooses them (display, text, accent). Do not swap
  fonts by hand: pick another pack, or `mix` the type of one with the colors of another.
- One accent color, under 10 percent of the frame. Near black and off white, not pure.
- Ease every UI move. Entrances decelerate (`out`), exits accelerate (`in`).
- Keep important content inside the 90 percent box and text inside the 80 percent box.
- The last frame must look finished.

## Never (the "AI look")

Default purple to blue gradients, linear easing, emoji as decoration, walls of text, glow orbs
and sparkles as filler, five things animating at once, centered everything, fake UI with lorem
ipsum, unmotivated motion.

## Title card defaults (what `title-card` does)

Warm near-black ground with a soft vignette and fine grain, off-white wordmark, one vermilion
accent rule, muted uppercase tagline. Letters rise out of an invisible line (the hero motion),
the rule draws, the tagline arrives, and the lockup pushes in by 3.5 percent over the film.
Timing for 5 seconds: reveal from 0.2 s, text settled by 1.95 s, hold 3.05 s.

## Judging a render

Use `marketingagent critique` and open every image it writes (`references/critique.md`). The older
short list below is still the right set of questions for a contact sheet.

Look at a contact sheet of at least 6 frames including the first moments, mid reveal, the settled
state and the last frame. Ask: can I read it, where does my eye go, does anything look cut off or
unintended, does the end look finished. Banding in dark gradients at `--draft` is normal
for H.264, check again at `--master` before worrying.

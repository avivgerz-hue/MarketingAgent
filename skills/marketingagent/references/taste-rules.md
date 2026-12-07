# Taste rules

Taste is encoded in tokens, templates and lint rules, so most of this is done for you. This page is
what is enforced, where, and what is left to your judgment. When you learn a new rule, it belongs in
the compiler or a style pack, not in this prose.

## Enforced by `styles validate` (every pack)

| Rule | Value |
| --- | --- |
| Ink on the ground | at least 7:1 |
| Muted text on the ground | at least 4.5:1 |
| Accent and accent2 on the ground | at least 3:1 (large type and shapes) |
| Captions: text 4.5:1, highlight 3:1, also on the plate if the pack has one | |
| Smallest type | 28 px at a 1080 short side, so it reads on a phone |
| Type scale | display, headline, subhead, body, caption, label never get bigger down the list |
| Body text is never uppercase | |
| Fonts and axes exist, presets and transitions exist, a study README exists | |

## Enforced by `check` (every film)

| Rule | Code |
| --- | --- |
| Text fits its box in every aspect (`fit: shrink` warns, `fit: fill` is by design) | `text-overflow`, `text-shrunk` |
| Two layers on screen together do not cover each other | `overlap` |
| Text stays still long enough to read twice: `max(1.5, 2 x words / 3.3)` seconds | `hold-too-short` |
| Everything inside the safe frames; 9:16 inside the platform-safe zone | `outside-safe` |
| An exit never starts before its entrance (with stagger) is done | `animation-overlap` |
| A transition that is not in the pack's list | `transition-off-style` |
| No more than three typefaces, no linear easing, no `Math.random`, no network | lint rules |

## Enforced by the type engine

- Large type tracks tighter, smoothly from 96 px, fully at 240 px (the pack sets how much).
- A word gap never closes below a fifth of the type size, however tight the tracking.
- Lines are broken with real glyph widths; headlines are balanced; a lone last word is evened out.
- Opening quotes and brackets hang outside the left edge where the pack turns that on.
- Big numbers use proportional figures; small counters use tabular ones so they do not jitter.
- Display sizes per aspect come from the pack's `scale`; the grid margin and gutter per aspect too.

## Enforced by the finishing pass

- Grain is seeded: the same film gives the same grain.
- The bitrate of a master is capped, because grain does not compress.
- Depth of field only blurs layers you gave a `depth`, so text stays sharp.

## Measured by critique (run `marketingagent critique`)

Motion, pace and pixels are measured, not guessed: simultaneous starts, constant speed, dead air,
too many things moving, text that never leaves, two heroes at once, cuts off the beat, the energy
curve, contrast against the pixels actually behind text, clipped text, black, frozen and flickering
frames, banding, shimmer. `references/critique.md` lists every rule and its fix. If critique says
it, fix it; do not argue with a measurement because the sheet looked fine.

## Yours to judge (look at the images critique writes)

1. One focal point per scene. If two things shout, make one a `depth` -0.5 shape.
2. The pack's character survives: a Swiss film should be quiet and exact, a synthwave film loud.
   If it is not, you are fighting the pack. Choose another.
3. Hold on the idea long enough. The most common failure is a beautiful entrance with no hold.
4. Do not stack effects: one hero motion, one transition style per film.
5. Look at 9:16 and 1:1, not only 16:9.
6. Never say a film looks good. Say what you saw in the frames: what is sharp, what is cut, what reads.
7. Score the rubric from what you saw and cite frame numbers for every score under 9.

## Mixing rules of thumb

- Type and color from different packs can work; motion from a third usually decides the feel.
- A serif pack's colors with a mono pack's motion looks unplanned. Take motion and type from the
  same pack, and borrow the color.
- A brand variant keeps the pack's fonts and motion. If the brand colors are pale, expect `accent`
  to be darkened until it passes 3:1.

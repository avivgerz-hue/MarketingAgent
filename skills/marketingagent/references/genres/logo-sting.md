# Logo intro and outro

A two to ten second sting that makes a mark feel inevitable: one reveal style, landing exactly on a musical downbeat, with a matching outro for the end of a film.

Use with `marketingagent genres show logo-sting` (the full playbook) and `genres plan logo-sting --duration N` (a scene list for a length).

## How a professional approaches it

A sting is a single gesture timed to a single hit. Professionals choose the reveal that matches the brand (draw for craft, assemble for play, mask for corporate, glitch for tech, turn for weight, particles for magic), land it exactly on the downbeat, hold it long enough to read, and use the same gesture in reverse for the outro.

## Structure

Default length 5 s (allowed: 3, 5, 8, 10). Intros under five seconds; outros of five to eight with a URL.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| Anticipation (optional) | A beat of nothing or a rising whoosh, so the hit means something. | `logo-reveal` | 0.6 to 1.5 |
| The hit | The reveal, landing on the downbeat with a soft flash and a sound. | `logo-reveal` | 0.8 to 1.8 |
| Hold | The finished lockup, with a tagline if there is one. | `logo-reveal`, `logo-outro` | 1.5 to 4 |
| Exit (optional) | A quick reverse of the reveal, or a cut to the film. | `logo-outro` | 0.5 to 1 |

## An example sequence

1. `logo-reveal` (5 s): `style` chosen for the brand, `at` on the music's first bar.
2. At the end of a longer film, `logo-outro` (6 s) with the same `style` and the URL.

Put the downbeat in `markers.tempo` and set `"at": { "bar": 1 }` so the reveal follows the music if the tempo changes.

## Pacing and sound

- Average scene 2 to 5 s; text holds at least 1 s; no scene over 10 s.
- Transitions that suit it: flash, dissolve, light-sweep. The reveal lands on the downbeat, the logo holds for at least a second and a half, and the exit is quick.
- Voiceover: **never**. A sting is image and sound design. Add a tagline as type, not speech.
- Music: `cinematic-tension`, energy `peak-early`, 96 to 124 bpm. Sound effects: `rich`. Captions: off.
- Styles: `cinematic-dark`, `swiss-minimal`, `y2k-chrome`, `retro-synthwave`. A dark, quiet ground makes the mark glow; match the pack to the brand's own personality.

## Hooks

The hook has 1.5 seconds.

- **Silence, then the hit**: "A beat of nothing, then the mark lands." The contrast makes the reveal feel earned.
- **The build**: "Shapes gather and snap into the mark." Motion that promises a payoff on the downbeat.

## The script

Formula: **Anticipate, hit, hold**. About 1 to 6 words per scene.

1. Choose the reveal style that matches the brand's character
2. Put the reveal on the downbeat
3. Hold the lockup for a second and a half
4. Exit quickly or cut away

## Assets

Needed: The logo as SVG path data or an SVG file, or the brand name as a wordmark. Helpful: A tagline; Brand color; A URL for the outro.

## Common mistakes

- The reveal finishing before or after the downbeat
- Too long: a sting that outstays its welcome
- A different style for the intro and outro
- Effects that fight the logo's own shape
- A logo too small to read on a phone

## Before you call it done

- [ ] Does the mark complete exactly on the beat?
- [ ] Is the lockup readable for at least a second and a half?
- [ ] Do intro and outro use the same style?
- [ ] Is the mark legible at 540 pixels?
- [ ] Does the silence before the hit feel right?

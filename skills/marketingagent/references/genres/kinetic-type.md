# Kinetic typography

Words as the whole picture: type that lands on the beat of the voice or the music. Few words, huge size, precise timing, one accent color. Works as a manifesto, a lyric, a quote or a title sequence.

Use with `marketingagent genres show kinetic-type` (the full playbook) and `genres plan kinetic-type --duration N` (a scene list for a length).

## How a professional approaches it

Kinetic type is rhythm made visible. Professionals start from the audio, mark every stressed word, and give each stress a hit: a punch, a swap, a wipe. They use one accent color, one typeface and very few words. The biggest, boldest treatment is saved for the last line. Anything that moves while it is being read is a mistake.

## Structure

Default length 20 s (allowed: 10, 15, 20, 30, 45). Kinetic type tires the eye. Keep it short or break it with a calmer scene every 20 seconds.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| Setup | The first line, set quietly, to establish the voice and the grid. | `statement-reveal`, `kinetic-stack` | 2.5 to 4.5 |
| Build | Lines and words accelerating: stacked lines, one word per beat, swaps. | `kinetic-stack`, `scale-punch`, `word-swap` | 2.5 to 5 |
| The turn (optional) | A contrast or a curve: the idea flips or opens up. | `split-screen`, `along-path` | 2.5 to 4.5 |
| Payoff | The line the film exists for, as big as it can be. | `scale-punch`, `kinetic-stack` | 2.5 to 4.5 |
| Sign off (optional) | A name, a date or a mark. Quiet. | `hero-title`, `logo-outro` | 2 to 3.5 |

## An example sequence

1. `statement-reveal` (3 s): the quiet first line.
2. `kinetic-stack` (4 s): three short lines filling the width, one accent.
3. `scale-punch` (4 s): five words, one per beat.
4. `split-screen` (3 s): the contrast.
5. `scale-punch` or `kinetic-stack` (3 s): the final line, biggest.
6. `hero-title` (2 s): the sign off.

Time every line to the voice markers (`"at": { "word": 12 }`) or to the beat grid (`"at": { "beat": 8 }`).

## Pacing and sound

- Average scene 1.5 to 3.5 s; text holds at least 0.9 s; no scene over 6 s.
- Transitions that suit it: whip-pan, push, flash, glitch, mask-wipe. Cut on the beat. A word may live for under a second if it is a single big word, but it must land cleanly and be readable at its peak.
- Voiceover: **optional**. With a voice, time every word to the voice markers. Without one, time to the music's beats and let the type carry the rhythm.
- Music: `cinematic-tension`, energy `build`, 100 to 130 bpm. Sound effects: `rich`. Captions: off.
- Styles: `neo-brutalist`, `swiss-minimal`, `cinematic-dark`, `y2k-chrome`. Strong, heavy type with a limited palette. The pack's display face is the performer.

## Hooks

The hook has 1.5 seconds.

- **The first word**: "STOP." A single huge word on the first beat.
- **The line**: "Everything you make is a moving picture." A confident first sentence set large and quick.

## The script

Formula: **Rhythm, build, hit**. About 1 to 8 words per scene.

1. Write short lines
2. Mark the stressed word in each line
3. Set the accent on one idea only
4. Let the last line be the biggest
5. Cut every word that is not pulling its weight

## Assets

Needed: The text to perform (under 60 words). Helpful: A voiceover or music track; Brand color; Logo for the sign off.

## Common mistakes

- Too many words per scene
- Every word in accent color
- Animating everything with the same preset
- Text that moves while it is being read
- Timing to the clock instead of the voice or the beat
- Letting the type shrink to fit instead of rewriting

## Before you call it done

- [ ] Does every word land on a beat or a spoken word?
- [ ] Is exactly one idea in the accent color per scene?
- [ ] Can each line be read at its peak size in a single glance?
- [ ] Do 16:9 and 9:16 both fill their frames?
- [ ] Does the last line feel like the biggest?

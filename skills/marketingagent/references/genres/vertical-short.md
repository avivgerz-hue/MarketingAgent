# Vertical short with captions

A 15 to 45 second film for TikTok, Reels and Shorts: a hook in the first second and a half, one point per beat, bold animated captions inside the platform safe zones, and an ending that loops.

Use with `marketingagent genres show vertical-short` (the full playbook) and `genres plan vertical-short --duration N` (a scene list for a length).

## How a professional approaches it

A short is won or lost in the first second and a half. Professionals open on the claim, already on screen at frame one, with captions running on every word. Each card has one idea and changes every two to three seconds. Everything lives inside the platform safe zone, and the last line is written so the loop restarts mid thought.

## Structure

Default length 30 s (allowed: 15, 20, 30, 45, 60). Retention drops fast: shorter is better until the idea needs more time.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| Hook | Win the first 1.5 seconds with a claim, a question or a POV, already on screen at frame one. | `hook-card` | 1.5 to 3 |
| Points | One point per card, two to three seconds each. | `beat-card` | 2 to 3.5 |
| Proof (optional) | A number or a visual that makes the points real. | `big-number`, `stat-proof` | 2 to 3.5 |
| Payoff | The answer the hook promised. | `beat-card`, `big-number` | 2.5 to 4 |
| Loop or follow | End so the replay flows into the hook, or ask for the follow. | `loop-card`, `follow-card` | 1.8 to 3 |

## An example sequence

1. `hook-card` (2.4 s): "Your videos are **too slow**" with the tag "Stop scrolling".
2. `beat-card` x3 (3 s each): numbered points, one line of support each.
3. `big-number` (3 s): the proof.
4. `beat-card` (3.5 s): the payoff.
5. `loop-card` (2.6 s): "And that is exactly why..." echoing the hook.

Turn captions on (`captions` command, position `center`), keep content in rows 1 to 8 of the social frame, and run `check --platform tiktok`.

## Pacing and sound

- Average scene 1.8 to 3.2 s; text holds at least 1.2 s; no scene over 5 s.
- Transitions that suit it: whip-pan, push, flash, glitch. A visual change every two to three seconds. Captions on every second of speech. The progress bar earns watch time on longer shorts.
- Voiceover: **always**. Spoken delivery keeps the pace and makes captions meaningful. Fast, close, energetic.
- Music: `playful`, energy `steady`, 110 to 130 bpm. Sound effects: `rich`. Captions: on.
- Styles: `neo-brutalist`, `playful-cartoon`, `y2k-chrome`, `retro-synthwave`. High contrast, bold type and loud color. Captions must be readable on a phone in sunlight.

## Hooks

The hook has 1.5 seconds.

- **The surprising claim**: "Your videos are too slow." A statement the viewer wants to disprove or confirm.
- **The question**: "Why do your videos flop?" Opens a loop the viewer closes by watching.
- **The POV**: "POV: you finally fixed your intros." Puts the viewer inside a situation in four words.
- **The countdown**: "3 mistakes ruining your reach." Promises a finish line, so they stay to see all three.

## The script

Formula: **Hook, three points, payoff, loop**. About 4 to 12 words per scene.

1. Open on the hook, no intro
2. Give points in the order of surprise
3. Prove one with a number
4. Pay off the hook
5. End so the replay starts mid thought

## Assets

Needed: The point of the short in one sentence. Helpful: Handle for the follow card; Brand color; A phone screenshot as B-roll.

## Common mistakes

- An intro or a logo before the hook
- Content inside the platform's button and caption zones
- Captions smaller than 40 pixels on a 1080 wide frame
- A slow first second
- Calls to action before the payoff
- Cards that stay longer than four seconds

## Before you call it done

- [ ] Is the hook readable on frame one?
- [ ] Is everything inside the safe zone for TikTok, Reels and Shorts (`check --platform`)?
- [ ] Is there a change of picture every 2 to 3 seconds?
- [ ] Do the captions match the voice word for word?
- [ ] Does the last card lead into the first?

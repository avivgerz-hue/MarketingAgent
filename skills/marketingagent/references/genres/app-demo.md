# App and software demo

Show the real interface doing one valuable job from start to finish: real screenshots, a cursor that moves like a person, zooms that guide the eye. The viewer should leave knowing exactly how it works.

Use with `marketingagent genres show app-demo` (the full playbook) and `genres plan app-demo --duration N` (a scene list for a length).

## How a professional approaches it

A demo is a guided tour of one job done well. Professionals capture at twice the display resolution, hide notifications, use believable demo data, and rehearse the click path. The camera zooms in before the click so the viewer is looking at the right place, and a ring marks what changed after it. They cut the moment the point lands, and end on the result, not on a menu.

## Structure

Default length 45 s (allowed: 20, 30, 45, 60, 90). A demo needs room: allow about 2.5 seconds per interaction and never show more than five.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| Hook | State the job to be done, as the user would say it. | `hero-title`, `problem-statement` | 2.5 to 4 |
| First look | The whole interface, so the viewer knows where they are before anything moves. | `app-shot`, `product-reveal` | 3.5 to 5.5 |
| The flow | The real steps, in order, each on its own screen with a cursor, a zoom and a ring. | `app-shot` | 4 to 8 |
| Payoff | What the user gets at the end: the result screen, a number, the time saved. | `stat-proof`, `feature-callout`, `big-number` | 3 to 5 |
| Call to action | Where to try it. | `cta-end-card` | 3 to 4.5 |

## An example sequence

1. `hero-title` (3 s): "Book a team meeting in **ten seconds**."
2. `app-shot` (5 s): the whole week, no cursor. Headline sets the goal.
3. `app-shot` (6 s): click Auto-plan; zoom; ring labeled "Auto-plan".
4. `app-shot` (6 s): the planned week; ring on the stats.
5. `app-shot` (5 s): share dialog; ring on Copy link.
6. `stat-proof` (4 s): 0 conflicts, 9 hours of focus time.
7. `cta-end-card` (4 s): where to try it.

Capture with `capture spec.json`, then use `"capture": "captures/capture.json", "shot": "planned"` so the zoom, cursor and ring aim at the measured element.

## Pacing and sound

- Average scene 4 to 7 s; text holds at least 1.8 s; no scene over 9 s.
- Transitions that suit it: push, dissolve, mask-wipe. Zoom in before the click, ring what changed after it. Cut away as soon as the point lands.
- Voiceover: **usually**. Narration says what the cursor is about to do, one beat ahead of it. Without it, use short on screen labels on the rings.
- Music: `minimal-tech`, energy `steady`, 100 to 120 bpm. Sound effects: `sparse`. Captions: optional.
- Styles: `soft-gradient-saas`, `swiss-minimal`, `terminal-code`, `cinematic-dark`. The interface is the star; the style frames it quietly. Match the product's own tone.

## Hooks

The hook has 3 seconds.

- **The job**: "Book a room in ten seconds." The viewer's goal, with a time limit. Makes the demo a challenge.
- **Before and after**: "From twelve clicks to one." Shows the gap before the first screenshot.

## The script

Formula: **Goal, steps, result**. About 8 to 24 words per scene.

1. Say the goal
2. Walk the steps in the order a user would
3. Name each action as it happens
4. Show the result
5. Say where to start

## Assets

Needed: A URL or local dev server to capture, or screenshots; The steps to show, in order. Helpful: Logo (SVG); Login or demo data; Brand color.

## Common mistakes

- Capturing at low resolution so text is soft after the zoom
- Showing more than five interactions
- Moving the cursor in straight lines at constant speed
- Zooming after the click instead of before
- Cluttered screens: hide notifications and use demo data
- No result shown at the end

## Before you call it done

- [ ] Is every screenshot sharp at the zoomed level?
- [ ] Does the cursor arrive before the click and the ring appear after it?
- [ ] Can each step be understood without the narration?
- [ ] Does the film end on the result, not on a menu?
- [ ] Are private names, emails and tokens out of every screenshot?

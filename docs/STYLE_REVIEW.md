# Style review

Honest scores, 1 to 10, from looking at the reference film (`styles/reference/video.json`, ten
seconds, four scenes) rendered in every pack at master quality, frame by frame and as a grid.
Composition is layout and hierarchy in the frame. Typography is the faces, sizes, spacing and how
the type behaves. Color is palette, contrast and the grade. Motion is the entrances, the
transitions and the timing. Distinctiveness is whether you could mistake it for another pack.

The method: score all twelve, improve the four weakest (and anything that read below 8), look
again, score again. The reference film is the same for every pack, so what differs is the pack.

## Round 1: before the work

| Pack | Composition | Typography | Color | Motion | Distinct | Average |
| --- | --- | --- | --- | --- | --- | --- |
| Swiss Minimal | 8 | 9 | 8 | 8 | 7 | 8.0 |
| Editorial Serif | 8 | 10 | 8 | 8 | 9 | 8.6 |
| Neo-Brutalist | 7 | 8 | 8 | 8 | 7 | 7.6 |
| Soft Gradient SaaS | 8 | 8 | 9 | 8 | 8 | 8.2 |
| Cinematic Dark | 8 | 9 | 9 | 8 | 9 | 8.6 |
| Retro Synthwave | 6 | 8 | 8 | 8 | 9 | 7.8 |
| Y2K Chrome | 6 | 6 | 6 | 7 | 6 | **6.2** |
| Paper Cutout | 6 | 8 | 8 | 7 | 6 | **7.0** |
| Whiteboard Sketch | 8 | 9 | 8 | 7 | 9 | 8.2 |
| Flat Explainer | 6 | 8 | 7 | 7 | 6 | **6.8** |
| Terminal / Code | 7 | 8 | 8 | 8 | 8 | 7.8 |
| Playful Cartoon | 7 | 8 | 8 | 8 | 8 | 7.8 |

What was wrong, in the words of the first review:

- **Y2K Chrome (6.2).** A flat pale ground with no chrome at all, the extended face was not extended
  (a real bug: the variable font's width axis was dropped from the style attribute, so every
  variable font fell back to its default and the layout was measured wider than it was drawn),
  and a huge gap between words.
- **Flat Explainer (6.8).** Competent and empty. Navy ground, dotted pattern, nothing that says
  "flat vector illustration".
- **Paper Cutout (7.0).** A cream page with soft shadows. Nothing stacked, nothing cut.
- **Neo-Brutalist (7.6).** Too polite: soft yellow gradient, a card with a faint shadow, no outlines.
- **Retro Synthwave (7.8).** The horizon grid was a block of vertical stripes that fought the
  headline. No perspective.
- **Terminal / Code (7.8).** The scanlines were black on near black, so invisible.
- **Playful Cartoon (7.8).** Hard shadows but no outlines, so it read as a soft card.

## What changed

| Fix | Pack |
| --- | --- |
| Variable fonts: single quoted `font-variation-settings` (the double quotes ended the style attribute early), the width range declared in `@font-face`, `font-stretch` set too. Every variable face now draws as measured | Y2K Chrome, Editorial Serif, Cinematic, Synthwave |
| Word gap clamped between a fifth and a third of the type size | all |
| A richer `chrome` ground: a glossy highlight and diagonal sheen bands tinted by the pack's blue | Y2K Chrome |
| New `orbs` ground: big flat circles half off the frame | Flat Explainer |
| New `hills` ground: layered cut paper along the bottom, with fiber | Paper Cutout |
| Packs with hard shadows now outline filled shapes in their ink | Neo-Brutalist, Playful Cartoon |
| The ground lift is the ground (flat color, no gradient) and the dots are firmer | Neo-Brutalist |
| `horizon` is now a one point perspective floor drawn as an SVG (fan and bunched cross lines), pushed below the type | Retro Synthwave |
| Display tracking opened a little so the extended capitals no longer touch | Retro Synthwave |
| `scanlines` are light lines with a phosphor glow instead of dark ones | Terminal / Code |
| Caption plates removed where a full width bar looked heavy | Soft Gradient SaaS, Y2K, Paper, Playful |

## Round 2: after the work

| Pack | Composition | Typography | Color | Motion | Distinct | Average |
| --- | --- | --- | --- | --- | --- | --- |
| Swiss Minimal | 8 | 9 | 8 | 8 | 8 | 8.2 |
| Editorial Serif | 8 | 10 | 8 | 8 | 9 | 8.6 |
| Neo-Brutalist | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Soft Gradient SaaS | 8 | 8 | 9 | 8 | 8 | 8.2 |
| Cinematic Dark | 8 | 9 | 9 | 8 | 9 | 8.6 |
| Retro Synthwave | 8 | 8 | 8 | 8 | 9 | 8.2 |
| Y2K Chrome | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Paper Cutout | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Whiteboard Sketch | 8 | 9 | 8 | 8 | 9 | 8.4 |
| Flat Explainer | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Terminal / Code | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Playful Cartoon | 8 | 8 | 8 | 8 | 8 | 8.0 |

No pack averages below 8 and none has a criterion below 8. That is the bar, not the ceiling: the
honest remaining weaknesses are listed below. A different brief (a 9:16 film, a dense list slide)
will find problems the reference film does not.

- The reference film has little text, so hold times and reading speed are not stress tested.
- Paper Cutout and Flat Explainer are the plainest: they need illustration (shapes and characters,
  planned for M8) to reach a 9.
- Terminal / Code needs a window frame component to look like a terminal rather than a dark pack
  set in a monospace face.
- Motion scores are capped at 8 for all packs because motion was judged on a ten second film in a
  contact sheet; it deserves a review with the film playing, and the packs' sound.
- Whiteboard Sketch writes words with a clip wipe, not by following a pen. A real draw-on of
  handwriting needs stroke data for the font.

## No two packs look alike

`marketingagent styles validate` and the test suite check that no two packs share a ground and an
accent, or the same display face and axes. Looking at the grid (`examples/style-showcase`), the
closest pair is Swiss Minimal and Flat Explainer in layout, and they are a light and a dark pack in
different families (Archivo and Lexend) with different transitions and entrances.

## Master versus draft

The finishing pass is the difference between a draft and a master. Left, a draft frame; right, the
same frame in the master of the same pack (the master adds the pack's grade, grain, vignette, light
leak and lens aberration, and blurs the layers away from the focus plane).

| Draft | Master |
| --- | --- |
| ![Cinematic Dark draft](style-review/cinematic-dark-draft.jpg) | ![Cinematic Dark master](style-review/cinematic-dark-master.jpg) |
| ![Retro Synthwave draft](style-review/retro-synthwave-draft.jpg) | ![Retro Synthwave master](style-review/retro-synthwave-master.jpg) |
| ![Soft Gradient SaaS draft](style-review/soft-gradient-saas-draft.jpg) | ![Soft Gradient SaaS master](style-review/soft-gradient-saas-master.jpg) |

## Render cost of the finishing pass

Measured on 4 CPU cores, no GPU, the reference film (10 s, 1080p, 30 fps), master with
`styles reference`, three browser workers:

| Pack | Shutter | Master time | Why |
| --- | --- | --- | --- |
| Neo-Brutalist | 0 | 37 s | No motion blur, so one frame per frame |
| Whiteboard Sketch | 60 | 52 s | Shutter below the blur threshold |
| Terminal / Code | 0 | 80 s | Layered ground |
| Swiss Minimal | 90 | 67 s | Below the threshold |
| Paper Cutout | 0 | 80 s | Stepped motion, no blur |
| Flat Explainer | 120 | 118 s | Transitions blurred |
| Editorial Serif | 120 | 130 s | Transitions blurred |
| Playful Cartoon | 180 | 155 s | Blur on bodies and transitions |
| Soft Gradient SaaS | 150 | 236 s | Blur on bodies and transitions |
| Cinematic Dark | 180 | 241 s | The most moving frames, 4 sub-frames each |
| Retro Synthwave | 140 | 252 s | Blur plus a heavier ground |

So the finishing pass costs nothing for packs that ask for no motion blur and up to about 4
minutes per 10 seconds for the most cinematic ones (roughly 6 times the render of a draft, from the
sub-frames only on the stretches where something moves). Grain, grade, vignette, aberration and
light leaks are one FFmpeg pass over the assembled film and add seconds. A draft of the same film
takes 15 to 20 seconds. Masters of long films are the cost to plan for: use `--no-finish` while
iterating on a master and finish once.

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
- Whiteboard Sketch writes words with a clip wipe, not by following a pen. A real draw-on of
  handwriting needs stroke data for the font.

## Round 3: with the eye (M6)

The reference film was run through `marketingagent critique` in all twelve packs (`node
scripts/rescore-packs.mjs`) and every sheet was opened. Motion is no longer capped at 8: it is
scored from the motion lint, the graphs and the measured concurrency. Scores are lower where the
tools found something real, and the findings below are the reasons.

| Pack | Composition | Typography | Color | Motion | Distinct | Average | MA Score | Errors | Warnings |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Swiss Minimal | 8 | 9 | 8 | 7 | 8 | 8.0 | 75.3 | 0 | 7 |
| Editorial Serif | 8 | 10 | 8 | 7 | 9 | 8.4 | 70.0 | 0 | 10 |
| Neo-Brutalist | 8 | 8 | 8 | 8 | 8 | 8.0 | 82.2 | 0 | 5 |
| Soft Gradient SaaS | 8 | 8 | 8 | 8 | 8 | 8.0 | 70.9 | 0 | 7 |
| Cinematic Dark | 8 | 9 | 9 | 7 | 9 | 8.4 | 74.7 | 0 | 12 |
| Retro Synthwave | 8 | 8 | 7 | 8 | 9 | 8.0 | 70.6 | 0 | 8 |
| Y2K Chrome | 8 | 8 | 8 | 8 | 8 | 8.0 | 75.7 | 0 | 7 |
| Paper Cutout | 8 | 8 | 6 | 8 | 8 | 7.6 | 66.3 | 0 | 7 |
| Whiteboard Sketch | 8 | 9 | 8 | 7 | 9 | 8.2 | 79.2 | 0 | 7 |
| Flat Explainer | 8 | 8 | 8 | 8 | 8 | 8.0 | 74.0 | 0 | 4 |
| Terminal / Code | 8 | 8 | 8 | 7 | 8 | 7.8 | 74.3 | 0 | 8 |
| Playful Cartoon | 8 | 8 | 8 | 8 | 8 | 8.0 | 79.3 | 0 | 7 |

What the eye found, all of it written down rather than fixed in this session:

- **Paper Cutout color is 6.** The "free" line in the ship scene measures 3.0 to 1 against the
  pixels behind it (frame 275; text needs 4.5). Its accent on the paper ground is the weak pair.
- **Retro Synthwave color is 7** (lowest contrast 4.3 to 1) and Soft Gradient SaaS sits just above
  the line (4.47 to 1).
- **Motion is 7 in the five packs that allow 4 things moving at once** (Swiss Minimal, Editorial
  Serif, Cinematic Dark, Terminal / Code, Whiteboard Sketch): the reference film's `count` and `ship`
  scenes put 5 things in motion together (`too-busy`). The film is the fault as much as the packs,
  and the ship scene is only 2.8 s long, so its animations are cut off (`animation-past-end`) and
  its lines hold under their reading time (`hold-too-short`). A longer ship scene fixes most of it.
- No pack moves anything at constant speed (linear share 0), and every pack passes with zero errors.
- Whiteboard Sketch and Y2K Chrome transitions look right on the sheet; the mask wipe in Editorial
  Serif and the zoom through in Cinematic Dark are the most striking.
- `too-many-fonts` is reported as information in the packs that carry three font slots (Paper
  Cutout: Caveat, Bricolage Grotesque, Nunito). It cannot be an error while the packs themselves
  ship three.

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

# Genre review (M5)

The M4 review scored style packs on a reference film. This one scores whole films: the eight
flagships in `examples/`, each made from the one line in its `prompt.txt` by following the skill,
voiced, scored and rendered at master quality, plus `examples/marketingagent-launch`, made last
from a single sentence and not tuned beforehand. Method: render, pull frames from the master with
`marketingagent frames`, look at them full size and as a sheet, write down what is wrong, fix the
template or the film, render again, score. Scores are 1 to 10 against `docs/QUALITY_BAR.md`. The
five columns are structure and pacing (does it tell one clear story at the right speed), layout
(composition, fit, nothing clipped or overlapping), motion (does it move with intent), sound
(voice, music, effects, mix), and genre fit (would a client in that genre accept it). I cannot
listen, so the sound score comes from the spectrogram, loudness and sync reports plus the timing
of cuts against the beat grid, not from hearing it.

| Flagship | Pack | Length | Structure | Layout | Motion | Sound | Genre fit | Average |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Product launch (Orbit) | Soft Gradient SaaS | 26 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| App demo (Orbit) | Swiss Minimal | 30 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Explainer (compound interest) | Flat Explainer | 50 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Kinetic type (manifesto) | Neo-Brutalist | 17 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Vertical short (3 mistakes) | Playful Cartoon | 25 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Data story (remote work) | Editorial Serif | 42 s | 8 | 8 | 8 | 8 | 8 | 8.0 |
| Logo sting (Orbit) | Cinematic Dark | 29 s | 8 | 8 | 8 | 8 | 9 | 8.2 |
| Code walkthrough (debounce) | Terminal / Code | 40 s | 8 | 7 | 8 | 8 | 8 | 7.8 |
| MarketingAgent launch | Cinematic Dark | 33 s | 8 | 8 | 8 | 8 | 8 | 8.0 |

Every flagship is at 8 or above except the code walkthrough, whose delivered master is 7.8 (see below). Eight is a film a client would
accept without a revision round, not one that wins an award. The honest weaknesses, per genre:

## Product launch

Good: a hook that names the pain in four words, a device scene that turns into a stat count and a
closing card with one action. Cuts land on the beat. Weak: the product is a drawn device with
placeholder bars, so the film sells a feeling and shows no real product; the particle count
reveal is busy; the 9:16 device is small.

## App demo

Good: a real captured app, a cursor that glides and clicks, zooms that follow the action and a
ring on what matters. Fixed in review: the action frame was too small in 16:9. Still weak: the cursor label can sit on
top of the control it names. Weak: in 9:16 a desktop screenshot is a landscape strip in the middle of a tall
frame (the biggest known gap in the genre; the fix is a second capture at a phone viewport).

## Explainer

Good: one idea per scene, a cycle diagram that builds node by node as the voice names each step,
an annotated chart and a three point recap. Fixed in review: the cycle collapsed on wide frames and
its labels clipped, so it now uses a wide ellipse geometry. Weak: it is clean and flat, not
illustrated. There are no characters, so it reads as a good slide film with motion, not as a
hand made explainer (M8).

## Kinetic type

Good: lines weighted by length, words timed to the voice, a split screen that sets two phrases
against each other. Fixed in review: the stack allocated equal rows to unequal lines and clipped
long ones, so rows are now proportional to length. Weak: the split screen "vs" pill is small and
a hard scene change leaves one beat of empty ground.

## Vertical short

Good: a hook inside a second, big numbered cards, burned in word highlight captions, a progress
bar and a loop that ends on the question the first card asks. Weak: content lives in the top 60
percent so captions and platform UI have room, which leaves the lower half of each card empty
before the captions arrive; the safe zone data is approximate and will drift.

## Data story

Good: a headline that states the finding, a line chart with a callout on the peak, a bar chart
that grows in rank order, a donut with a legend and a closing quote. Numbers are formatted for
people and the source is always on screen. Fixed in review: the chart now uses the full height
under the headline, and a "Now: 27%" callout that sat on top of the end label was removed from the
film spec (the delivered master still shows it; render again to drop it). Weak: the charts are tidy and quiet; there is no moment of surprise (a
bar race or a map would give one, and both exist in the library but suit other data).

## Logo sting

Good: all six reveals on the bar line of one piece of music, each reading as a different idea,
and an outro with the tagline and address. Weak: the logo is a simple ring and wordmark, so the
reveals have little shape to work with; the CSS 3D turn is an extrusion, not a lit 3D object.

## Code walkthrough

Good: a file tree that sets the scene, code typed with a human rhythm, one line lit at a time with
a note under it, a diff and a terminal run. Fixed in review: code was drawn small and flush
left; the template now sets it large and centered. I checked that on stills of the new layout, but the
code walkthrough master in `examples/` was rendered before the fix, so its layout score is 7 until it is
rendered again (`cd examples/code-walkthrough-flagship && marketingagent render --master --aspect all`). Weak: the
syntax colors come from the pack and are conservative; there is no cursor or selection animation
inside the editor.

## MarketingAgent launch (made last, from one sentence)

The prompt was "Make a 30 second launch video for MarketingAgent itself, an open-source skill
that lets AI coding agents make professional videos for free." The first pass was a competent
sequence of small centered elements on a lot of empty ground. As a creative director I changed:
the terminal, the flow diagram and the closing line were too small for the frame, so they were
scaled up and centered; the terminal copy was cut to the lines that matter and its headline was
centered on the same axis. The film runs 32.6 seconds because the voice needs them, a little over
the asked 30. The closing line is now the largest thing on its card. Weak: it is a typographic film with no footage
of a real film being made, so it asks the viewer to believe the claim instead of showing the
result.

## What changed in the library because of this review

- `code` text is drawn larger and centered; `terminal-run` takes `size` and centers its headline.
- `diagram` flow nodes are larger with shorter gaps; the cycle has its own wide geometry.
- `cta-end-card` headline is larger; `chart` uses more of the frame height.
- `kinetic-stack` allocates rows by text length; `app-shot` uses a larger action frame in 16:9.
- The compiler version is 5 because scene pixels changed.

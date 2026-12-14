# Animation

Every layer can have `in` (hidden to shown), `out` (shown to hidden) and `during` (a list of
ambient or emphasis moves). Each is `{ "preset": ..., ...parameters }`. Everything is a pure
function of time, so a frame is the same however you get to it.

```json
"in":  { "preset": "rise", "unit": "words", "at": 0.25, "duration": 0.7, "stagger": 0.07 },
"out": { "preset": "rise", "unit": "words", "at": { "fromEnd": 0.5 }, "duration": 0.4 },
"during": [{ "preset": "push-in", "at": 0, "duration": 3.4, "scale": 1.04 }]
```

## Presets

| Preset | In | Out | Notes |
| --- | --- | --- | --- |
| `rise` | Units travel in through an invisible line | Travel out the same way | `direction` is the way they move (default up). Masked on text. The workhorse of kinetic type. |
| `drop` | Like rise, entering from above with a small overshoot | Leaves downward | Default direction down, ease `backOut`. |
| `slide` | Moves in from `distance` (share of its own size, default 0.12) with a short fade | Reverse | For blocks, shapes, images. |
| `pop` | Scales up from nothing with a spring | Scales away | `overshoot` (default from the style), `scale` for the starting size, `rotate`. |
| `wipe` | A hard edge reveals it | The edge continues and removes it | `direction` right by default. Works on anything. |
| `grow` | Scales along one axis from the near edge | Shrinks back | For rules and bars. `direction` right by default. |
| `draw` | A stroke draws on | Undraws | Shapes and icons with a stroke. |
| `count` | A number counts up while its line rises | not supported | Text must contain `{n}` once. Needs `count`. |
| `drift` | during: a slow move | | `to: { x, y }` as shares of the layer's size. Constant speed on purpose. |
| `push-in` | during: a slow scale up | | `scale` (default 1.04). Constant speed on purpose. |
| `bump` | during: a quick scale pulse | | `scale` (default 1.08). Use on a beat or a hit. |
| `tween` | during: any change | | `to: { x, y, scale, rotate, color }`. |
| `auto` | The style pack's own entrance (or exit) for this layer's role | Its own exit | Change the style and the same `video.json` moves differently. Any other field you add on the animation wins over the pack's. See `styles.md`. |
| `animate` | One of 44 kinetic typography animators, chosen with `animator` | most of them | See "Kinetic typography animators" below. |
| `idle` | during: a small seeded drift that keeps a held object alive | | `amplitude` in pixels. Added for you in the packs that want it. |
| `morph` | A magic move, set by the compiler | | Do not write it by hand. |
| `reshape` | during: a shape turns into another path | | `path` is the new path data in a 0 to 100 box. |
| `liquid` | during: a blob breathes | | Shape kind `blob`. `amplitude` sets how much. |
| `shape-reveal` | Uncovered through a circle, ellipse, diamond or star | The reverse | `shape`, and `to: { x, y }` for where it opens from. |
| `pen` | Written at a steady pen speed: a text layer line by line, a shape or icon stroke by stroke, with a lift between strokes | Fades | The `hand` layer follows the same schedule, so the ink is always where the tip is. `duration` is the time to write the whole layer. |
| `reveal` | A clip opens along `direction` while the unit settles a little | Closes the other way | Mask reveal. Clean on lines and words, `direction` right by default. |
| `punch` | Slams in from `scale` (default 1.5) with a quick fade and a spring | Shrinks away | Scale punch for big statements. |
| `blur` | Sharpens from a blur of `blur` pixels (default 24, at a 1080 short side) while fading up | Blurs away | Focus pull. Slow and cinematic. |
| `type` | Units appear one after another, no easing, no fade | Disappear | Typewriter. Set `unit: chars` and a `stagger` of 0.02 to 0.04. |
| `swap` | Each list item rises into the same place, the one before leaves upward | Rises away | Word swap. Use a `list` with `stack: true` and `stagger` as the time each item stays. |
| `axis` | during, or in: a variable font animates between two axis settings | Reverse | `axes: { from: { wght: 200 }, to: { wght: 800 } }`. Layout is measured at the font's own settings, so start narrower. |
| `highlight` | during: units change color one by one | | `unit: words`, `times` (when each unit lights up, in seconds), `to: { color }`, optional `scale`. This is how captions follow the voice. |
| `fade` | An opacity change. In a `during` list with `enter: true` it starts at `scale` (default 0) and ends at `to.opacity` (default 1) | Fades out | Dims code lines (`to: { opacity: 0.3 }`) and brings labels in after bars. |
| `assemble` | Pieces fly in from where the markup says (logo pieces, particles) and settle | Fly back out | Logo marks. The pieces carry their own start offsets, set from the seed. |
| `glitch` | Seeded slices and shifts flicker, then settle | Flickers away | Logo and title glitch. The same seed always glitches the same way. |
| `turn` | A turn about the vertical axis out of edge-on | Turns away | The 3D turn of a logo. A CSS 3D turn, not a WebGL scene. |
| `race` | Bars place themselves by rank from keyframes and count their values | not supported | For `chart` kind `race`. `duration` is the whole race. |
| `track` | Keyframed motion computed by a component (a cursor, zoom, rings) | not supported | For `device` layers: `unit: items`, `duration` the length of the longest track. `app-shot` sets it for you. |

Nothing fades in alone. Text, shapes and blocks move through a mask, a clip, a scale or a slide.

## Parameters

| Parameter | Meaning |
| --- | --- |
| `at` | When it starts, inside the scene. Seconds, a marker, or `{ "fromEnd": s }`. `in` defaults to 0, `out` to the end of the scene minus its duration. |
| `duration` | Seconds. Defaults from the style: `in` 0.7 to 0.8, `out` about 0.4. |
| `ease` | A name from the table below. Defaults: `in` out, `out` in, `during` inOut. |
| `unit` | What moves: `block`, `lines`, `words`, `chars` (text), `items` (lists). Default: lines for text, items for lists. |
| `stagger` | Seconds between units. Default from the style, per unit (chars 0.025, words 0.07, lines 0.09, items 0.09). |
| `from` | Where the stagger starts: `start`, `end`, `center`. |
| `direction` | `left`, `right`, `up`, `down`: the way the thing travels. |
| `distance` | How far a `slide` travels, as a share of its own size. |
| `mask` | Whether text units travel through a clip. Default true for `rise` and `drop`. |
| `overshoot` | Spring overshoot, 0 to 0.6, for `pop`, `drop`, `bump`. |
| `scale`, `rotate`, `to` | Preset specific values. |
| `times` | For `highlight`: one start time per unit. |
| `blur` | For the `blur` preset: starting radius in pixels at a 1080 short side. |
| `axes` | For `axis`: `{ from, to }`, each a map of four letter axis tags to numbers. Both ends list the same axes. |
| `count` | `{ "from": 0, "to": 92, "decimals": 0, "prefix": "", "suffix": "%", "separator": true }`. |

An `in` and an `out` that clip text must use the same `unit`. The exit may not start before the
entrance, including its stagger, has finished: `check` reports `animation-overlap`.

## Easings

| Name | Use |
| --- | --- |
| `out` | The default entrance. Fast start, long soft landing. |
| `standard` | General movement. |
| `outSoft`, `outQuart`, `outCubic` | Gentler entrances. |
| `outExpo` | Sharp reveals. |
| `in`, `inExpo` | Leaving. The default exit. |
| `inOut`, `inOutQuart` | Between two resting positions. |
| `backOut` | A small overshoot. One per scene at most. |
| `spring`, `springSoft`, `springBouncy` | Playful. Rare. |
| `stepped` | Stop motion: eight held poses with a settling spacing. For paper and craft looks. |
| `drift` | Constant speed, for continuous motion only (push-in, drift). |

There is no `linear` and the linter rejects the word.

## Kinetic typography recipes

- **Big statement:** `title` with `scale` 1.2 to 1.6, `in` rise by `words`, stagger 0.07.
- **Letters landing:** `in` `drop` by `chars`, stagger 0.03, `overshoot` 0.1.
- **Emphasis on a hit:** a `bump` in `during` with `at` `{ "hit": "drop" }`.
- **A line that draws:** a `shape` of kind `line`, `in` `grow` direction right.
- **A number:** text `{n}` with `in` `count`.
- **Alive but calm:** a `push-in` of 1.03 to 1.05 over the whole scene, or a scene `camera`.

## Camera

`camera.moves` entries have `at`, `duration`, `to` (`x`, `y`, `zoom`, `rotate`), optional `ease`
and `focus` (`{ x, y }` as shares of the frame to zoom and rotate around, default the middle).
Unspecified values hold where the previous move left them. Keep moves small: 2 to 6 percent zoom.

## Units for composite layers, and animating one part at a time

Composite components (device, chart, code, diagram, logo) expose parts that an animation can move:

| Unit | What it is |
| --- | --- |
| `items` | The main parts: a chart's bars, a diagram's steps, a code block's lines, a logo's pieces, a device's tracks |
| `paths` | Strokes to draw: chart lines and donut slices, diagram connectors, a logo's outline |
| `labels` | Text that should arrive after the thing it labels: value labels, legends, a donut's centre |
| `notes` | Callouts and annotations, and a logo's tagline |
| `lines`, `words`, `chars` | Text parts. In `code` the characters are typed one by one |

`only: [2, 3]` moves just those units, by index. `enter: true` in a `during` list plays the
animation hidden to shown like an entrance, which is how one layer's parts arrive at different
moments: a diagram step on the word that names it, a chart callout on its cue.

```json
"during": [
  { "preset": "pop",  "unit": "items",  "only": [1], "enter": true, "at": { "word": 14 } },
  { "preset": "draw", "unit": "paths",  "only": [0], "enter": true, "at": { "word": 14, "offset": -0.3 } },
  { "preset": "fade", "unit": "labels", "enter": true, "scale": 0, "to": { "opacity": 1 }, "at": 2.4 }
]
```

`check` says `no-units` when an animation names a unit the component does not have.

## Principles of animation (M7)

Every style pack has a **motion vector**: `energy`, `bounce`, `precision`, `weight`, `rhythm`, each 0 to 1
(`styles show <pack>` prints it). Everything below is derived from it, so one scene moves twelve
different ways. `critique` writes the numbers it used into `motion.json` (`personality`).

| Principle | What it does | Where it comes from |
| --- | --- | --- |
| Overshoot and settle | Springs with a stiffness and damping per pack | `bounce` sets the overshoot, `energy` the settle time |
| Anticipation | An entrance pulls back first (`slide`, `pop`, `drop`) | `anticipate` on the animation, or the pack's default |
| Follow through and overlapping action | A layer with `parent` enters later than its parent and leaves earlier | `weight` sets the lag, the choreographer applies it |
| Secondary motion | A small seeded idle drift on held shapes, icons, images and devices | `precision`: off in precise packs (Swiss, Terminal), on in loose ones |
| Arcs | A slide swings out and back instead of a straight line | `arc` on the animation, or the pack's default for slides |
| Squash and stretch | Stretch along the way it moves, squash as it lands | `squash`, only in the bouncy packs by default |
| Drag | Leans back against its speed | `drag` |
| Handheld | Seeded camera shake | `camera.handheld`; the Cinematic Dark pack shakes by default |

Authors can set `anticipate`, `arc`, `squash`, `drag` and `amplitude` on any animation. The linter
reports `long-straight-move` (a straight move over 30 percent of the frame width in a pack that arcs)
and `exit-slower-than-entrance`.

## The choreographer

A layer whose `in` has no `at` is placed for you, in `motion.json` under `choreography` with the
reason for every decision:

- **Order.** `hero-first` enters the focal layer, then its support in reading order. `build-up` enters the
  support first and the hero last. First and last scenes are hero first; in explainer, data story, app
  demo and code scenes the middle ones build up. Override with `scene.choreography.order`
  (`hero-first`, `build-up`, `off`).
- **Rhythm.** The gap comes from the pack's `rhythm`. Each entrance lands on the first spoken word of its
  own text, or on the nearest beat.
- **Direction.** Slides, wipes, reveals and grows arrive from the side the layer is anchored to in the
  12 by 12 grid. Across a directional cut (push, cover, reveal, wipe, whip pan) things keep travelling
  the way the cut goes.
- **Exits.** In reverse order, each at 65 percent of its entrance, the last ending with the scene
  (`choreography.exit`: `reverse`, `together`, `off`). An exit never starts before its entrance ends.

An `in` with an explicit `at` is never moved by the order, rhythm and direction rules. Templates set
theirs, so they are unchanged. Lead and follow (below) is the one exception.

## Pack techniques (R1)

Three things a senior motion designer does without being asked. Each pack sets them in `motion.json`
under `techniques`; you get them for free, and `motion.json` of a film lists what was applied under
`choreography.techniques`.

| Technique | What it does | Pack field | Checked by |
| --- | --- | --- | --- |
| Lead and follow | Two hero elements (a display or headline line, a big picture) that start their entrances within 0.1 s of each other: the smaller one waits `follow` seconds after the bigger one starts, so the eye follows both. It moves authored starts too; turn it off for one scene with `"choreography": { "follow": false }` | `follow` (0.2 s for snappy packs, 0.35 s for calm ones) | `focal-conflict` |
| Emphasis beat | Once a line has landed, its `**accent**` words (one to three of them) swell to `accentBeat` and settle, a beat later, so the eye lands on the word the line is about | `accentBeat` (1 is off: swiss, terminal, editorial, cinematic) | `accent-overload` warns when an accent covers more than three words, or three or more that are half the line |
| Text protection | A soft glow in the pack color that contrasts with the text, behind every text layer, for packs whose grounds are busy | `protection` (y2k-chrome 0.7, retro-synthwave 0.55, soft-gradient-saas 0.25, others 0) | `text-over-media` warns when text sits over an image, device or 3D scene with no plate under it in a pack without protection; `low-contrast` measures the pixels |

Still strips of each, before and after, are in `docs/r1/`.

## Continuity across cuts

Give a layer a `key`. Then:

- `{"type": "magic-move"}` between two scenes: layers with the same key are one object. It travels on a
  layer of its own above both scenes, from its place in the old scene to its place in the new one, blending
  position, size, color and corner radius, and hands over on the last frame of the transition. Both
  originals are hidden meanwhile. Keys must match in kind (`magic-shape-mismatch`); different words warn
  (`magic-text-differs`); no shared key warns (`magic-key-missing`).
- `{"type": "zoom-into", "key": "hero"}`: the old scene dives into that layer, the new one settles out of it.
- `{"type": "carry", "key": "bar"}`: a keyed shape crosses the frame and the new scene is revealed up to its centre.

These transitions are never reported as off style. Camera `handheld`, `whip` (directional blur on fast
moves) and `focus` (a focus pull between depths) are in the scene `camera`; layers at other `depth`
values follow the camera by different amounts (multiplane parallax).

## Kinetic typography animators

`{"preset": "animate", "animator": "scramble"}` plays one of 44 text animators on characters, words or
lines. The pack decides the duration, the stagger and the spring, and `marketingagent animators list|show <id>`
prints each with its unit, slots, seeding and an example. The reading time model is per animator
(`readyAt` in `motion.json`): a typewriter can be read while it types, a scramble only at the end.

Strips below were rendered in Soft Gradient SaaS at draft quality, six frames from 0.1 s to 2.1 s.

### cascade

![cascade](animators/cascade.png)

### typewriter

![typewriter](animators/typewriter.png)

### scramble

![scramble](animators/scramble.png)

### split-flap

![split-flap](animators/split-flap.png)

### mask-rise

![mask-rise](animators/mask-rise.png)

### blur-in

![blur-in](animators/blur-in.png)

### tracking-expand

![tracking-expand](animators/tracking-expand.png)

### tracking-contract

![tracking-contract](animators/tracking-contract.png)

### weight-morph

![weight-morph](animators/weight-morph.png)

### baseline-wave

![baseline-wave](animators/baseline-wave.png)

### highlight-sweep

![highlight-sweep](animators/highlight-sweep.png)

### underline-draw

![underline-draw](animators/underline-draw.png)

### strike-through

![strike-through](animators/strike-through.png)

### word-carousel

![word-carousel](animators/word-carousel.png)

### counter-roll

![counter-roll](animators/counter-roll.png)

### scale-punch

![scale-punch](animators/scale-punch.png)

### outline-to-fill

![outline-to-fill](animators/outline-to-fill.png)

### stacked-repeat

![stacked-repeat](animators/stacked-repeat.png)

### letter-drop

![letter-drop](animators/letter-drop.png)

### pop-in

![pop-in](animators/pop-in.png)

### flip-in

![flip-in](animators/flip-in.png)

### spin-in

![spin-in](animators/spin-in.png)

### zoom-settle

![zoom-settle](animators/zoom-settle.png)

### fade-up

![fade-up](animators/fade-up.png)

### slide-in

![slide-in](animators/slide-in.png)

### elastic

![elastic](animators/elastic.png)

### wobble

![wobble](animators/wobble.png)

### jitter

![jitter](animators/jitter.png)

### rgb-split

![rgb-split](animators/rgb-split.png)

### neon-flicker

![neon-flicker](animators/neon-flicker.png)

### shimmer

![shimmer](animators/shimmer.png)

### color-wave

![color-wave](animators/color-wave.png)

### curtain

![curtain](animators/curtain.png)

### rotate-3d

![rotate-3d](animators/rotate-3d.png)

### unfold

![unfold](animators/unfold.png)

### word-drop

![word-drop](animators/word-drop.png)

### skew-slide

![skew-slide](animators/skew-slide.png)

### gravity-fall

![gravity-fall](animators/gravity-fall.png)

### dissolve-out

![dissolve-out](animators/dissolve-out.png)

### random-fade

![random-fade](animators/random-fade.png)

### wave-reveal

![wave-reveal](animators/wave-reveal.png)

### ripple-scale

![ripple-scale](animators/ripple-scale.png)

### orbit-in

![orbit-in](animators/orbit-in.png)

### type-on-path

![type-on-path](animators/type-on-path.png)

### stand

![stand](animators/stand.png)

### wave

![wave](animators/wave.png)

### point

![point](animators/point.png)

### walk

![walk](animators/walk.png)

### run

![run](animators/run.png)

### sit

![sit](animators/sit.png)

### celebrate

![celebrate](animators/celebrate.png)

### think

![think](animators/think.png)

### present

![present](animators/present.png)

### carry

![carry](animators/carry.png)

### type

![type](animators/type.png)

### shrug

![shrug](animators/shrug.png)

### tech

![tech](animators/tech.png)

### office

![office](animators/office.png)

### money

![money](animators/money.png)

### health

![health](animators/health.png)

### travel

![travel](animators/travel.png)

### food

![food](animators/food.png)

### education

![education](animators/education.png)

### nature

![nature](animators/nature.png)

## Shapes that morph, liquid and reveal

- `reshape` (a `during` animation on a shape of kind `path`): `{"preset": "reshape", "path": "M..."}` turns the shape
  into any other path. Both are resampled to equal arc length, wound the same way and turned to line up, so there is
  no twisting. Several subpaths pair by size.
- Shape kind `blob` (`seed`, `points`, `irregularity`) and the `liquid` preset make a blob that breathes.
- `shape-reveal` with `shape` circle, ellipse, diamond or star uncovers a layer through that shape.
- `luma-dissolve` is a true luminance matte now: a seeded cloud of grey, thresholded with a soft edge.

## Long scenes keep unfolding (R1)

A scene that is long (more than about five seconds) must keep showing something. Templates do this for you:
feature callouts, big numbers, code diffs, hero titles, problem statements, trailer lines and the last punched word
give their subject a small beat (a bump or swell) every 2.4 s through the scene (`holdBeats` in the template kit).
Builds (diagrams, icon grids, punched words, code focus steps) spread over the scene instead of finishing early, and
a punched word gets its reading time from its word count. Consequences for you:

- Give a scene the length its words need (about 0.6 s a word, counted twice). A comparison with 10 words wants 8 s;
  cut the words before you stretch the scene.
- A beat marked `hold: true` in a genre playbook (a logo, a trailer title) may stay still on purpose; the planner will
  stretch it. Any other capped beat stretches at most the genre's dead air allowance plus 4.5 s.
- Accent, second accent and muted text is mixed toward the pack ink until it reaches 6.2 to 1 on the pack's grounds
  (4.6 to 1 for accented words), so a label on a soft gradient stays readable. You do not set this.

## Breath, tidy exits and eased camera (R2)

Three techniques a pack applies without being asked, under `craft` in its `motion.json`.

- **Breath** (`craft.breath`, 1 to 1.12): once everything in a scene has landed, the lead headline swells a few percent every
  two seconds, so a held scene is not a frozen picture. Swiss minimal, neo brutalist, terminal code and whiteboard sketch
  breathe; packs with a camera drift do not. It is quiet on purpose: it does not count as new activity, so `dead-air` still
  asks for more content or a shorter scene.
- **Tidy exits** (`craft.tidyExits`): an exit that would start before its entrance has finished is moved to just after it.
- **Eased camera** (`craft.easeCamera`): a fast camera move at constant speed is eased in and out.

Turn breath off for one scene with `"choreography": { "order": "off" }`.

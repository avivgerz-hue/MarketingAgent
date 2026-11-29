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

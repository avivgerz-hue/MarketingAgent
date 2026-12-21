# Components

A layer is `{ "id", "component", "props", "layout", "in", "out", "during" }`. Ids are lowercase
letters, digits and dashes, unique within the scene.

## Type roles

Text takes a `role`. Sizes are pixels at a 1080 pixel short side and scale with the canvas.
Every style pack sets its own sizes, fonts, tracking and case for the six roles (display runs
from 124 px in `terminal-code` to 290 px in `cinematic-dark`), and a per aspect scale on top.
Values below are `swiss-minimal`.

| Role | Size | Use |
| --- | --- | --- |
| `display` | 200 | The big statement. Tight tracking. Balanced lines. |
| `headline` | 118 | A strong line. |
| `subhead` | 62 | Supporting statement. List items by default. |
| `body` | 40 | Sentences. The default for `text`. |
| `label` | 28 | Small uppercase tracked captions, counters, credits. |
| `caption` | 34 | Short notes. |

No role is below 28 px, which is the smallest size that stays legible on a phone.

## text and title

```json
{ "id": "headline", "component": "title", "props": { "text": "Make it **move**.", "scale": 1.3, "fit": "shrink" } }
```

`title` is `text` whose role defaults to `display`. `text` defaults to `body`.

| Prop | Meaning |
| --- | --- |
| `text` | Required. `**double asterisks**` mark emphasis. `\n` is a hard line break. `{n}` is a counter. |
| `role` | See above. |
| `color`, `emphasis` | Color tokens or 6 digit hex. Emphasis defaults to `accent`. |
| `weight` | A bundled weight of the style's font. |
| `font` | Which of the pack's three font slots: `display`, `text` or `accent`. Default: the role's own. |
| `case` | `none` or `upper`. |
| `align` | `left`, `center`, `right`. |
| `tracking`, `leading` | Letter spacing in em, line height multiple. |
| `maxLines` | A limit. Exceeding it is an error. |
| `balance` | Even out line lengths. On by default for display and headline. |
| `fit` | `shrink` lowers the size until the text fits its box and warns. `fill` does the same without the warning: give it a large `scale` and it takes the biggest size that fits. |
| `path` | SVG path data in a 0 to 100 box (capital M, L, Q, C). Sets the text along the curve, one character at a time, each turned to follow it. `align` places it along the path, `fit` shrinks it to the path's length. |
| `scale` | Multiplies the role's size. 1.2 to 1.6 for big kinetic type. |

Characters must exist in the bundled fonts (Latin). Ligatures are off so letters can animate.
The type engine tightens tracking as type gets large, keeps a minimum gap between words, hangs
opening quotes in the margin where the pack asks, and evens out a lone last word.

## list

`{ "items": ["First", "Second **third**"], "marker": "number", "role": "subhead", "gap": 0.45 }`.
Markers: `none`, `dot`, `dash`, `number` (01, 02). `stack: true` puts every item in the same place, for the `swap` preset. Animate by `items`, or by `lines`, `words`,
`chars`. `maxLines` applies per item.

## shape

`{ "kind": "rect" | "ellipse" | "line" | "path", "fill": token, "stroke": token, "strokeWidth": px, "radius": 0 to 1, "d": "...", "opacity": 0 to 1, "depth": "flat" | "soft" | "hard" | "glow" }`

A shape fills its grid box. `radius`, the default stroke width of an outlined shape and `depth` (shadow, hard offset shadow, glow) come from the pack when you leave them out. A `line` runs along the longer side of its box and sits on the edge
chosen by `valign` (horizontal) or `align` (vertical). `radius` is a share of the shorter side (1
makes a pill). A `path` needs `d`, SVG path data in a 0 to 100 box, fitted into the layer. All
shapes can use the `draw`, `grow`, `wipe`, `pop` and `slide` presets.

## icon

`{ "name": "arrow-right", "color": "ink", "strokeWidth": 2 }`. A Lucide icon, square, fitted and
anchored inside its box. Animate with `draw`, `pop`, `rise`, `wipe`. Names:

arrow-down, arrow-left, arrow-right, arrow-up, arrow-up-right, award, bell, bookmark, calendar, camera, chart-bar, check, circle-check, clock, cloud, code, cpu, credit-card, database, dollar-sign, download, eye, film, flag, gift, git-branch, globe, heart, house, image, infinity, layers, layout-dashboard, lightbulb, link, lock, mail, map-pin, megaphone, message-circle, mic, minus, monitor, moon, mouse-pointer-click, package, pause, pen-tool, pencil, phone, play, plus, rocket, scissors, search, send, settings, shield-check, shopping-cart, smartphone, square-play, star, sun, target, terminal, thumbs-up, timer, trending-up, type, upload, user, users, video, x, zap.

## depth on any layer

Every layer takes `depth` from -1 (far) to 1 (near), default 0. A layer at another depth follows more
or less of the camera move (parallax, by the pack's `camera.parallax`), and in master renders it is
blurred by the pack's `finish.depthOfField`. Put decoration at -0.5 or 0.5 and keep text at 0.

## image

`{ "src": "assets/photo.png", "fit": "cover" | "contain", "radius": 0.1, "position": "center 30%" }`.
The file lives inside the project folder. Paths that leave it are refused. A missing file is a
`missing-asset` error.

## clip

`{ "dir": "assets/clips/hook", "count": 64, "fps": 30, "aspect": 1.7778, "window": true, "zooms": [...], "fit": "cover" | "contain", "radius": 0.1, "position": "center" }`.
Real footage: a folder of numbered JPEG frames (`0001.jpg`, `0002.jpg`, ...) that plays by time, so it is
deterministic and works in drafts and masters. Make the folder with `marketingagent clip <video> --out assets/clips/name`;
it prints the layer to paste. Playback is stop motion at `fps` (30 is smooth), sound is not carried (use the
voice and music chain), and the last frame holds, so give the scene at least `count / fps` seconds.

| Prop | What it does |
| --- | --- |
| `aspect` | Width over height of the footage. The footage is fitted inside the box exactly. `clip` fills it in |
| `window` | A plain app window around the footage: title bar, rounded corners, shadow |
| `zooms` | Camera moves into the footage: `{ "t", "x", "y", "w", "h", "duration" }`, the region in shares of the frame, `t` in seconds. `clip --auto-zoom` writes them; edit or add your own |

On a 9:16 film, a wide recording with `aspect` and `zooms` turns its window square and the camera follows
the action across the picture, so the text in it stays readable. Give it a box about as tall as it is wide
(`"at": { "9:16": { "box": { "col": 2, "span": 10, "row": 5, "rows": 7 } } }`).

A clip holds at most 600 frames (20 s at 30 fps). Layers of footage may overlap (full bleed behind a
scrim) with `"layout": { "overlap": true, "frame": "full" }`. The motion critic counts a clip as moving for
as long as it is on screen.

## social

The formats people already stop for, drawn in the pack's own type and color with no real app's look.
`{ "kind": "chat" | "notifications" | "search" | "comment", ... }`:

| kind | props |
| --- | --- |
| `chat` | `contact`, `messages`: up to 8 of `{ "from": "them" \| "me", "text" }` |
| `notifications` | up to 6 of `{ "app", "title", "text", "icon", "time" }` |
| `search` | `query` (typed letter by letter, `typeAt`, `typeSpeed`), up to 4 `suggestions` |
| `comment` | `comment`, `author` |

Each message, card and suggestion is an item: bring them in with `{ "preset": "pop", "unit": "items", "index": n }`.
The stack shrinks to fit its box. What it says is an illustration you write or words the user gave you,
never put in a real person's or company's mouth. The templates `chat-story`, `notification-pile`,
`search-hook`, `comment-reply` and `reaction-shot` use it.

## background

`{ "kind": "pack" | "solid" | "duotone", "color": token, "to": token, "grain": 0 to 0.3, "vignette": 0 to 1 }`.
`pack` (the default) draws the style pack's own ground: its lift color and its pattern (grid, dots,
paper, scanlines, halftone, sunburst, stripes, mesh, blueprint, horizon, chrome, orbs, hills), with a soft
vignette and fine grain that stops dark gradients banding. `duotone` blends two close tones. Keep them in one hue family. Put it first in
every scene. It is never moved by the camera.

## Composite components

Six components are built of many parts. Templates use them for you; write them by hand when a
scene needs something a template does not do. Each exposes units (see `animation.md`) so presets
can move its parts one at a time.

### device

A laptop, phone, tablet or browser window drawn in code, with no brand's design. It shows your
screenshot, or a generic interface from the pack's own colors.

```json
{ "id": "device", "component": "device", "props": { "kind": "browser", "src": "captures/week.png", "url": "app.orbit.com",
  "zooms":  [{ "t": 1.2, "x": 0.6, "y": 0.1, "w": 0.35, "h": 0.2 }],
  "cursor": [{ "t": 1.8, "x": 0.8, "y": 0.14, "click": true }],
  "rings":  [{ "t": 2.1, "x": 0.8, "y": 0.14, "w": 0.1, "h": 0.07, "label": "Auto-plan" }],
  "screens": [{ "t": 2.0, "src": "captures/planned.png" }] },
  "in": { "preset": "track", "unit": "items", "duration": 8 } }
```

`zooms`, `cursor`, `rings` and `screens` take positions as shares of the screenshot and times in
seconds after the `track` animation starts. The cursor glides along a slight arc with an ease
like a hand, clicks press it down and send out a ripple. The `app-shot` template builds all of
this from a list of targets.

### chart

`bar`, `hbar`, `line`, `area`, `donut`, `race` and `map`, typeset with proper axes, formatted
numbers (`format`: number, percent, currency, compact; 1.2M, 48.2K, 12%), one highlighted mark and
callouts. Data comes inline (`data`) or from a `.csv` or `.json` file (`src`). `label` names the
category field and `value` the number field or fields (a race takes one field per period; a map
takes country names in English). Units: `items` (marks), `paths` (lines and slices), `labels`
(value labels, legend), `notes` (callouts).

```json
{ "id": "chart", "component": "chart", "props": { "kind": "hbar", "src": "data/industry.csv", "value": "share",
  "format": "percent", "top": 6, "highlight": ["Technology"], "title": "Remote share by industry" } }
```

### code

Highlighted code in an `editor` or `terminal` window. Highlighting is Shiki at compile time using
the pack's own colors (16 languages: ts, js, tsx, jsx, python, bash, json, css, html, rust, go,
yaml, sql, markdown, toml, diff). `add` and `remove` mark diff lines, `dim` starts lines
dimmed. Every line is an `item`, every character a `char` (for typing). The font is JetBrains Mono,
which does not count toward the three typeface limit. The code shrinks to fit and `check` reports
`code-small` below 22 px and an error below 15 px: show fewer or shorter lines instead.

### math

`{ "component": "math", "props": { "tex": "E = mc^2", "display": true } }`. Typeset by KaTeX with
its own fonts, in the pack's ink color. Escape backslashes in JSON.

### diagram

`flow`, `cycle`, `timeline`, `stack` and `comparison` of 2 to 8 `nodes` (`label`, optional `note`,
`icon`, `tone`). Nodes are `items` and connectors are `paths`, in reading order: a flow has one
connector fewer than nodes, a cycle as many as nodes (the last closes the loop).

### logo

`{ "style": "stroke|assemble|mask|glitch|turn|particles", "text": "Orbit", "d": "<path data>", "src": "logo.svg", "tagline": "..." }`.
The mark is path data in a 0 to 100 box (capital M, L, Q, C, Z) or an `.svg` file whose paths
become the mark. Units: `items`, `paths`, `lines` (the wordmark), `chars`, `notes` (the tagline)
and, for `particles`, `labels` (the solid logo the particles settle into). The `logo-reveal`
template times each style to land on a downbeat. Never draw someone else's logo: use the files
the user gives you.

### demo

`{ "kind": "browser", "url": "app.example", "viewport": { "width": 1440, "height": 900 }, "screens": [{ "id": "home", "src": "assets/capture/x/screen-00.png" }], "steps": [{ "action": "click", "target": { "x": 0.9, "y": 0.03, "w": 0.07, "h": 0.06 }, "label": "Start a note", "next": "editor" }] }`.
A captured product played as a plan: a cursor on curved paths with human timing, clicks, typing in
the app's own pixels, scrolls, an auto zoom camera and callouts. `action` is `click`, `tap`, `hover`,
`type`, `select`, `press`, `scroll`, `wait` or `look`; `target` and `context` are shares of the screen
(0 to 1). `kind` is `browser`, `laptop`, `phone`, `tablet`, `desktop` or `bleed` (the screen alone).
The `demo` template builds all of this from a capture manifest, so write the component by hand only
when the steps come from somewhere else. `marketingagent demo plan` prints the duration the plan needs.

## Seeing every component

`marketingagent components` lists them. `marketingagent components --sheet --pack <id>` renders a gallery of
all of them drawn in that pack (type, devices, charts, cards, callouts, the whole illustration kit, people,
isometric blocks, the shader backgrounds). Look at it before you design in a pack you have not used.

## shape: blob

`{"kind": "blob", "seed": 4, "points": 8, "irregularity": 0.22, "fill": "accent"}` is a soft blob, the same for the same seed. Animate it with
`liquid` (it breathes) or `reshape` (it turns into a path).

## background: shaders

`"props": {"shader": "aurora", "seed": 3, "quality": "medium", "speed": 1, "intensity": 0.8}` draws a procedural
background over the ground: `mesh`, `flow`, `aurora`, `halftone`, `scanlines`, `grain`, `paper`, `particles`. It is
drawn on a small canvas by the CPU from the film clock and the seed, so any frame is reproducible. `quality` is the
fallback level: `high` 960 px wide, `medium` 480, `low` 240 with the cheapest version of each. Use `low` on a weak machine.

## callout

Annotations drawn over what they point at. Give the callout the same `layout.box` as the thing it annotates (with
`"overlap": true`) and place its parts as shares of that box. Kinds: `arrow` (`from`, `to`, `curve`, `label`), `box`,
`circle`, `underline` (`at`, `size`, `label`), `spotlight` (dims everything outside `at` and `size`), `pointer` (a label on a
leader line to `to`), `bracket` (`from` to `to`), `magnifier` (`src`, `zoom`, a lens over an image). Strokes are `paths`:
`{"preset": "draw"}` draws them on. Labels are `notes`.

## illustration

`{"kind": "object", "name": "money/coin"}` picks from 96 objects in eight themes (tech, office, money, health, travel,
food, education, nature; `components list` has the names). `{"kind": "person", "pose": "wave"}` is a geometric person in one of
12 poses (stand, wave, point, walk, run, sit, celebrate, think, present, carry, type, shrug) with `shirt`, `pants`, `skin` and
`hair` colors. `{"kind": "iso", "blocks": [{"x": 0, "y": 0, "w": 2, "d": 2, "h": 1}]}` builds an isometric scene from boxes.
Everything is drawn from colors by role, so the pack restyles it: flat fills, a hard outline with a shadow (Neo-Brutalist,
Playful Cartoon), paper cutouts (Paper Cutout), a wobbly seeded sketch (Whiteboard Sketch) or lines only (Swiss, Terminal).
The look is `shape.illustration` in the pack's tokens.

## card

Marketing blocks, drawn in the pack's card language, with parts you can bring in one by one (`unit: "items"`):
`quote` (**the user's real words only, never invent a quote**; `quote`, `author`, `role`), `pricing` (`plan`, `price`, `period`,
`features`, `highlight`), `features` (`items` with `title`, `text`, `icon`; `grid`), `stats` (`stats` with `value`, `label`),
`badge` (`text`, `icon`), `cta` (`headline`, `button`, `url`), `table` (`columns`, `rows`, `highlight`), `stepper` (`steps`, `active`).

## device, more

`kind` also takes `desktop` (an app window with a title) and `terminal` (a dark window with prompt lines, `screen: "terminal"`).
Pieces that arrive on a clock, in seconds after the layer starts:

- `toasts: [{ "t": 1, "title": "Food is at 80 percent", "text": "$62 left." }]` slide in from the top, hold, and leave.
- `modals: [{ "t": 3, "title": "Set a limit", "button": "Save" }]` slide up over a dimmed screen and stay.
- `scroll: [{ "t": 2, "to": 1, "duration": 1 }]` scrolls a tall screenshot up by `to` screen heights.

## chart, more

`kind: "stacked"` stacks the `value` fields of each row (a total sits above every bar). `kind: "ring"` is a progress ring for one row:
`value` is the number, `max` (default 100) fills the ring, `label` is the caption; `{"preset": "draw"}` draws it on. Every chart is
checked for readability: `chart-colors` (more than 7), `chart-label-small` and `chart-label-collision` (category names wider than their slot; use `hbar` or fewer).

## icon, morph

`{"name": "check", "morphable": true}` draws the whole icon as one path. `"during": [{"preset": "reshape", "icon": "x", "at": 1, "duration": 0.6}]`
turns it into another icon.

## scene3d

A real 3D scene (Three.js, bundled, rendered by Chrome's software GL, so it needs no GPU). Use it for extruded
titles and logos, product shapes, a lit set with a mirror floor and a moving camera. It is a layer like any
other: lay it out with a frame (usually `full`), and put 2D text on top of it.

- `objects` (1 to 24): `text` (extruded type from the pack's fonts, `text`, `size`, `depth`, `bevel`, `font`, `tracking`),
  `logo` (SVG path data `d` in a 0 to 100 box, extruded), `box`, `slab`, `sphere`, `cylinder`, `cone`, `torus`,
  `capsule`, `phone`, `dust` (a seeded cloud of motes, `count`, `spread`). Each has `position`, `rotation` (degrees),
  `scale`, `spin`, `float`, `material` (`chrome`, `gold`, `copper`, `brushed`, `plastic`, `matte`, `glass`,
  `emissive` with `glow`, `screen`), `color`, an entrance `in` (`rise`, `drop`, `scale`, `fade`, `spin`, `slide`),
  an `out`, and `sweep: [seconds]` for a bar of light crossing the surface.
- `environment`: `studio`, `noir`, `neon`, `sunset` or `daylight`. It sets the generated reflection map and the
  light rig; there are no image files and no network.
- `camera`: `fov`, `from`, `to`, `shake` (seeded handheld, world units) and `moves` (up to 12): `dolly`, `orbit`,
  `crane`, `truck`, `pan`, `zoom`, `roll`, each with `at`, `duration`, `ease` (`smooth`, `in`, `out`, `inout`;
  the camera takes its own list, not the layer eases) and its `distance`, `degrees` or `fov`.
- `floor` (`mirror` or `matte`, `reflection`, `y`), `fog`, `exposure`, `background` (default transparent: the
  pack's ground shows).
- `quality`: `low` (480 px wide, no shadows or reflection map), `medium` (960, both), `high` (up to 1920).
  Default `medium`; masters use `high`. Measure on the machine: `render --draft` first.
- The picture is a pure function of time and `seed`: the same film renders the same frames. `pnpm check:determinism-3d`
  proves it in the repository.
- Check the rest of the film as usual. `critique` counts a 3D scene as motion from the first frame. Never use it
  for a flat poster: a 2D layer is cheaper and sharper.

## character

One of six original characters built from SVG parts on a skeleton: `mo`, `juno`, `pip`, `otto`, `ada`, `bix`
(run `templates show comedy-two-shot` for a working pair). Every style pack
restyles them: skin, clothes and line come from the pack's palette and stroke.

- `character` (required), `expression` and `pose` to start with, `flip` to face left, `idle` (breathing and seeded
  blinks, on by default) and `seed`.
- `actions` (up to 64, `at` in seconds from the scene start): a `pose` (`idle`, `relaxed`, `tall`, `arms-crossed`, `hands-on-hips`, `point-out`, `point-up`, `wave-a`, `wave-b`,
  `shrug-up`, `shrug-down`, `facepalm`, `thumbs-up`, `think-chin` and more: 20 or more, the full list is in the schema), a `gesture` (`point`, `wave`,
  `shrug`, `facepalm`, `thumbs-up`, `think`, `cheer`, `recoil`), an `expression` (`neutral`, `happy`, `sad`, `angry`,
  `surprised`, `smug`, `worried`, `thinking`), a `walk` (`to`, `seconds`) or a `look` `[x, y]` in -1 to 1.
- `speaks`: the speaker id of a voice line. The mouth follows that speaker's phonemes from the voice step
  (`markers.speech`), leading the sound by about 0.06 s, holding each shape for two frames at least. Without the
  voice step the mouth stays shut and `check` warns `no-speech`.
- Poses never break joints: a test measures limb lengths in every pose.

## hand

A hand holding a marker or pen that follows the pen tip of other layers. `follows` lists the layer ids to draw,
in order; each of those layers needs an `in` animation with preset `pen`. `tool` (`marker` or `pen`), `color`,
`skin`, `sleeve`, `scale`, `wobble` (seeded shake in pixels), `rest` (where it waits, off the corner by default).
Without a `pen` layer to follow, `check` reports `hand-no-pen`.

## party

Seeded particles for celebrations: `kind` is `confetti` (falls), `balloons` (rises) or `sparkles` (twinkles);
`count`, `colors` (default: the pack's accents), `size`, `burst` (seconds over which pieces are released), `seed`.
They are pure functions of time, wrap around, and sit behind or above text without blocking it.

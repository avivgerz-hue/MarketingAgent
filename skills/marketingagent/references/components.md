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

## background

`{ "kind": "pack" | "solid" | "duotone", "color": token, "to": token, "grain": 0 to 0.3, "vignette": 0 to 1 }`.
`pack` (the default) draws the style pack's own ground: its lift color and its pattern (grid, dots,
paper, scanlines, halftone, sunburst, stripes, mesh, blueprint, horizon, chrome, orbs, hills), with a soft
vignette and fine grain that stops dark gradients banding. `duotone` blends two close tones. Keep them in one hue family. Put it first in
every scene. It is never moved by the camera.

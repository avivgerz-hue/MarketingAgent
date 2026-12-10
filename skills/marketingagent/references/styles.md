# Style packs

A style pack is a complete look: palette, fonts, type scale, grid, shape language, ground pattern,
motion, transitions, finishing, caption style and a sound set. Twelve ship with the tool. Each is
a folder `styles/<id>/` with `tokens.json`, `motion.json`, `audio.json`, `caption.json`, a
`grade.cube` color table and a `README.md` that holds the design study behind it. You choose a
pack with `"style": { "pack": "<id>" }` and change nothing else to change the whole feel of the
film, as long as the animations say `"preset": "auto"` and the transitions say `"type": "auto"`.

`motion.json` also carries `techniques` (R1): `follow` (lead and follow, seconds), `accentBeat`
(the emphasis beat's scale, 1 for none) and `protection` (text protection glow, 0 for none). See
`animation.md`, "Pack techniques". A pack that leaves them out gets none of them.

## Choose by looking

Never pick a style from a name. Show the user the brief in four candidates first:

```bash
marketingagent styles list
marketingagent preview --styles swiss-minimal,editorial-serif,neo-brutalist,cinematic-dark --scene hook
marketingagent preview --styles retro-synthwave,y2k-chrome --motion 3        # also a grid video of the motion
marketingagent preview --mix "type:editorial-serif,color:neo-brutalist,motion:swiss-minimal"
```

`preview` renders the hero frame of the project (the settled frame of `--scene`, default the first
scene, or `--at <seconds>`) once per style and writes one labeled contact sheet to
`renders/style-preview.png`. Open it. `--master` renders the frames with the finishing pass.
A mix is one more tile. Ask the user which one, then set `style.pack` (and `style.mix` if they liked a mix).

## The twelve

| Pack | Mode | Display + text | For | Transitions it allows |
| --- | --- | --- | --- | --- |
| `swiss-minimal` | light | Archivo + Inter | Product facts, numbers, trust | push, wipe, split-open, blinds, cover |
| `editorial-serif` | light | Fraunces + Source Serif 4 | Brand stories, premium, slow | dissolve, mask-wipe, match-cut, dip, luma-dissolve |
| `neo-brutalist` | light | Space Grotesk + Space Mono | Indie products, creators, loud | cover, push, wipe, flash, blinds |
| `soft-gradient-saas` | light | Plus Jakarta Sans | SaaS tours, onboarding (warm, not purple) | mask-wipe, zoom-through, light-sweep, dissolve, luma-dissolve |
| `cinematic-dark` | dark | Bebas Neue + Instrument Sans | Teasers, launches with weight | dip, light-sweep, zoom-through, match-cut, dissolve |
| `retro-synthwave` | dark | Unbounded + Lexend | Games, music, tech nostalgia | glitch, light-sweep, whip-pan, flash, zoom-through, iris |
| `y2k-chrome` | light | Archivo (extended) + Lexend | Youth, fashion, playful tech | flip, iris, shape-morph, light-sweep, zoom-through |
| `paper-cutout` | light | Bricolage Grotesque + Nunito | Stories, education, craft, food | paper-reveal, cover, reveal, push, flip |
| `whiteboard-sketch` | light | Caveat + Patrick Hand | Explainers, training | wipe, mask-wipe, ink-reveal, push, dissolve |
| `flat-explainer` | dark | Lexend + Lexend | Explainers with diagrams | push, wipe, iris, shape-morph, cover |
| `terminal-code` | dark | JetBrains Mono + IBM Plex Mono | Developer tools, APIs | glitch, wipe, blinds, luma-dissolve, flash |
| `playful-cartoon` | light | Lilita One + Nunito | Kids, games, light-hearted social | iris, flip, shape-morph, whip-pan, zoom-through, blinds |

`marketingagent styles show <id>` prints the whole pack. `styles validate` checks every pack: schema,
fonts and axes exist, WCAG contrast (ink 7:1, muted 4.5:1, accents 3:1, captions on their plate),
type scale order and a 28 px floor, motion presets and transitions exist, a README with a study,
a grade table. A custom pack has to pass the same.

## What a pack decides

- `auto` animations: `"in": { "preset": "auto", "at": 0.3 }` takes the pack's entrance for the
  layer's role (`display`, `headline`, ..., or `list`, `shape`, `icon`, `image`). Fields you add win.
- `auto` transitions: `"transitionIn": { "type": "auto" }` takes the pack's list in order, with the
  pack's own length. Give every scene a `start` so changing the pack does not change the film's length.
- A scene with no `camera` gets the pack's slow push-in and drift. Layers with `depth` get parallax.
- Captions, the voice (`audio.voice` default), the music mood, tempo and energy, and the sound
  effect set (`clean`, `soft`, `punchy`, `paper`, `digital`, `glitch`, `pen`) come from the pack
  when `video.json` does not set them.
- Type: tracking tightens by itself at display sizes; `fit: "fill"` takes the biggest size that fits.

## Mix and override

`"style": { "pack": "neo-brutalist", "mix": { "type": "editorial-serif" } }` takes the fonts, type
scale and tracking of another pack. `overrides` changes single tokens and must still pass contrast.
Use the preview first: a mix of type and color from different packs often needs its motion from
one of them too.

## Brand colors

```bash
marketingagent brand logo.svg --pack swiss-minimal            # print the mapping and the contrast
marketingagent brand --colors "#ff5a2c,#1f6feb" --apply        # write style.overrides into video.json
```

The strongest brand color becomes `accent`, the second `accent2` (or a partner 150 degrees
around the hue wheel if the logo has one), and the neutrals lean a few percent toward the brand hue.
Lightness is moved, never hue, until each pair passes the same contrast floors as the packs. The
pack's fonts and motion are untouched, so it keeps its character. SVG and any image FFmpeg reads work.

## The finishing pass (master renders)

`render --master` (and `still --master`, `preview --master`) adds, per pack:

| Effect | What it does | Cost |
| --- | --- | --- |
| Motion blur | Sub-frames are rendered where something moves and blended by the pack's shutter angle | 4 sub-frames per frame on moving bodies, 6 on moving transitions. A shutter under 130 degrees means none |
| Depth of field | Layers with `depth` away from 0 are blurred | none |
| Color grade | The pack's own `.cube` table, mixed in by `finish.grade` | small |
| Chromatic aberration, light leaks, vignette, grain | Lens and film texture, seeded so frames repeat exactly | small |

`--no-finish` turns all of it off for a master. Drafts never have it, so judge color, grain and
blur at `--master`. A 10 second film takes about 1.5 to 3 minutes on 4 cores, depending on how much moves.
Parallax and the pack's camera are in drafts too, because they are motion design, not polish.

## Golden references

`marketingagent styles reference [pack]` renders `styles/reference/video.json` (the film the packs are
judged on) to `styles/<pack>/reference.mp4`. Those files are git-ignored. `examples/style-showcase`
is the same film in all twelve packs as one grid video.

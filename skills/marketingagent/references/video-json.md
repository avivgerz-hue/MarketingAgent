# video.json

One file describes the whole film. `marketingagent init` writes a working one. The JSON Schema is
`schemas/video.schema.json` in the repository, for editors that validate as you type.

```jsonc
{
  "schema": 1,
  "meta": { "id": "hello", "title": "Hello", "fps": 30, "aspects": ["16:9", "9:16"], "seed": 1 },
  "style": { "pack": "swiss-minimal", "overrides": { "colors": { "accent": "#0e5a45" } } },
  "markers": { "tempo": { "bpm": 120 }, "hits": { "drop": 4.2 }, "words": [{ "text": "Say", "start": 0.3, "end": 0.6 }] },
  "scenes": [
    {
      "id": "say",
      "duration": 3.4,
      "layers": [
        { "id": "bg", "component": "background", "props": {} },
        {
          "id": "headline", "component": "title",
          "props": { "text": "Say it **clearly**.", "scale": 1.3, "fit": "shrink" },
          "layout": { "box": { "col": 1, "span": 12, "row": 3, "rows": 8 }, "valign": "center" },
          "in": { "preset": "rise", "unit": "words", "at": 0.25 }
        }
      ],
      "transitionOut": { "type": "push", "direction": "left", "duration": 0.5 }
    }
  ]
}
```

## meta

| Field | Meaning |
| --- | --- |
| `id` | Lowercase letters, digits and dashes. Names the output files. |
| `fps` | Master frame rate: 30 or 60 are usual. Draft renders always use 15. |
| `aspects` | The shapes the film is delivered in: `16:9`, `9:16`, `1:1`. `render` and `check` use these. |
| `seed` | Every random choice derives from it. Same seed, same frames. |
| `duration` | Optional. It is worked out from the scenes. If you give it, it must match. |
| `poster` | Optional time of the poster frame. Default: the settled end of the last scene. |

## style

`pack` is one of the twelve style packs (see `styles.md`): `swiss-minimal`, `editorial-serif`,
`neo-brutalist`, `soft-gradient-saas`, `cinematic-dark`, `retro-synthwave`, `y2k-chrome`,
`paper-cutout`, `whiteboard-sketch`, `flat-explainer`, `terminal-code`, `playful-cartoon`.
`mix` takes parts of the look from other packs: `{ "type": "editorial-serif", "motion": "swiss-minimal" }`
(parts: `type`, `color`, `motion`, `shape`, `finish`, `audio`, `caption`).
`overrides` changes any token: `colors`, `fonts`, `type` (per role: `size`, `tracking`,
`leading`, `case`, `axes`), `grid` (per aspect), `shape`, `ground`, `motion`, `texture`, `finish`.
Colors are 6 digit hex. Fonts must be bundled (`marketingagent styles list --fonts`). A video uses at
most three families: a pack's display, text and accent faces. `marketingagent brand` writes the
overrides for a logo's colors.

Colors in layers are tokens, not hex, wherever possible: `ground`, `groundLift`, `surface`,
`line`, `ink`, `muted`, `accent`, `accent2`.

## Scenes and time

Every scene has `id`, `layers` and a length: `duration` (seconds, or `{ "beats": 4 }`,
`{ "bars": 2 }`) or `end`. `start` is optional: a scene starts where the previous one ends,
minus the length of the transition between them. Give every scene a `start` and leave out the ends,
and the transitions can change without moving a single scene.

Time can be written four ways wherever a time is allowed:

| Form | Meaning |
| --- | --- |
| `2.5` | Seconds. On a scene it is film time. On a layer animation it is seconds into the scene. |
| `{ "word": 12, "edge": "end", "offset": 0.1 }` | The start (or end) of word 12 in `markers.words`. |
| `{ "beat": 8 }`, `{ "bar": 2 }` | From `markers.tempo` (bpm, optional `offset`, `beatsPerBar` 4) or `markers.beats`. |
| `{ "hit": "drop" }` | A named time in `markers.hits`. |
| `{ "scene": "intro", "edge": "end", "offset": -0.4 }` | Film time only: another scene's start or end. |
| `{ "fromEnd": 1.2 }` | Layer animations only: 1.2 s before the scene ends. |

Times snap to frames. Markers do not come from audio yet: write the times yourself.

## Transitions

On the outgoing scene use `transitionOut`, on the incoming one `transitionIn`. If both exist the
incoming one wins. The two scenes overlap for the length of the transition, so leave `start` out.

| `type` | What it does | `direction` (the way content travels) |
| --- | --- | --- |
| `push` | The old scene is pushed out by the new one | left, right, up, down |
| `wipe` | The new scene is revealed by a moving edge | left, right, up, down |
| `cover` | The new scene slides over the old, which drifts slower beneath | left, right, up, down |
| `reveal` | The old scene slides away to uncover the new, which drifts into place | left, right, up, down |
| `dissolve` | An eased cross blend with a slight scale | not used |
| `match-cut` | Both scenes scale together so the eye reads one object becoming another | not used |
| `mask-wipe` | A soft edged diagonal wipe | left, right, up, down |
| `zoom-through` | The old scene zooms past the camera, the new one arrives from far away | not used |
| `shape-morph` | A pill grows out of the middle and morphs into the whole frame | left, right (shape orientation) |
| `whip-pan` | A fast sideways streak with blur at the cut | left, right, up, down |
| `ink-reveal` | Ink blots bloom and merge into the next scene | not used |
| `paper-reveal` | A torn paper edge sweeps across | left, right, up, down |
| `light-sweep` | A band of light crosses the frame and the scene changes under it | not used |
| `glitch` | Stepped slices of the new scene tear through the old | not used |
| `iris` | A circle opens from the middle | not used |
| `split-open` | The new scene opens from a line through the middle | left, right (vertical or horizontal split) |
| `luma-dissolve` | A halftone matte: dots grow until they merge | not used |
| `blinds` | Slats open | left, right, up, down |
| `flip` | A card flip in 3D | left, right, up, down |
| `dip` | Out to the ground color and back in | not used |
| `flash` | A white flash covers the change | not used |
| `auto` | The next transition in the style pack's own list, in order | decided by the pack |

`duration` is optional (about 0.4 to 0.9 s by type, or the pack's `transitionSec` for `auto`). A scene with no `duration` or `end` runs until the next scene's `start` plus the transition's overlap, so fixed `start` times keep the film's length whatever the transition. Transitions outside the pack's own list work, with the warning `transition-off-style`. `ease` is
optional and defaults to the style's `motion.ease.move`. A scene must be longer than the
transitions at both of its ends together.

No transition means a hard cut. Scenes may not overlap or leave a gap without one.

## Camera

```json
"camera": { "start": { "zoom": 1 }, "moves": [{ "at": 0, "duration": 3, "to": { "zoom": 1.06, "x": 0.01 }, "ease": "drift" }] }
```

`x` and `y` are shares of the canvas width and height, `zoom` a multiplier, `rotate` degrees. It
moves every layer except backgrounds and layers with `"camera": false`. See `animation.md`.
A scene with no `camera` gets the pack's slow push and drift. A layer's `depth` (-1 far to 1 near)
makes it follow more or less of the camera move (parallax), and blurs it in master renders (depth of
field), so give decoration a depth and keep text at 0.

## Audio

`audio.tracks` is accepted and validated, but audio is not rendered yet. A film that lists tracks
renders silent with the warning `audio-not-rendered`.

## Checking

`marketingagent check` explains every problem with the scene, layer and aspect. Schema errors list
the exact path, for example `scenes[1].layers[2].props.role`.

## Audio and captions

```json
"audio": { "voice": { "lines": [...] }, "music": { "mood": "lo-fi" }, "sfx": { "density": "normal" },
           "master": { "target": "social" }, "mix": "audio/mix.wav" },
"captions": { "style": "word-highlight", "position": "lower-third" }
```

All of it is optional, and a film without it is silent. `voice`, `music`, `sfx` and `mix` are
commands that read these settings and write files under `audio/`; the finished mix is put under
every render. `voice` fills `markers.words`; `music` fills `markers.tempo` and moves
`markers.hits` onto beats. Everything about it is in `references/audio.md`.

### Speakers, punchlines and the finish

A voice line is `{ "text": "...", "voice": "af_heart", "speaker": "mo", "punchline": true, "pauseAfter": 0.4 }`
(`speaker` and `punchline` are optional). `markers.speech` is written by the voice step; do not edit it.

The look's finishing effects can be changed per film in `style.overrides.finish`: `grain` (never above the
pack's `grainMax`, an error `grain-over-limit` otherwise), `bloom`, `flare` (an anamorphic streak), `weave` (gate
weave), `aberration`, `leaks`, `vignette`, and `letterbox`, a picture ratio such as `2.39` that draws bars inside
any aspect (text must then stay in the window, rows 2 to 11, or `outside-safe` is an error). Bloom, flare, weave
and the grade are master only; the bars are drawn in every render.

## Templates, progress and platforms

A scene has `layers` or a `template` with `params`, not both. Anything else on the scene
(`start`, `duration`, `camera`, transitions) is yours and wins over the template's.

```json
{ "id": "proof", "start": 14.2, "duration": 4.4, "template": "stat-proof",
  "params": { "value": 3.2, "suffix": "x", "decimals": 1, "label": "faster scheduling", "tone": "accent" },
  "transitionOut": { "type": "mask-wipe", "duration": 0.5 } }
```

`marketingagent templates show <id>` prints the params as JSON Schema with a working example.
A scene with wrong params becomes an empty scene and `check` reports `bad-template-params`
naming the field. Times inside params (`at`, `time`) accept seconds or a marker such as
`{ "word": 12 }`, resolved on the film clock.

`progress` adds a thin bar that fills across the whole film: `"progress": { "position": "safe",
"color": "accent2", "thickness": 10 }` (`safe` is the bottom of the social safe zone on 9:16,
`top` and `bottom` are the frame edges).

`check --platform tiktok|reels|shorts|all` warns (`platform-ui`) about content under that
platform's buttons, header or caption area on 9:16.


## Object transitions

`magic-move`, `zoom-into` and `carry` are built around a layer `key`, not around the style. They are never
reported as off style. See "Continuity across cuts" in `animation.md`. In `transitionOut`:

```json
{ "type": "magic-move", "duration": 0.8 }
{ "type": "zoom-into", "key": "phone" }
{ "type": "carry", "key": "bar", "direction": "right" }
```

A layer's `parent` (another layer's id) makes the choreographer enter it after its parent and leave it before, and a
scene's `choreography` (`order`, `flow`, `exit`) overrides the choreographer.

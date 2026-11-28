# video.json

One file describes the whole film. `marketingagent init` writes a working one. The JSON Schema is
`schemas/video.schema.json` in the repository, for editors that validate as you type.

```jsonc
{
  "schema": 1,
  "meta": { "id": "hello", "title": "Hello", "fps": 30, "aspects": ["16:9", "9:16"], "seed": 1 },
  "style": { "pack": "paper-bold", "overrides": { "colors": { "accent": "#0e5a45" } } },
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

`pack` is `paper-bold` (light, heavy type, vermilion accent) or `editorial-warm` (dark, warm).
`overrides` changes any token: `colors`, `fonts`, `type` (per role: `size`, `tracking`,
`leading`, `case`), `space`, `motion` (`duration`, `ease`, `stagger`, `overshoot`), `texture`.
Colors are 6 digit hex. Fonts must be bundled: Bricolage Grotesque (700, 800), Inter (500, 600).
Use at most two families.

Colors in layers are tokens, not hex, wherever possible: `ground`, `groundLift`, `surface`,
`line`, `ink`, `muted`, `accent`, `accent2`.

## Scenes and time

Every scene has `id`, `layers` and a length: `duration` (seconds, or `{ "beats": 4 }`,
`{ "bars": 2 }`) or `end`. `start` is optional: a scene starts where the previous one ends,
minus the length of the transition between them.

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

`duration` is optional (push 0.6 s, wipe 0.55, cover 0.6, reveal 0.6, dissolve 0.5). `ease` is
optional and defaults to the style's `motion.ease.move`. A scene must be longer than the
transitions at both of its ends together.

No transition means a hard cut. Scenes may not overlap or leave a gap without one.

## Camera

```json
"camera": { "start": { "zoom": 1 }, "moves": [{ "at": 0, "duration": 3, "to": { "zoom": 1.06, "x": 0.01 }, "ease": "drift" }] }
```

`x` and `y` are shares of the canvas width and height, `zoom` a multiplier, `rotate` degrees. It
moves every layer except backgrounds and layers with `"camera": false`. See `animation.md`.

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

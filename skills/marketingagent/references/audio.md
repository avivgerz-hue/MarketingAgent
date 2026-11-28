# Audio: voice, captions, music, sound effects, mix

Everything runs on the user's machine and costs nothing. The voice model is downloaded once
(`marketingagent doctor --install-models`, about 350 MB); after that nothing touches the network.
The tools are a small Python project (`audio/`) that the commands below call for you through `uv`.
You never run Python yourself.

## The order that works

```text
1. Script and settings   edit video.json: audio.voice.lines, audio.music, audio.sfx, captions
2. marketingagent voice       speaks the script, writes audio/voice.wav and markers.words
3. Scenes                     build them around the spoken words (anchors below)
4. marketingagent music       composes music for the exact length of the film, writes markers.tempo
5. marketingagent snap        moves scene cuts onto the nearest beat
6. marketingagent sfx         places sound effects from the film's own animations
7. marketingagent captions    makes SRT, VTT and word timed captions from script and timings
8. marketingagent mix         mixes, ducks the music under the voice, masters, measures
9. marketingagent render      puts the mix under the picture (mp4 gets AAC) and burns in the captions
```

Voice comes first because its word times become the timing grid. Music needs the final length of
the film, so write the scenes before `music`. Run `snap` after `music` and before `sfx`.
Re-run only the steps whose inputs changed: voice lines are cached per line, scenes per scene.

## video.json

```json
"audio": {
  "voice": {
    "voice": "af_heart", "speed": 1.0, "gap": 0.5, "leadIn": 0.4,
    "lexicon": "audio/lexicon.json",
    "lines": [
      { "id": "hook", "text": "Your week is a puzzle.", "pauseAfter": 0.9 },
      { "id": "turn", "text": "Meet Tessera. [pause 0.4] It fits everything in.", "speed": 0.95 }
    ]
  },
  "music": { "mood": "corporate-uplifting", "energy": [[0, 0.2], [8, 0.8], [26, 0.6], [30, 0.3]], "level": 0 },
  "sfx": { "density": "normal" },
  "master": { "target": "social", "duckDb": 10 }
},
"captions": { "style": "word-highlight", "position": "lower-third" }
```

| Field | Meaning |
| --- | --- |
| `voice.provider` | `kokoro` (default, CPU) or `chatterbox` (GPU only, has `emotion` per line) |
| `voice.voice` | An id from `marketingagent voice --list`. Default `af_heart`. Lines may set their own |
| `voice.lines[].text` | Exactly what is said, and exactly what captions show. `[pause 0.5]` adds silence |
| `voice.lines[].pauseAfter` | Silence after the line. Default `gap`. Use it to leave room for a scene change |
| `voice.lines[].at` | Start the line at a fixed film time instead of after the previous one |
| `voice.lexicon` | A JSON file of pronunciations (below) |
| `music.mood` | `corporate-uplifting`, `warm-acoustic`, `cinematic-tension`, `lo-fi`, `synthwave`, `playful`, `minimal-tech`, `emotional-piano` |
| `music.energy` | A preset (`arc`, `steady`, `build`, `peak-early`, `calm`) or `[seconds, 0 to 1]` points. High means more layers and busier patterns |
| `music.bpm`, `key`, `seed` | Optional. Tempo is nudged so whole bars fill the film, so cuts and the ending land on beats |
| `music.src` | Your own music file. It is not generated: its beats are found and written to `markers` |
| `music.level` | dB of the music relative to the voice before ducking. Default 0 |
| `music.provider` | `auto` (GPU model if there is one, else built in), `procedural`, `acestep` |
| `sfx.density` | `off`, `sparse`, `normal` (default), `rich` |
| `master.target` | `social` and `streaming` -14 LUFS, `podcast` -16, `broadcast` -23. All -1 dBTP |
| `captions.style` | `word-highlight` (the spoken word lights up) or `static` |
| `captions.position` | `lower-third`, `center`, `upper` |

## Voice

- `marketingagent voice --list` shows every voice with its accent, gender, a one line character and
  what it suits. `af_heart` is the safe default; `am_michael` is a steady male narrator;
  `bf_emma` and `bm_george` are British. The voices are English; other accents of English only.
- The script is the ground truth. Nothing is ever transcribed. Kokoro's own phoneme durations give
  the word times, which are exact for the audio produced (each phoneme is a 25 ms frame).
- Numbers, years, ordinals, money, percent and acronyms are spoken correctly ("March 4th" says
  "fourth", "$4.99" says "four dollars and ninety nine cents", an unlisted `XYZ` is spelled).
- **Pronunciation.** `voice` lists words it had to guess (`unknownWords`). Fix them in the lexicon
  file: `{ "Tessera": { "ipa": "tˈɛsəɹə" }, "Kubernetes": { "say": "koo ber net ease" } }`.
  `say` respells with ordinary words and is the easy way. `ipa` uses Kokoro's phoneme symbols.
- Pace: `speed` 0.9 to 1.1 reads naturally. Write short sentences. Add `pauseAfter` where the
  picture changes, and `[pause 0.4]` for a beat inside a line.
- Lines are cached by their text, voice, speed and lexicon, so editing one line re-speaks only it.

## Building scenes around the voice

`voice` writes every word to `markers.words`. Anchor animations to words and set scene lengths from
the line times it prints:

```json
"in": { "preset": "rise", "unit": "chars", "at": { "word": 12, "offset": -0.08 } }
```

- Anchor entrances 0.05 to 0.15 s before the word so the picture lands with the sound.
- Give each scene a plain number of seconds, ending in the pause after a line, so `snap` can move
  the cut to a beat. Words anchors inside the scene do not move when the cut moves.
- Do not repeat the spoken sentence as large on screen text if captions are on: show the key word,
  a number, a mark. The caption carries the sentence.
- Keep the caption band free: rows 10 to 12 of the grid on 16:9, rows 9 to 12 inside the `social`
  frame on 9:16. Lay scene content out in rows 1 to 9 (16:9) and 1 to 8 (9:16).
- Hit points: `"markers": { "hits": { "logo": 8.05 } }` and anchor with `{ "hit": "logo" }`.
  `music` moves each hit to the nearest beat, writes the snapped time back, and puts an impact there.

## Captions

`captions` builds them from the script and the word times, per aspect. Rules it enforces: at most
2 lines; about 42 characters per line on 16:9, 32 on 1:1, 24 on 9:16; breaks after commas and at
phrase ends; never one word hanging on its own line; at least 1 s on screen when the next cue
allows; reading speed about 17 characters per second (it warns with `reading-speed` when the voice
is too fast for the words, fix by slowing or trimming the line).

Outputs: `audio/captions.json` (16:9), `audio/captions.9x16.json`, ... and matching `.srt` and `.vtt`.
The JSON has each word's own start and end. `render` burns the JSON in; the SRT and VTT are for
platforms that take a sidecar file. Set `captions.enabled` to false to leave captions out.

## Music

`marketingagent music --list` shows the moods. Pick by the film's feeling, then shape it with
`energy`: a rise into the logo, a plateau under the explanation, a fall into the end card.

- The built in composer plays CC0 recordings (Steinway piano, harp, kalimba, mallets, strings,
  claps, shaker, cajon) and synthesizers we wrote (pads, plucks, basses, drums), with chord
  progressions per mood, a repeating motif, risers and crashes at energy jumps, sidechain pumping in
  electronic moods, convolution reverb, and a final bar that resolves to the tonic.
- `markers.tempo` and the beats go into `video.json`. Anchor to them with `{ "beat": 8 }` and
  `{ "bar": 4 }`, or just run `snap`.
- Another `--seed` gives another arrangement of the same mood and length.
- With a GPU and ACE-Step installed, `--provider auto` generates candidates and keeps the one whose
  loudness and activity best follow the energy curve. **That path is written and unit tested with a
  stand in model, but it has not been run on real hardware yet.**
- Your own track: `"music": { "src": "assets/track.mp3" }` finds its beats; it is mixed as is.

## Sound effects

`sfx` reads the film's own animations: entrances, exits, transitions, counters, long typed text,
icons and named hits. A sound designer's rules apply: each event competes by importance for a small
budget (`density`), effects under the voice are 6 dB quieter and minor ones are dropped, the same
sound never repeats within 0.22 s, and counters tick once per step they take. `marketingagent sfx`
prints what it placed and what it dropped and why. The 15 sounds (`sfx --list`) are whoosh, swish,
pop, click, tick, typing, riser, downlifter, impact, sub-boom, glitch, chime, sparkle, paper and
pen-scratch. They are synthesized from a seed, so they are original and CC0.

## Mix and master

`mix` runs one FFmpeg filter graph: a speech chain on the voice (high pass, gentle compression,
de-esser, presence EQ), the music under it ducked by a real sidechain from the voice, an effects bus
ducked a little, a limiter, then two pass loudness normalization to the target. It measures the
finished file and checks that captions still line up.

Read the printed report. Pass means all of: integrated loudness within 1 LU of target (usually
within 0.2), true peak at or under the limit, no clipped samples, and sync drift under 80 ms. The
files are `audio/mix.wav`, `audio/mix.report.json`, `audio/sync.report.json`.

- "voice sits N dB over the music while speaking": 10 to 16 dB is normal for a voice over.
- "music ducks N dB": the dip while someone speaks; `master.duckDb` sets the target.
- Sync is measured by force aligning the known script against the final mix (PocketSphinx, which
  only locates words, it does not transcribe) and comparing with the clean voice.

## You cannot listen, so look

```bash
marketingagent inspect audio/mix.wav --out review/mix.png
```

It draws a spectrogram over a waveform and prints loudness, true peak, clipped samples and the
spectral balance. Open the picture and check: voice harmonics stand clear of the music bed; no
vertical white spikes (clicks or clipping); the waveform is not a solid block (over compressed) and
not a flat line; energy follows the arrangement; the end fades. Do this for the voice, the music
and the mix, and say what you saw.

## When it does not work

| Symptom | Fix |
| --- | --- |
| `model-missing` | `marketingagent doctor --install-models` (needs a network once) |
| `uv-missing` | Install uv, then `marketingagent doctor --audio` |
| A word sounds wrong | Add it to the lexicon with `say` or `ipa`, run `voice` again |
| `reading-speed` warning | Slow the line (`speed` 0.9), cut words, or lengthen `pauseAfter` |
| Music too busy under speech | Lower `music.level`, or give `energy` a lower plateau where the voice is |
| `mix` not passed on loudness | Run it again; if the film is very dynamic lower `duckDb` or the effect `density` |
| Cuts not on beats | Run `music` then `snap`; scenes anchored by `start` markers or `end` do not move |
| `lines-overlap` | A line with `at` starts before the previous line ends. Remove `at` or add time |
| Chatterbox or ACE-Step unavailable | They need a GPU and `uv pip install chatterbox-tts` or `ace-step`; the CPU path needs neither |

## Not built

Languages other than English; singing voices; voice cloning; stems export from the CLI; per word
emphasis control; time stretching of supplied music; mixing more than one music track.

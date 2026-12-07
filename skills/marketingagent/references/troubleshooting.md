# Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `doctor` says `[fail] Chrome or Chromium` | Install one (see the `fix:` line) or set `CHROME_PATH` to the executable |
| `doctor` says `[fail] FFmpeg` or too old | Install FFmpeg 5 or newer. On Windows open a new terminal after installing so PATH updates |
| `doctor` says Node too old | Install Node 22 or newer. HyperFrames requires it |
| `render` says "Not rendering until lint passes" | Run `marketingagent lint <dir>`, fix every error, use the `fix:` lines |
| Render takes 45 seconds longer than expected, frames static | A scene's ids differ (host, scene root, timeline key), or a timeline was not registered with the literal line. See `composition-format.md` |
| Render is very slow or the machine freezes | Use `--workers 1` and `--quality draft`. Close other apps. `doctor` shows the recommended worker count |
| Text looks like a different font | The `@font-face` file path is wrong. Paths are relative: `assets/fonts/name.woff2` |
| Blocky banding in dark gradients | Normal at `--quality draft`. Render `--quality high` and look again |
| `lint` says `no-network` for a font or script | Vendor the file into `assets/` and reference it by relative path |
| `Two tweens animate "x" on the same element at the same time` | Split the tweens so their time ranges do not overlap |
| Frame at the very end looks wrong | The last frame is at `duration - 1/fps`. Ask for `--at` just before the end, for example 4.9 |
| `check` says `text-overflow` for one aspect | The text does not fit its box in that shape. See "When text does not fit" in `layout.md` |
| `check` says `overlap` | Two layers on screen together cover each other. Give them separate cells with `layout.at`, or let one leave first |
| `check` says `hold-too-short` | The text is not still long enough to read twice. Lengthen the scene, shorten the entrance, or cut words |
| `check` says `animation-overlap` | An exit starts before the entrance, including its stagger, has finished. Move `out.at` later |
| `check` says `contrast_aa_failure` (with `--browser`) | Text is too close in color to what is behind it. Use `ink` or `muted`, or change the pack's colors |
| `render` says "The film has N problems" | It runs `check` first and refuses on errors. Fix them, or run `check` for the full list |
| A transition is "too long for its scenes" | A scene must be longer than the transitions at both its ends together |
| The render is slow on a small machine | `--draft`, `--workers 1`, and keep `--aspect` to one shape while iterating |
| An old render keeps coming back | That is the cache. `--force` renders every scene again |
| `voice` says `model-missing` | `marketingagent doctor --install-models`, once, with a network |
| `voice` lists `unknownWords` | They were guessed. Add them to the lexicon (`say` or `ipa`) and run `voice` again |
| `captions` warns `reading-speed` | The voice is faster than 17 characters per second for that cue. Slow the line or cut words |
| `mix` fails on loudness or sync | Read `audio/mix.report.json` and `audio/sync.report.json`; see `references/audio.md` |
| `snap` keeps a cut where it was | The scene before it has no plain number of seconds, or no beat is within `--tolerance` |
| The render has no sound | `audio/mix.wav` is missing (run `mix`), or `--no-audio` was given |
| `critique` says `off-beat-cut` after `snap` kept a cut | The music was made before the final timing. `retime`, then `music` (it chooses its tempo from the cuts), then `snap`. If one cut still misses, change the scene before it by that many milliseconds |
| `critique` says `shimmer` on text that drifts | The pack's slow camera push moves text by sub pixels. Give the scene `"camera": { "moves": [] }`, or a pan instead of a zoom |
| `critique` says `low-contrast` on small text | Change the scene's `tone`, or drop the small line: the voice and captions carry it |
| `check` says `caption-collision` | A layer sits in the caption band (rows 10 to 12, rows 9 to 12 in the 9:16 social frame). Move it up, shorten the title (over 3 big words often wraps down), or use a template variant that clears the band |
| `render --animatic` failed on an odd width | Fixed in M8 (canvas sizes are even). Update; `--draft` is the fallback |
| The film is not the length the user asked for | `retime --to <seconds>` says what the voice allows; add words, lengthen `pauseAfter`, or use `--hold`. After any change to words or timing run `retime`, `music`, `snap`, `sfx`, `captions`, `mix` again, in that order |
| `concepts --check` says an icon is not valid | `marketingagent icons <word>` searches the names; `references/components.md` has them all |


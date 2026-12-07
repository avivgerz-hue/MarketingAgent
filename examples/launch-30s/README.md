# Tessera launch (30 seconds)

A launch teaser for a fictional calendar app, Tessera ("your week, fitted"). It is the reference
for a voiced, scored, captioned film: a local voice reads the script, music is composed for the
exact length, sound effects come from the animation, and captions are burned in. 16:9 and 9:16.

Everything is in `video.json`. The only extra file is `audio/lexicon.json` (how to say "Tessera").
Renders, generated audio and caches are ignored by git.

```bash
marketingagent doctor --audio --install-models   # the voice model, once
marketingagent voice        # speaks audio.voice.lines, writes markers.words
marketingagent music        # 30 s of music in the corporate-uplifting mood, writes markers.tempo
marketingagent snap         # cuts onto the beat (they already are; this proves it)
marketingagent sfx          # places sounds from the animations
marketingagent captions     # SRT, VTT and word timed JSON for 16:9 and 9:16
marketingagent mix          # mix, master, measure, and check captions still line up
marketingagent inspect audio/mix.wav --out review/mix.png
marketingagent render --master --aspect all
```

How it was built: the six voice lines set the timing. Each scene is a plain number of seconds that
ends in the pause after its line, so every cut lands on a beat of the 120 bpm music; layers anchor
to words (`{ "word": 12 }`) and to the named hit `logo`. Scenes keep the bottom band free for captions.

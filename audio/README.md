# audio

Local voice, captions, music, sound effects and loudness tools for MarketingAgent. Python 3.12,
managed with [uv](https://docs.astral.sh/uv/). This part is optional: the video engine renders
silent videos without it. Agents do not call it directly: the `marketingagent` commands
(`voice`, `captions`, `music`, `snap`, `sfx`, `mix`, `inspect`) write a JSON request and run
`python -m marketingagent_audio <command> --request file --json`. How to use it from a film:
`skills/marketingagent/references/audio.md`.

| Module | What it does |
| --- | --- |
| `voice/` | Voice catalog, lexicon, text to phonemes (`g2p`, `numbers`, `lts`), the Kokoro provider with exact word timing, the Chatterbox provider (GPU), a mock provider for tests, per line synthesis and cache, PocketSphinx forced alignment |
| `captions.py` | Cues from script and word times: line length, phrase breaks, minimum duration, reading speed; SRT, VTT, JSON |
| `music/` | Theory, 8 moods, the composer, instruments (CC0 samples and synthesizers), beat detection, providers (procedural, ACE-Step) |
| `sfx/` | The 15 sound synthesizer and the placement rules |
| `mix.py`, `verify.py`, `inspect_audio.py` | FFmpeg mix and master, measured report, caption sync check, spectrogram and waveform |
| `samples/` | 206 CC0 instrument recordings (see `manifest.json`, licenses in `LICENSES.md`) |
| `tools/build_samples.py` | Rebuilds the sample pack from two public domain libraries (maintainers only) |

```bash
cd audio
uv sync                                   # creates .venv with Python 3.12
uv run python -m marketingagent_audio doctor --install-models   # the voice model, once (about 350 MB)
uv run pytest                             # 100 tests; the voice model is mocked, so no download is needed
uv run ruff check . && uv run ruff format --check .
```

Rules for this folder: no network calls at run time, deterministic output for a given seed,
models downloaded only by an explicit command and pinned by SHA-256, and every dependency pinned
with `==` and listed in `LICENSES.md`. Do not add `kokoro-onnx`, `phonemizer`, `espeak-ng` or
`num2words`: they are GPL or LGPL (see D35).

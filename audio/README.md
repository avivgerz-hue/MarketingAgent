# audio

Local voice, music, sound effects and loudness tools for MarketingAgent. Python 3.11 or newer,
managed with [uv](https://docs.astral.sh/uv/). This part is optional: the video engine renders
silent videos without it.

Status: skeleton only. Voice (Kokoro), alignment (faster-whisper), music (procedural composer and
ACE-Step) and mixing arrive in milestone M3. See `docs/ROADMAP.md`.

```bash
cd audio
uv sync                                   # creates .venv with Python 3.11 or newer
uv run python -m marketingagent_audio doctor --json
uv run pytest
uv run ruff check . && uv run ruff format --check .
```

Rules for this folder: no network calls at run time, deterministic output for a given seed,
models downloaded only by an explicit command, and every dependency pinned with `==` and listed
in `LICENSES.md`.

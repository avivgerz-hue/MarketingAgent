"""Your own recordings as the voice: one audio file per script line.

Nothing is synthesized. Each line is read from `audio/recorded/<line id>.<ext>` (wav, mp3, m4a,
flac or ogg), recorded with any tool, including a paid service the user runs by hand. The known
script is then force aligned to the recording, exactly as for Chatterbox, so word times, captions,
retime and sound effects work the same as with a synthesized voice.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np

from ..wavio import AudioError, load_audio
from .base import SynthesisRequest, Utterance, VoiceInfo, VoiceProvider

EXTENSIONS = (".wav", ".mp3", ".m4a", ".flac", ".ogg")
VOICE = VoiceInfo(
    "recorded",
    "Recorded",
    "any",
    "any",
    "your own recording of each line",
    "",
    (),
    "recorded",
)


def find_recording(directory: Path, line_id: str) -> Path | None:
    for ext in EXTENSIONS:
        candidate = directory / f"{line_id}{ext}"
        if candidate.exists():
            return candidate
    return None


class RecordedProvider(VoiceProvider):
    name = "recorded"
    sample_rate = 24_000
    native_timing = False

    def __init__(self, files: dict[str, Path]) -> None:
        """`files` maps the spoken text of each line (directives removed) to its recording."""
        self.files = files

    def voices(self) -> list[VoiceInfo]:
        return [VOICE]

    def fingerprint(self) -> str:
        digest = hashlib.sha256()
        for text in sorted(self.files):
            digest.update(text.encode("utf8"))
            digest.update(self.files[text].read_bytes())
        return f"recorded-{digest.hexdigest()[:16]}"

    def synthesize(self, request: SynthesisRequest) -> Utterance:
        path = self.files.get(request.text)
        if path is None:
            raise AudioError(
                f'No recording for the line "{request.text}".',
                "missing-recording",
                "Put one file per line in audio/recorded, named after the line id.",
            )
        audio = load_audio(path, self.sample_rate, channels=1)[:, 0]
        return Utterance(np.asarray(audio, dtype=np.float32), self.sample_rate, None)

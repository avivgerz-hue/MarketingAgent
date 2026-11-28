"""Chatterbox (MIT) as an optional voice provider for machines with a GPU.

It is imported lazily and never required. It speaks plain text rather than phonemes and gives no
timings, so the known script is force aligned afterwards. `emotion` maps to its `exaggeration`
setting: 0.25 is flat and calm, 0.5 is neutral, 0.8 and above is dramatic.
"""

from __future__ import annotations

import numpy as np

from ..wavio import AudioError
from .base import SynthesisRequest, Utterance, VoiceInfo, VoiceProvider

VOICE = VoiceInfo(
    "chatterbox_default",
    "Chatterbox",
    "American",
    "neutral",
    "expressive, with an intensity control per line",
    "",
    ("story", "trailer", "ad"),
    "chatterbox",
)


def gpu_device() -> str | None:
    try:
        import torch
    except ImportError:
        return None
    if torch.cuda.is_available():
        return "cuda"
    mps = getattr(torch.backends, "mps", None)
    if mps is not None and mps.is_available():
        return "mps"
    return None


class ChatterboxProvider(VoiceProvider):
    name = "chatterbox"
    sample_rate = 24_000
    native_timing = False

    def __init__(self) -> None:
        self._model = None

    def voices(self) -> list[VoiceInfo]:
        return [VOICE]

    def _load(self):
        if self._model is not None:
            return self._model
        device = gpu_device()
        if device is None:
            raise AudioError(
                "Chatterbox needs a CUDA or Apple MPS GPU, and none was found.",
                "no-gpu",
                "Use the default kokoro voice, which runs on the CPU.",
            )
        try:
            from chatterbox.tts import ChatterboxTTS
        except ImportError as err:
            raise AudioError(
                "Chatterbox is not installed.",
                "provider-missing",
                "Run: uv pip install chatterbox-tts (inside the audio project).",
            ) from err
        self.sample_rate = 24_000
        self._model = ChatterboxTTS.from_pretrained(device=device)
        self.sample_rate = int(self._model.sr)
        return self._model

    def fingerprint(self) -> str:
        return "chatterbox"

    def synthesize(self, request: SynthesisRequest) -> Utterance:
        model = self._load()
        emotion = 0.5 if request.emotion is None else float(np.clip(request.emotion, 0.0, 1.5))
        wav = model.generate(request.text, exaggeration=emotion, cfg_weight=0.5)
        audio = np.asarray(wav.detach().cpu().numpy(), dtype=np.float32).reshape(-1)
        return Utterance(audio, self.sample_rate, None)

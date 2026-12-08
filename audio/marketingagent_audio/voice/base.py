"""The interface every voice provider implements, and the voice catalog."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

import numpy as np


@dataclass
class Utterance:
    """One synthesized stretch of speech.

    `token_spans` is set when the provider knows when each input token was spoken
    (seconds from the start of `audio`), as Kokoro does. Providers that cannot, return None
    and the caller force-aligns the known script instead.
    """

    audio: np.ndarray
    sample_rate: int
    token_spans: list[tuple[float, float]] | None = None
    # The phoneme of each span, in order (characters the model has no id for are left out).
    tokens: list[str] | None = None


@dataclass(frozen=True)
class VoiceInfo:
    id: str
    name: str
    accent: str
    gender: str
    character: str
    grade: str = ""
    good_for: tuple[str, ...] = ()
    provider: str = "kokoro"


@dataclass
class SynthesisRequest:
    text: str
    phonemes: str
    voice: str
    speed: float = 1.0
    emotion: float | None = None
    extras: dict[str, object] = field(default_factory=dict)


class VoiceProvider(ABC):
    name: str
    sample_rate: int
    native_timing: bool

    @abstractmethod
    def voices(self) -> list[VoiceInfo]: ...

    @abstractmethod
    def synthesize(self, request: SynthesisRequest) -> Utterance: ...

    def fingerprint(self) -> str:
        """Anything that changes the audio for the same request must change this."""
        return self.name

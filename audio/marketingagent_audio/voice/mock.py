"""A tiny deterministic stand in for a voice model, used by tests and CI.

It makes a pitched buzz shaped like speech: one short burst per phoneme token, a pause for each
punctuation mark. It has the same interface and timing behaviour as Kokoro, so the whole voice
pipeline can be tested without downloading anything.
"""

from __future__ import annotations

import numpy as np

from .base import SynthesisRequest, Utterance, VoiceInfo, VoiceProvider
from .g2p import vocabulary

FRAME = 600 / 24000


class MockProvider(VoiceProvider):
    name = "mock"
    sample_rate = 24_000
    native_timing = True

    def voices(self) -> list[VoiceInfo]:
        return [VoiceInfo("mock_voice", "Mock", "none", "none", "a test tone", "", (), "mock")]

    def synthesize(self, request: SynthesisRequest) -> Utterance:
        vocab = vocabulary()
        chars = [c for c in request.phonemes if c in vocab]
        spans: list[tuple[float, float]] = []
        pieces: list[np.ndarray] = [np.zeros(int(0.12 * self.sample_rate), dtype=np.float32)]
        t = 0.12
        speed = max(request.speed, 0.1)
        for ch in chars:
            if ch in ",;:":
                dur = 0.22 / speed
            elif ch in ".!?…\u2014":
                dur = 0.30 / speed
            elif ch == " ":
                dur = 0.04 / speed
            elif ch in "ˈˌ":
                dur = 0.015 / speed
            else:
                dur = 0.075 / speed
            n = round(dur * self.sample_rate)
            spans.append((t, t + n / self.sample_rate))
            if ch in ",;:.!?…\u2014 ˈˌ":
                pieces.append(np.zeros(n, dtype=np.float32))
            else:
                idx = vocab[ch]
                freq = 110.0 + (idx % 12) * 22.0
                tt = np.arange(n) / self.sample_rate
                env = np.sin(np.pi * np.minimum(1.0, (np.arange(n) + 0.5) / n)) ** 0.5
                wave = (
                    np.sin(2 * np.pi * freq * tt)
                    + 0.5 * np.sin(2 * np.pi * 2 * freq * tt)
                    + 0.25 * np.sin(2 * np.pi * 3 * freq * tt)
                )
                pieces.append((0.3 * env * wave).astype(np.float32))
            t += n / self.sample_rate
        pieces.append(np.zeros(int(0.12 * self.sample_rate), dtype=np.float32))
        return Utterance(np.concatenate(pieces), self.sample_rate, spans, chars)

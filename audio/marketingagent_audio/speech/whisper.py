"""Whisper (MIT, OpenAI) on onnxruntime, using the ONNX export published by sherpa-onnx.

Only the recognition is done here: a stretch of audio up to 30 seconds goes in, its words come out.
Word times come from the forced aligner afterwards, so no timestamp decoding is needed. Greedy
decoding with no sampling, so the same audio gives the same words.
"""

from __future__ import annotations

import base64
from pathlib import Path

import numpy as np

SR = 16_000
N_FFT = 400
HOP = 160
N_MELS = 80
CHUNK_SECONDS = 30
CHUNK_SAMPLES = SR * CHUNK_SECONDS

# Token ids of the English-only models.
SOT = 50257
EOT = 50256
NO_TIMESTAMPS = 50362
MAX_NEW_TOKENS = 224
_CACHE_LENGTH = 448


def _hz_to_mel(hz: np.ndarray) -> np.ndarray:
    # Slaney's scale, which the model was trained with: linear below 1 kHz, logarithmic above.
    linear = hz / (200.0 / 3)
    log = 15.0 + np.log(np.maximum(hz, 1e-9) / 1000.0) / (np.log(6.4) / 27.0)
    return np.where(hz >= 1000.0, log, linear)


def _mel_to_hz(mel: np.ndarray) -> np.ndarray:
    linear = mel * (200.0 / 3)
    log = 1000.0 * np.exp((np.log(6.4) / 27.0) * (mel - 15.0))
    return np.where(mel >= 15.0, log, linear)


def mel_filters() -> np.ndarray:
    fft_hz = np.linspace(0, SR / 2, N_FFT // 2 + 1)
    top = float(_hz_to_mel(np.array(SR / 2)))
    edges = _mel_to_hz(np.linspace(0.0, top, N_MELS + 2))
    rise = (fft_hz[None, :] - edges[:-2, None]) / np.diff(edges)[:-1, None]
    fall = (edges[2:, None] - fft_hz[None, :]) / np.diff(edges)[1:, None]
    bank = np.maximum(0.0, np.minimum(rise, fall))
    return (bank * (2.0 / (edges[2:] - edges[:-2]))[:, None]).astype(np.float32)


def log_mel(audio: np.ndarray) -> np.ndarray:
    """(80, 3000) features for up to 30 seconds of 16 kHz mono audio."""
    padded = np.zeros(CHUNK_SAMPLES, dtype=np.float32)
    padded[: min(len(audio), CHUNK_SAMPLES)] = audio[:CHUNK_SAMPLES]
    edged = np.pad(padded, N_FFT // 2, mode="reflect")
    window = np.hanning(N_FFT + 1)[:-1].astype(np.float32)
    count = CHUNK_SAMPLES // HOP
    frames = np.lib.stride_tricks.sliding_window_view(edged, N_FFT)[::HOP][:count]
    power = np.abs(np.fft.rfft(frames * window, axis=1)) ** 2
    mel = mel_filters() @ power.T
    log = np.log10(np.maximum(mel, 1e-10))
    log = np.maximum(log, log.max() - 8.0)
    return ((log + 4.0) / 4.0).astype(np.float32)


def load_tokens(path: Path) -> dict[int, bytes]:
    table: dict[int, bytes] = {}
    for line in path.read_text("utf8").splitlines():
        encoded, _, number = line.rpartition(" ")
        if encoded and number.isdigit():
            table[int(number)] = base64.b64decode(encoded)
    return table


def looping(tokens: list[int]) -> int:
    """How many trailing tokens are a phrase repeating itself (the decoder's known failure)."""
    for size in range(1, 13):
        times = 4 if size > 2 else 8
        tail = tokens[-size * times :]
        if len(tail) == size * times and tail == tail[:size] * times:
            return size * (times - 1)
    return 0


class Whisper:
    def __init__(self, encoder: Path, decoder: Path, tokens: Path):
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.log_severity_level = 3
        cpu = ["CPUExecutionProvider"]
        self.encoder = ort.InferenceSession(str(encoder), options, providers=cpu)
        self.decoder = ort.InferenceSession(str(decoder), options, providers=cpu)
        self.tokens = load_tokens(tokens)

    def transcribe(self, audio: np.ndarray) -> str:
        """The words in up to 30 seconds of 16 kHz mono audio."""
        features = log_mel(audio)[None, :, :]
        cross_k, cross_v = self.encoder.run(None, {"mel": features})
        layers, state = cross_k.shape[0], cross_k.shape[-1]
        self_k = np.zeros((layers, 1, _CACHE_LENGTH, state), dtype=np.float32)
        self_v = np.zeros_like(self_k)
        feed = [SOT, NO_TIMESTAMPS]
        offset = 0
        out: list[int] = []
        for _ in range(MAX_NEW_TOKENS):
            logits, self_k, self_v = self.decoder.run(
                None,
                {
                    "tokens": np.array([feed], dtype=np.int64),
                    "in_n_layer_self_k_cache": self_k,
                    "in_n_layer_self_v_cache": self_v,
                    "n_layer_cross_k": cross_k,
                    "n_layer_cross_v": cross_v,
                    "offset": np.array([offset], dtype=np.int64),
                },
            )
            offset += len(feed)
            scores = logits[0, -1]
            # Special tokens other than the end of text are never words.
            scores[EOT + 1 :] = -np.inf
            token = int(scores.argmax())
            if token == EOT:
                break
            out.append(token)
            repeated = looping(out)
            if repeated:
                del out[-repeated:]
                break
            feed = [token]
        data = b"".join(self.tokens.get(t, b"") for t in out)
        return data.decode("utf8", "replace").strip()

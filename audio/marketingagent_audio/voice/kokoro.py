"""Kokoro-82M through ONNX Runtime, with the model's own phoneme durations.

The stock ONNX file only returns audio. Kokoro predicts how many 25 ms frames each phoneme takes
(`/encoder/Cast`, 600 samples per frame at 24 kHz) and builds the audio from exactly that, so
exposing it gives word timing that is exact for the audio we get, with no transcription step.
The extra output is added in memory when the model is loaded; the file on disk is untouched.
"""

from __future__ import annotations

import os
from functools import lru_cache

import numpy as np

from ..models import KOKORO_MODEL, KOKORO_VOICES, require
from ..wavio import AudioError
from .base import SynthesisRequest, Utterance, VoiceInfo, VoiceProvider
from .catalog import CATALOG
from .g2p import vocabulary

DURATION_TENSOR = "/encoder/Cast_output_0"
SAMPLES_PER_FRAME = 600
MAX_TOKENS = 510


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        byte = n & 0x7F
        n >>= 7
        out.append(byte | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _field(tag: int, payload: bytes) -> bytes:
    return bytes([tag]) + _varint(len(payload)) + payload


def duration_output_fragment() -> bytes:
    """A protobuf fragment that adds the duration tensor to the model's outputs.

    Protobuf merges a message that appears twice, so appending a second `graph` that holds only
    one more `output` (an int64 tensor) extends the graph without parsing the 325 MB model or
    needing the onnx package. ValueInfoProto is name (1) and type (2); the type holds a
    tensor_type (1) whose elem_type (1) is 7, INT64.
    """
    name = DURATION_TENSOR.encode()
    tensor_type = _field(0x0A, b"\x08\x07")  # elem_type = INT64 (7)
    value_info = _field(0x0A, name) + _field(0x12, tensor_type)
    graph = _field(0x62, value_info)  # GraphProto.output is field 12
    return _field(0x3A, graph)  # ModelProto.graph is field 7


def model_with_durations() -> bytes:
    source = require(KOKORO_MODEL)
    data = source.read_bytes()
    if DURATION_TENSOR.encode() not in data:
        raise AudioError(
            "The Kokoro model file does not have the expected duration tensor.",
            "model-incompatible",
            "Run: marketingagent doctor --install-models (it checks the pinned model).",
        )
    return data + duration_output_fragment()


@lru_cache(maxsize=1)
def _session():
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = max(1, (os.cpu_count() or 2) - 0)
    options.log_severity_level = 3
    wanted = [
        p
        for p in ("CUDAExecutionProvider", "CoreMLExecutionProvider")
        if p in ort.get_available_providers()
    ]
    return ort.InferenceSession(
        model_with_durations(), options, providers=[*wanted, "CPUExecutionProvider"]
    )


@lru_cache(maxsize=1)
def _voices():
    return np.load(require(KOKORO_VOICES))


class KokoroProvider(VoiceProvider):
    name = "kokoro"
    sample_rate = 24_000
    native_timing = True

    def voices(self) -> list[VoiceInfo]:
        return list(CATALOG)

    def fingerprint(self) -> str:
        return f"kokoro-v1.0:{KOKORO_MODEL.sha256[:12]}:{KOKORO_VOICES.sha256[:12]}"

    def synthesize(self, request: SynthesisRequest) -> Utterance:
        vocab = vocabulary()
        voices = _voices()
        if request.voice not in voices.files:
            raise AudioError(
                f'Unknown voice "{request.voice}".',
                "unknown-voice",
                "Run: marketingagent voice --list to see the voices.",
            )
        kept = [c for c in request.phonemes if c in vocab]
        ids = [vocab[c] for c in kept]
        if not ids:
            raise AudioError(f"Nothing to say in: {request.text!r}", "empty-speech")
        if len(ids) > MAX_TOKENS:
            raise AudioError(
                f"This sentence is too long for the voice model ({len(ids)} sounds).",
                "line-too-long",
                "Split it into two sentences.",
            )
        style = voices[request.voice][len(ids) - 1]
        inputs = {
            "tokens": np.array([[0, *ids, 0]], dtype=np.int64),
            "style": style,
            "speed": np.array([request.speed], dtype=np.float32),
        }
        audio, frames = _session().run(None, inputs)
        audio = np.asarray(audio, dtype=np.float32).ravel()
        frames = np.asarray(frames, dtype=np.int64).ravel()
        edges = np.concatenate([[0], np.cumsum(frames)]) * SAMPLES_PER_FRAME / self.sample_rate
        # frames[0] and frames[-1] belong to the padding tokens
        spans = [(float(edges[i + 1]), float(edges[i + 2])) for i in range(len(ids))]
        return Utterance(audio, self.sample_rate, spans, kept)

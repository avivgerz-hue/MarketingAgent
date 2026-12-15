from pathlib import Path

import numpy as np
import pytest

from marketingagent_audio.service import recorded_provider
from marketingagent_audio.voice.base import SynthesisRequest
from marketingagent_audio.voice.synth import VoiceLineSpec
from marketingagent_audio.wavio import AudioError, write_wav


def _tone(path: Path, seconds: float = 0.5) -> None:
    t = np.arange(int(24_000 * seconds)) / 24_000
    write_wav(path, (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32), 24_000, 16)


def test_recorded_provider_reads_a_file_per_line(tmp_path: Path) -> None:
    _tone(tmp_path / "hook.wav", 0.5)
    lines = [VoiceLineSpec(id="hook", text="Hello there.")]
    provider = recorded_provider(lines, tmp_path)
    utt = provider.synthesize(SynthesisRequest("Hello there.", "", "x"))
    assert utt.sample_rate == 24_000
    assert abs(len(utt.audio) / 24_000 - 0.5) < 0.01
    assert provider.native_timing is False


def test_fingerprint_changes_with_the_recording(tmp_path: Path) -> None:
    _tone(tmp_path / "a.wav", 0.5)
    lines = [VoiceLineSpec(id="a", text="Hi.")]
    before = recorded_provider(lines, tmp_path).fingerprint()
    _tone(tmp_path / "a.wav", 0.7)
    assert recorded_provider(lines, tmp_path).fingerprint() != before


def test_missing_recording_names_the_lines(tmp_path: Path) -> None:
    _tone(tmp_path / "a.wav")
    lines = [VoiceLineSpec(id="a", text="One."), VoiceLineSpec(id="b", text="Two.")]
    with pytest.raises(AudioError) as err:
        recorded_provider(lines, tmp_path)
    assert "b" in str(err.value)

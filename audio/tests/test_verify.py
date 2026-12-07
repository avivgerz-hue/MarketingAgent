import numpy as np
import pytest

from marketingagent_audio import verify
from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.wavio import write_wav

WORDS = [
    {"text": "Hello", "start": 1.0, "end": 1.3, "line": "a"},
    {"text": "there.", "start": 1.4, "end": 1.9, "line": "a"},
    {"text": "Bye.", "start": 6.0, "end": 6.4, "line": "b"},
]


@pytest.fixture
def audio(tmp_path):
    write_wav(tmp_path / "mix.wav", np.zeros(SAMPLE_RATE * 8, dtype=np.float32), SAMPLE_RATE)
    write_wav(tmp_path / "stem.wav", np.zeros(SAMPLE_RATE * 8, dtype=np.float32), SAMPLE_RATE)
    return tmp_path


def test_each_line_is_aligned_inside_its_own_window(audio, monkeypatch):
    calls = []
    monkeypatch.setattr(
        verify, "align_script", lambda s, sr, p, offset=0.0: _windowed(s, sr, p, offset, calls)
    )
    spans = verify._align(audio / "mix.wav", WORDS, None)
    assert [c[0] for c in calls] == pytest.approx(
        [0.6, 5.6]
    )  # window starts: first word minus the pad
    assert calls[0][2] == ["Hello", "there."] and calls[1][2] == ["Bye."]
    assert max(c[1] for c in calls) < 2.0  # never the whole file
    assert set(spans) == {0, 1, 2}


def _windowed(samples, sr, phonemized, offset, calls):
    calls.append((offset, len(samples) / sr, list(phonemized.words)))
    return {i: (offset + 0.1 * i, offset + 0.1 * i + 0.2) for i in range(len(phonemized.words))}


def test_a_shifted_mix_fails_and_a_convention_difference_does_not(audio, monkeypatch):
    # the aligner always starts words 85 ms before the voice model does: that alone is not drift
    def make(delay):
        def align(path, words, lexicon_path):
            offset = delay if path.name == "mix.wav" else 0.0
            return {
                i: (w["start"] - 0.085 + offset, w["end"] + offset) for i, w in enumerate(words)
            }

        return align

    monkeypatch.setattr(verify, "_align", make(0.0))
    ok = verify.verify_sync(audio / "mix.wav", WORDS, audio / "stem.wav")
    assert ok["pass"] and ok["driftMeanAbsMs"] == 0 and ok["alignerBiasMs"] == pytest.approx(-85)
    assert ok["rawMeanAbsMs"] == pytest.approx(85, abs=1)

    monkeypatch.setattr(verify, "_align", make(0.2))
    late = verify.verify_sync(audio / "mix.wav", WORDS, audio / "stem.wav")
    assert not late["pass"] and late["driftMeanAbsMs"] == pytest.approx(200, abs=1)
    assert late["driftMedianMs"] == pytest.approx(200, abs=1)


def test_without_a_stem_the_raw_difference_decides(audio, monkeypatch):
    monkeypatch.setattr(
        verify,
        "_align",
        lambda p, w, lx: {i: (x["start"] + 0.02, x["end"]) for i, x in enumerate(w)},
    )
    result = verify.verify_sync(audio / "mix.wav", WORDS)
    assert result["pass"] and result["rawMeanAbsMs"] == pytest.approx(20, abs=1)
    assert "driftMeanAbsMs" not in result

import numpy as np
import pytest

from marketingagent_audio import dsp
from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.voice import numbers
from marketingagent_audio.wavio import AudioError, load_audio, write_wav

SR = SAMPLE_RATE


def sine(freq=997.0, seconds=5.0, amp=0.1):
    t = np.arange(int(seconds * SR)) / SR
    return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)


@pytest.mark.parametrize("bits", [16, 24])
def test_wav_roundtrip(tmp_path, bits):
    x = sine(440, 0.5, 0.5)
    path = write_wav(tmp_path / "a.wav", x, SR, bits)
    back = load_audio(path, SR, channels=1)[:, 0]
    assert back.shape == x.shape
    assert np.abs(back - x).max() < (1e-3 if bits == 16 else 1e-5)


def test_wav_rejects_nan(tmp_path):
    with pytest.raises(AudioError) as err:
        write_wav(tmp_path / "bad.wav", np.array([0.0, np.nan]), SR)
    assert err.value.code == "bad-samples"


def test_wav_stereo_and_missing_file(tmp_path):
    st = np.stack([sine(300, 0.2), sine(600, 0.2)], axis=1)
    path = write_wav(tmp_path / "s.wav", st, SR)
    assert load_audio(path, SR).shape == st.shape
    assert load_audio(path, SR, channels=1).shape == (st.shape[0], 1)
    with pytest.raises(AudioError):
        load_audio(tmp_path / "nope.wav")


def test_lufs_matches_the_standard_for_a_reference_sine():
    # a 997 Hz sine at -20 dBFS peak-to-rms is the classic BS.1770 calibration tone
    assert dsp.integrated_lufs(sine(amp=0.1), SR) == pytest.approx(-23.0, abs=0.1)
    assert dsp.integrated_lufs(sine(amp=0.2), SR) == pytest.approx(-17.0, abs=0.1)


def test_true_peak_sees_intersample_peaks():
    x = sine(11025, 0.5, 0.9)  # sampled at a quarter of the rate the peaks fall between samples
    assert dsp.true_peak_db(x, SR) >= dsp.lin_to_db(np.abs(x).max()) - 0.01


def test_compressor_reduces_loud_parts_only():
    quiet, loud = sine(300, 1.0, 0.02), sine(300, 1.0, 0.8)
    x = np.concatenate([quiet, loud])
    y = dsp.compress(x, SR, threshold_db=-20, ratio=4, attack_ms=2, release_ms=40)
    assert np.abs(y[: SR // 2]).max() == pytest.approx(np.abs(quiet).max(), rel=0.05)
    assert np.abs(y[-SR // 2 :]).max() < np.abs(loud).max() * 0.7


def test_limiter_respects_the_ceiling():
    x = sine(200, 1.0, 1.4)
    assert np.abs(dsp.limit_peak(x, -1.0, SR)).max() <= dsp.db_to_lin(-1.0) + 1e-4


def test_fade_and_add_at():
    x = np.ones(1000, dtype=np.float32)
    y = dsp.fade(x, 1000, 0.1, 0.1)
    assert y[0] == 0 and y[500] == 1 and y[-1] < 0.05
    buf = np.zeros(100, dtype=np.float32)
    dsp.add_at(buf, np.ones(50, dtype=np.float32), 0.0004 * 1000, 1000)  # starts at sample 0.4
    dsp.add_at(buf, np.ones(50, dtype=np.float32), 0.09, 1000, 2.0)
    assert buf[:2].sum() == 0 or buf.max() >= 1.0
    dsp.add_at(buf, np.ones(10, dtype=np.float32), 5.0, 1000)  # past the end: ignored


def test_filters_cut_what_they_should():
    x = sine(80, 1.0, 0.5) + sine(4000, 1.0, 0.5)
    y = dsp.apply_filters(x, dsp.biquad("highpass", 1000, SR))
    spec = np.abs(np.fft.rfft(y))
    freqs = np.fft.rfftfreq(y.size, 1 / SR)
    assert spec[np.argmin(np.abs(freqs - 80))] < 0.05 * spec[np.argmin(np.abs(freqs - 4000))]


def test_pan_is_constant_power():
    st = dsp.pan_stereo(np.ones(10, dtype=np.float32), 0.0)
    assert float((st**2).sum(axis=1)[0]) == pytest.approx(1.0, abs=1e-5)
    hard = dsp.pan_stereo(np.ones(10, dtype=np.float32), 1.0)
    assert hard[0, 0] == pytest.approx(0.0, abs=1e-6)


@pytest.mark.parametrize(
    ("n", "words"),
    [
        (0, "zero"),
        (13, "thirteen"),
        (42, "forty two"),
        (100, "one hundred"),
        (1234, "one thousand two hundred thirty four"),
        (1_000_000, "one million"),
    ],
)
def test_cardinal(n, words):
    assert numbers.cardinal(n) == words


def test_years_ordinals_money_decimals():
    assert numbers.year(1999) == "nineteen ninety nine"
    assert numbers.year(2025) == "twenty twenty five"
    assert numbers.year(1905) == "nineteen oh five"
    assert numbers.ordinal(21) == "twenty first"
    assert numbers.ordinal(4) == "fourth"
    assert numbers.money("$", "4.99") == "four dollars and ninety nine cents"
    assert numbers.money("$", "1") == "one dollar"
    assert numbers.decimal("3.14") == "three point one four"
    assert numbers.speak_number_token("4th") == "fourth"
    assert numbers.speak_number_token("50%") == "fifty percent"
    assert numbers.speak_number_token("12,000") == "twelve thousand"
    assert numbers.speak_number_token("2025", year_hint=True) == "twenty twenty five"
    assert numbers.speak_number_token("hello") is None

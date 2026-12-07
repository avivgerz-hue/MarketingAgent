import hashlib

import numpy as np
import pytest

from marketingagent_audio import dsp
from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.music import beats, samples, theory
from marketingagent_audio.music.compose import MusicRequest, choose_tempo, compose, energy_function
from marketingagent_audio.music.moods import MOODS
from marketingagent_audio.music.provider import (
    AceStepProvider,
    ProceduralProvider,
    fit_to_bars,
    get_provider,
    score_candidate,
)
from marketingagent_audio.wavio import AudioError

SR = SAMPLE_RATE


def digest(x):
    return hashlib.sha256(np.ascontiguousarray(x).tobytes()).hexdigest()


def test_keys_and_chords():
    a_minor = theory.parse_key("A minor")
    assert a_minor.is_minor and a_minor.name == "A minor"
    assert theory.parse_key("eb major").tonic == 3
    with pytest.raises(AudioError):
        theory.parse_key("H lydian")
    i, vi = theory.parse_chord("i", a_minor), theory.parse_chord("VI", a_minor)
    assert (i.root, i.intervals) == (9, (0, 3, 7))
    assert (vi.root, vi.intervals) == (5, (0, 4, 7))
    c_major = theory.parse_key("C major")
    assert theory.parse_chord("V7", c_major).intervals == (0, 4, 7, 10)
    assert theory.parse_chord("Imaj7", c_major).intervals == (0, 4, 7, 11)
    with pytest.raises(AudioError):
        theory.parse_chord("X", c_major)


def test_voice_leading_moves_little_and_stays_in_range():
    key = theory.parse_key("C major")
    previous = None
    for symbol in ["I", "V", "vi", "IV", "I"]:
        voicing = theory.voice_chord(theory.parse_chord(symbol, key), previous, 52, 76)
        assert all(52 <= n <= 76 for n in voicing)
        if previous:
            assert abs(np.mean(voicing) - np.mean(previous)) < 6
        previous = voicing


def test_tempo_is_nudged_so_whole_bars_fill_the_duration():
    mood = MOODS["corporate-uplifting"]
    bpm, bars, adjusted = choose_tempo(mood, 30.0, 118, 4)
    assert bars * 4 * 60 / bpm == pytest.approx(30.0)
    assert adjusted and abs(bpm - 118) < 4
    bpm2, bars2, _ = choose_tempo(mood, 30.0, None, 4)
    assert bars2 * 4 * 60 / bpm2 == pytest.approx(30.0)


def test_energy_curves():
    f = energy_function([(0, 0.2), (10, 0.8)], 10)
    assert f(5) == pytest.approx(0.5)
    assert energy_function("steady", 10)(3) == 0.5
    with pytest.raises(AudioError):
        energy_function("loud", 10)
    with pytest.raises(AudioError):
        energy_function([(0, 2.0), (1, 0.5)], 10)


def test_samples_are_complete_and_licensed():
    manifest = samples.manifest()
    assert manifest["libraries"]["vcsl"]["license"] == "CC0-1.0"
    assert manifest["libraries"]["vsco"]["license"] == "CC0-1.0"
    for name, items in manifest["instruments"].items():
        assert items, name
        for entry in items:
            assert (samples.SAMPLES_DIR / entry["file"]).exists(), entry["file"]
            assert entry["library"] in manifest["libraries"]
    total = sum(f.stat().st_size for f in samples.SAMPLES_DIR.rglob("*.flac"))
    assert total < 25_000_000  # a pack that is cheap to ship


def test_a_sampled_note_has_the_right_pitch():
    x = samples.play("piano", 69, 1.0, 0.8)  # A4
    seg = x[int(0.05 * SR) : int(0.8 * SR)] * np.hanning(int(0.75 * SR))
    spec = np.abs(np.fft.rfft(seg, 1 << 18))
    peak = np.fft.rfftfreq(1 << 18, 1 / SR)[np.argmax(spec[: 1 << 15])]
    assert peak == pytest.approx(440.0, rel=0.02)


def test_sustained_samples_can_be_held_longer_than_the_recording():
    long = samples.play("cello", 45, 14.0, 0.8)
    assert long.shape[0] >= 14 * SR
    assert np.isfinite(long).all()
    assert np.abs(long[10 * SR : 12 * SR]).max() > 0.01  # still sounding at ten seconds


@pytest.mark.parametrize("mood", list(MOODS))
def test_every_mood_renders_clean_audio_of_the_exact_length(mood):
    result = compose(MusicRequest(mood=mood, duration=12.0, seed=5))
    audio = result.audio
    assert audio.shape == (round(12.0 * SR), 2)
    assert np.isfinite(audio).all()
    assert np.abs(audio).max() <= 1.0
    assert dsp.true_peak_db(audio, SR) <= -1.0
    assert dsp.integrated_lufs(audio, SR) == pytest.approx(-17.0, abs=1.0)
    grid = result.grid
    assert grid["duration"] == 12.0 and grid["mood"] == mood
    assert grid["beats"][0] == 0.0 and len(grid["downbeats"]) == len(grid["bars"])
    final = grid["bars"][-1]["chord"]
    assert final in ("I", "i")  # the ending resolves to the tonic
    assert np.abs(audio[-SR // 10 :]).max() < 0.05  # and fades out cleanly


def test_same_seed_same_audio_different_seed_different_audio():
    a = compose(MusicRequest(mood="playful", duration=10.0, seed=3)).audio
    b = compose(MusicRequest(mood="playful", duration=10.0, seed=3)).audio
    c = compose(MusicRequest(mood="playful", duration=10.0, seed=4)).audio
    assert digest(a) == digest(b)
    assert digest(a) != digest(c)


def test_energy_curve_drives_the_arrangement():
    req = MusicRequest(
        mood="corporate-uplifting",
        duration=24.0,
        seed=2,
        energy=[(0, 0.15), (11, 0.15), (12, 0.9), (24, 0.9)],
    )
    result = compose(req)
    quiet = result.audio[2 * SR : 8 * SR]
    loud = result.audio[14 * SR : 20 * SR]
    assert dsp.rms_db(loud) > dsp.rms_db(quiet) + 2.0
    # busier in the loud half: more onset activity
    onset, _, _ = beats.onset_envelope(result.audio.mean(axis=1), SR)
    half = onset.size // 2
    assert onset[half:].sum() > onset[:half].sum() * 1.3
    labels = [s["label"] for s in result.grid["sections"]]
    assert "payoff" in labels


def test_hits_snap_to_the_nearest_beat():
    result = compose(
        MusicRequest(mood="synthwave", duration=16.0, seed=1, hits={"logo": 9.07, "late": 99.0})
    )
    assert [h["name"] for h in result.grid["hits"]] == ["logo"]
    hit = result.grid["hits"][0]
    assert (
        hit["snapped"] in result.grid["beats"] and abs(hit["delta"]) <= 60 / result.grid["bpm"] / 2
    )


def test_generated_music_agrees_with_the_beat_detector():
    result = compose(MusicRequest(mood="corporate-uplifting", duration=24.0, seed=7))
    found = beats.detect(result.audio, SR)
    assert found["bpm"] == pytest.approx(result.grid["bpm"], rel=0.03)
    truth = np.array(result.grid["beats"])
    detected = np.array(found["beats"])
    near = np.array([np.abs(truth - t).min() for t in detected])
    assert np.median(near) < 0.04  # most detected beats are within 40 ms of a real one


def test_beat_detection_on_a_click_track():
    bpm = 100.0
    x = np.zeros(SR * 12, dtype=np.float32)
    for k in range(int(12 * bpm / 60)):
        i = int(k * 60 / bpm * SR) + SR // 4
        x[i : i + 400] += np.hanning(400) * np.sin(2 * np.pi * 1500 * np.arange(400) / SR)
    found = beats.detect(x, SR)
    assert found["bpm"] == pytest.approx(bpm, rel=0.02)
    assert found["beats"][0] == pytest.approx(0.25, abs=0.05)
    with pytest.raises(AudioError):
        beats.detect(np.zeros(SR, dtype=np.float32), SR)


def test_bad_music_requests():
    with pytest.raises(AudioError) as err:
        compose(MusicRequest(mood="polka", duration=10))
    assert err.value.code == "unknown-mood"
    with pytest.raises(AudioError):
        compose(MusicRequest(mood="lo-fi", duration=1.0))


def test_providers():
    assert get_provider("procedural").name == "procedural"
    assert isinstance(get_provider("auto"), (ProceduralProvider, AceStepProvider))
    with pytest.raises(AudioError):
        get_provider("magic")
    ok, why = AceStepProvider().available()
    assert not ok and why  # no GPU stack in CI
    with pytest.raises(AudioError) as err:
        AceStepProvider().generate(MusicRequest(mood="lo-fi", duration=10))
    assert err.value.code == "provider-unavailable"


def test_acestep_picks_the_candidate_that_follows_the_energy_curve():
    """The heavy model is replaced by a stand in that makes tracks of known shape."""
    bpm = 120.0
    dur = 26.0

    def track(shape):
        n = int(dur * SR)
        x = np.zeros((n, 2), dtype=np.float32)
        t = np.arange(n) / SR
        env = np.interp(t, [0, dur / 2, dur / 2 + 0.01, dur], shape)
        for k in range(int(dur * bpm / 60)):
            i = int(k * 60 / bpm * SR)
            amp = env[min(i, n - 1)]
            x[i : i + 2400, :] += (
                amp * np.hanning(2400) * np.sin(2 * np.pi * 1200 * np.arange(2400) / SR)
            )[:, None]
        return x

    candidates = iter(
        [track([0.9, 0.9, 0.1, 0.1]), track([0.15, 0.15, 0.9, 0.9]), track([0.5, 0.5, 0.5, 0.5])]
    )
    provider = AceStepProvider(
        generator=lambda prompt, seconds, seed: next(candidates), candidates=3
    )
    req = MusicRequest(
        mood="corporate-uplifting",
        duration=20.0,
        bpm=120,
        energy=[(0, 0.2), (10, 0.2), (10.5, 0.9), (20, 0.9)],
    )
    result = provider.generate(req)
    assert result.grid["provider"] == "acestep"
    quiet_first = (
        dsp.rms_db(result.audio[: 8 * SR]) < dsp.rms_db(result.audio[12 * SR : 19 * SR]) - 3
    )
    assert quiet_first, "it should have kept the candidate that starts quiet and ends loud"
    assert result.audio.shape[0] == 20 * SR


def test_fit_to_bars_gives_exact_length_by_cutting_or_looping():
    x = np.zeros((SR * 15, 2), dtype=np.float32)
    for k in range(30):
        i = int(k * 0.5 * SR)
        x[i : i + 1200] += np.hanning(1200)[:, None].astype(np.float32) * 0.5
    grid = beats.detect(x, SR)
    cut = fit_to_bars(x, grid, 8.0)
    looped = fit_to_bars(x, grid, 22.0)
    assert cut.shape[0] == 8 * SR and looped.shape[0] == 22 * SR
    assert np.abs(looped[-SR // 20 :]).max() < 0.05
    assert score_candidate(looped, {**grid, "duration": 22.0}, lambda t: 0.5) >= -1.0


def test_music_is_identical_across_processes():
    """Python randomizes str hashes per process, so any use of hash() would break determinism."""
    import os
    import subprocess
    import sys

    code = (
        "import hashlib, numpy as np\n"
        "from marketingagent_audio.music.compose import MusicRequest, compose\n"
        "r = compose(MusicRequest(mood='corporate-uplifting', duration=8.0, seed=5))\n"
        "print(hashlib.sha256(np.ascontiguousarray(r.audio).tobytes()).hexdigest())\n"
    )
    digests = {
        subprocess.run(
            [sys.executable, "-c", code],
            capture_output=True,
            text=True,
            check=True,
            env={**os.environ, "PYTHONHASHSEED": str(seed), "PYTHONPATH": "."},
        ).stdout.strip()
        for seed in (1, 2, 3)
    }
    assert len(digests) == 1

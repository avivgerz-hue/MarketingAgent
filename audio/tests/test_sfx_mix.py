import numpy as np
import pytest
from conftest import needs_ffmpeg

from marketingagent_audio import dsp
from marketingagent_audio import mix as mix_mod
from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.sfx import place, synth
from marketingagent_audio.wavio import AudioError, load_audio, write_wav

SR = SAMPLE_RATE
DEPENDS_ON_SEED = set(synth.CATALOG) - {"impact", "sub-boom", "riser", "downlifter", "chime"}


def test_there_are_fifteen_sounds():
    assert sorted(synth.CATALOG) == sorted(
        [
            "whoosh",
            "swish",
            "pop",
            "click",
            "tick",
            "typing",
            "riser",
            "downlifter",
            "impact",
            "sub-boom",
            "glitch",
            "chime",
            "sparkle",
            "paper",
            "pen-scratch",
        ]
    )


@pytest.mark.parametrize("name", sorted(synth.CATALOG))
def test_every_sound_is_clean_deterministic_and_at_a_known_level(name):
    a, b = synth.make(name, seed=3), synth.make(name, seed=3)
    assert np.array_equal(a, b)
    assert a.ndim == 2 and a.shape[1] == 2 and np.isfinite(a).all()
    assert np.abs(a).max() == pytest.approx(synth.PEAK, abs=0.01)
    assert 0.02 < a.shape[0] / SR < 4.0
    assert abs(a[0]).max() < 0.2 and abs(a[-1]).max() < 0.2  # no click at either end
    if name in DEPENDS_ON_SEED:
        assert not np.array_equal(a, synth.make(name, seed=4))


def test_sounds_are_in_the_right_register():
    def centroid(x):
        spec = np.abs(np.fft.rfft(x.mean(axis=1)))
        return float((spec * np.fft.rfftfreq(x.shape[0], 1 / SR)).sum() / spec.sum())

    assert centroid(synth.make("sub-boom")) < 250
    assert centroid(synth.make("tick")) > 1500
    assert centroid(synth.make("sparkle")) > 2500


def events():
    return place.parse_events(
        [
            {"t": 0.4, "kind": "entrance", "style": "rise", "importance": 0.6, "ref": "title"},
            {"t": 2.0, "kind": "entrance", "style": "pop", "importance": 0.3, "ref": "icon1"},
            {
                "t": 4.0,
                "kind": "transition",
                "style": "push",
                "direction": "left",
                "duration": 0.5,
                "importance": 0.8,
                "ref": "t1",
            },
            {
                "t": 9.0,
                "kind": "counter",
                "duration": 1.4,
                "steps": 4,
                "importance": 0.6,
                "ref": "c1",
            },
            {"t": 12.0, "kind": "hit", "name": "logo", "importance": 1.0, "ref": "logo"},
            {"t": 13.0, "kind": "typing", "duration": 1.5, "importance": 0.5, "ref": "typing"},
        ]
    )


def test_placement_assigns_sounds_by_event_type():
    placed, _ = place.plan_placements(events(), 20, [], "rich")
    by_ref = {}
    for p in placed:
        by_ref.setdefault(p.ref, []).append(p.sound)
    assert by_ref["t1"] == ["whoosh"] and by_ref["title"] == ["swish"]
    assert by_ref["c1"].count("tick") == 4 and "chime" in by_ref["c1"]
    assert set(by_ref["logo"]) == {"impact", "sparkle"}
    assert by_ref["typing"] == ["typing"]


def test_density_cap_drops_the_least_important_first():
    many = place.parse_events(
        [
            {
                "t": 0.3 * i,
                "kind": "entrance",
                "style": "rise",
                "importance": 0.2 + 0.01 * i,
                "ref": f"e{i}",
            }
            for i in range(30)
        ]
        + [{"t": 4.0, "kind": "hit", "name": "logo", "importance": 1.0, "ref": "hit"}]
    )
    placed, dropped = place.plan_placements(many, 10, [], "sparse")
    refs = {p.ref for p in placed}
    assert "hit" in refs  # the most important always survives
    assert len(refs) <= 5 and len(dropped) >= 25
    assert all(d["reason"] for d in dropped)
    rich, _ = place.plan_placements(many, 10, [], "rich")
    assert len(rich) > len(placed)


def test_effects_are_quieter_and_rarer_under_the_voice():
    ev = place.parse_events(
        [
            {"t": 1.0, "kind": "entrance", "style": "slide", "importance": 0.3, "ref": "a"},
            {"t": 6.0, "kind": "entrance", "style": "slide", "importance": 0.3, "ref": "b"},
        ]
    )
    placed, dropped = place.plan_placements(ev, 10, [(0.5, 3.0)], "rich")
    assert [p.ref for p in placed] == ["b"] and dropped[0]["ref"] == "a"
    loud = place.parse_events(
        [
            {
                "t": 1.0,
                "kind": "transition",
                "style": "push",
                "duration": 0.5,
                "importance": 0.8,
                "ref": "x",
            }
        ]
    )
    under, _ = place.plan_placements(loud, 10, [(0.5, 3.0)], "rich")
    clear, _ = place.plan_placements(loud, 10, [], "rich")
    assert under[0].gain_db == pytest.approx(clear[0].gain_db - 6.0)


def test_render_places_sounds_at_their_times():
    placed, _ = place.plan_placements(events(), 20, [], "rich")
    audio = place.render_placements(placed, 20)
    assert audio.shape == (20 * SR, 2)
    hit = next(p for p in placed if p.sound == "impact")
    around = audio[int(hit.t * SR) : int((hit.t + 0.3) * SR)]
    before = audio[int((hit.t - 0.6) * SR) : int((hit.t - 0.1) * SR)]
    assert np.abs(around).max() > 5 * np.abs(before).max()
    assert dsp.true_peak_db(audio, SR) < -3.0  # effects stay well below the voice


def test_bad_density_and_events():
    with pytest.raises(AudioError):
        place.plan_placements([], 5, [], "loud")
    with pytest.raises(AudioError):
        place.parse_events([{"kind": "hit"}])


def bursts(seconds, spots, freq, amp):
    x = np.zeros(int(seconds * SR), dtype=np.float32)
    for start, end in spots:
        a, b = int(start * SR), int(end * SR)
        t = np.arange(b - a) / SR
        x[a:b] = amp * np.sin(2 * np.pi * freq * t) * (0.6 + 0.4 * np.sin(2 * np.pi * 4 * t))
    return x


@needs_ffmpeg
def test_mix_meets_the_loudness_target_and_ducks_the_music(tmp_path):
    spots = [(0.5, 3.0), (4.0, 7.0), (9.0, 11.5)]
    voice = write_wav(tmp_path / "voice.wav", bursts(14, spots, 200, 0.3), SR)
    rng = np.random.default_rng(1)
    bed = (
        0.2 * np.sin(2 * np.pi * 110 * np.arange(14 * SR) / SR)
        + 0.05 * rng.standard_normal(14 * SR)
    ).astype(np.float32)
    music = write_wav(tmp_path / "music.wav", np.stack([bed, bed], axis=1), SR)
    words = [{"start": a, "end": b} for a, b in spots]
    report = mix_mod.mix(
        mix_mod.MixRequest(
            out=tmp_path / "mix.wav", voice=voice, music=music, duration=14.0, voice_words=words
        )
    )
    measured = report["measured"]
    assert measured["integratedLufs"] == pytest.approx(-14.0, abs=1.0)
    assert measured["truePeakDb"] <= -1.0
    assert measured["clippedSamples"] == 0
    assert report["pass"] is True
    assert "musicDuckDb" in report["balance"], report
    assert report["balance"]["musicDuckDb"] == pytest.approx(10.0, abs=2.5)
    assert report["balance"]["voiceToMusicDb"] > 8.0
    final = load_audio(tmp_path / "mix.wav", SR)
    assert final.shape[0] == 14 * SR


@needs_ffmpeg
def test_mix_is_deterministic_and_honours_other_targets(tmp_path):
    voice = write_wav(tmp_path / "v.wav", bursts(6, [(0.5, 4.0)], 180, 0.3), SR)
    first = mix_mod.mix(
        mix_mod.MixRequest(out=tmp_path / "a.wav", voice=voice, duration=6.0, target="broadcast")
    )
    second = mix_mod.mix(
        mix_mod.MixRequest(out=tmp_path / "b.wav", voice=voice, duration=6.0, target="broadcast")
    )
    assert first["measured"]["integratedLufs"] == pytest.approx(-23.0, abs=1.0)
    assert first["measured"] == second["measured"]
    assert np.array_equal(load_audio(tmp_path / "a.wav", SR), load_audio(tmp_path / "b.wav", SR))


@needs_ffmpeg
def test_mix_refuses_nothing_and_unknown_targets(tmp_path):
    with pytest.raises(AudioError):
        mix_mod.mix(
            mix_mod.MixRequest(out=tmp_path / "x.wav", target="cinema", voice=tmp_path / "none.wav")
        )
    with pytest.raises(AudioError):
        mix_mod.build_graph(mix_mod.MixRequest(out=tmp_path / "x.wav"), 0, 0, 0, 1.0)


@needs_ffmpeg
def test_inspect_draws_a_picture_and_measures(tmp_path):
    from marketingagent_audio import inspect_audio

    wav = write_wav(tmp_path / "tone.wav", bursts(3, [(0.2, 2.5)], 440, 0.3), SR)
    image = inspect_audio.picture(wav, tmp_path / "tone.png", width=800)
    assert image.exists() and image.stat().st_size > 5_000
    stats = inspect_audio.stats(wav)
    assert stats["clippedSamples"] == 0 and stats["seconds"] == pytest.approx(3.0)
    assert stats["spectralBalance"]["low(60-250)"] + stats["spectralBalance"]["mid(250-2k)"] > 0.9


def test_sound_sets_change_the_voices_not_the_timing():
    ev = events()
    clean, _ = place.plan_placements(ev, 20, [], "rich", 1, "clean")
    paper, _ = place.plan_placements(ev, 20, [], "rich", 1, "paper")
    assert [round(p.t, 3) for p in clean] == [round(p.t, 3) for p in paper]
    assert {p.sound for p in clean} != {p.sound for p in paper}
    assert "paper" in {p.sound for p in paper}
    assert "whoosh" not in {p.sound for p in paper}
    for name in place.PALETTES:
        placed, _ = place.plan_placements(ev, 20, [], "rich", 1, name)
        assert all(p.sound in place.BASE_DB for p in placed), name


def test_every_transition_and_entrance_has_a_sound_that_exists():
    for sound in place.TRANSITION_SOUND.values():
        assert sound is None or sound in place.BASE_DB
    for sound in place.ENTRANCE_SOUND.values():
        assert sound in place.BASE_DB
    with pytest.raises(AudioError):
        place.plan_placements([], 5, [], "rich", 1, "loud")


def test_duck_calibration_keeps_the_closest_try(tmp_path, monkeypatch):
    """When the search overshoots on a machine, the mix keeps the ratio that landed nearest."""
    depths = iter([14.0, 3.0, 9.6, 14.5, 2.0, 15.0])
    tried = []

    def fake_balance(req, duration, voice_gain, music_gain, sfx_gain):
        tried.append(req.duck_ratio)
        return {"musicDuckDb": next(depths)}

    monkeypatch.setattr(mix_mod, "_balance", fake_balance)
    req = mix_mod.MixRequest(
        out=tmp_path / "m.wav",
        voice=tmp_path / "v.wav",
        music=tmp_path / "m.wav",
        duration=5.0,
        voice_words=[{"start": 0.0, "end": 1.0}],
    )
    info = mix_mod._calibrate_duck(req, 5.0, 0.0, 0.0, 0.0)
    assert info["measuredDb"] == 9.6
    assert req.duck_ratio == tried[2]
    assert len(tried) == 3


@needs_ffmpeg
def test_a_short_stem_is_rendered_again(tmp_path, monkeypatch):
    spots = [(0.5, 3.0), (4.0, 7.0)]
    voice = write_wav(tmp_path / "voice.wav", bursts(10, spots, 200, 0.3), SR)
    bed = (0.2 * np.sin(2 * np.pi * 110 * np.arange(10 * SR) / SR)).astype(np.float32)
    music = write_wav(tmp_path / "music.wav", np.stack([bed, bed], axis=1), SR)
    real_load = mix_mod.load_audio
    stems_seen = []

    def flaky_load(path, sr, channels=None):
        audio = real_load(path, sr, channels)
        if ".stem." in str(path):
            stems_seen.append(str(path))
            if len(stems_seen) == 1:  # the first stem comes back cut short, once
                return audio[: int(4 * sr)]
        return audio

    monkeypatch.setattr(mix_mod, "load_audio", flaky_load)
    req = mix_mod.MixRequest(
        out=tmp_path / "mix.wav",
        voice=voice,
        music=music,
        duration=10.0,
        voice_words=[{"start": a, "end": b} for a, b in spots],
    )
    balance = mix_mod._balance(req, 10.0, 0.0, 0.0, 0.0)
    assert balance["stemSeconds"] == pytest.approx(10.0, abs=0.1)
    assert len(stems_seen) == 3  # voice cut short and rendered again, then music

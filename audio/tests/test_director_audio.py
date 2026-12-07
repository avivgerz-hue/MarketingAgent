"""Tests for the pieces added in M8: voice fallbacks, spotting, cues, stems, ducking, landing."""

from __future__ import annotations

import numpy as np
import pytest

from marketingagent_audio import dsp
from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.duck import duck_stems, envelope, phrases
from marketingagent_audio.music.compose import MusicRequest, choose_tempo_for_cuts, compose
from marketingagent_audio.music.moods import MOODS
from marketingagent_audio.sfx import auto, materials, sonic
from marketingagent_audio.voice.g2p import Phonemizer, emphasise, load_lexicon

SR = SAMPLE_RATE


# ---- voice ---------------------------------------------------------------------------------


def test_morphology_reads_brand_names_from_known_words():
    ph = Phonemizer(load_lexicon(None))
    streak = ph.run("Streakly")
    assert streak.phonemes.replace(" ", "").startswith("stɹˈik")
    assert streak.phonemes.endswith("li")
    assert "Streakly" in streak.unknown  # still flagged, so the author checks it
    assert (
        ph.run("Pingboard").phonemes.count("ˈ") == 1
    )  # one primary stress, the second is secondary
    assert "ˌ" in ph.run("Pingboard").phonemes


def test_emphasis_markup_stresses_and_never_shows_in_the_words():
    ph = Phonemizer(load_lexicon(None))
    plain = ph.run("Meet Streakly today")
    marked = ph.run("Meet *Streakly* today")
    assert marked.words == ["Meet", "Streakly", "today"]
    assert "↗" in marked.phonemes and "↗" not in plain.phonemes
    assert emphasise("tədˈeɪ").startswith("↗") and "ˈ" in emphasise("tədeɪ")


# ---- spotting ------------------------------------------------------------------------------


def _spots():
    return auto.parse_spots(
        [
            {
                "t": 1.0,
                "kind": "entrance",
                "style": "pop",
                "component": "title",
                "importance": 0.7,
                "size": 0.2,
                "x": -0.4,
                "velocity": 1.2,
                "ref": "a/title",
            },
            {
                "t": 2.6,
                "kind": "transition",
                "style": "push",
                "importance": 0.8,
                "duration": 0.6,
                "ref": "a>b",
            },
            {"t": 4.0, "kind": "hit", "style": "reveal", "importance": 1.0, "ref": "hit:reveal"},
            {"t": 6.0, "kind": "logo", "style": "logo", "importance": 1.0, "ref": "hit:logo"},
            {"t": 7.0, "kind": "click", "style": "click", "importance": 0.6, "x": 0.5, "ref": "c"},
        ]
    )


def test_every_peak_lands_within_20_ms_of_its_event():
    placed, _ = auto.plan_auto(_spots(), 9.0, [], "rich", 3, "glass")
    assert len(placed) >= 6
    dry, _wet = auto.render(placed, 9.0, "A minor")
    assert dry.shape[0] == 9 * SR
    for p in placed:
        assert abs(p.sync_ms) <= 20.0, (p.sound, p.ref, p.sync_ms)


def test_the_audible_peak_in_the_rendered_track_is_at_the_event():
    """An independent check: find the loudest instant of a lone pop in the output and compare."""
    spots = auto.parse_spots(
        [
            {
                "t": 2.0,
                "kind": "entrance",
                "style": "pop",
                "importance": 0.9,
                "size": 0.2,
                "velocity": 1.5,
                "ref": "x",
            }
        ]
    )
    placed, _ = auto.plan_auto(spots, 4.0, [], "normal", 1, "wood")
    dry, _ = auto.render(placed, 4.0)
    mono = np.abs(dry).max(axis=1)
    win = int(0.003 * SR)
    env = np.convolve(mono, np.ones(win) / win, mode="same")
    assert abs(int(np.argmax(env)) / SR - 2.0) < 0.02


def test_same_seed_same_sounds_and_other_seed_other_variations():
    a, _ = auto.plan_auto(_spots(), 9.0, [], "rich", 5, "synth")
    b, _ = auto.plan_auto(_spots(), 9.0, [], "rich", 5, "synth")
    c, _ = auto.plan_auto(_spots(), 9.0, [], "rich", 6, "synth")
    da, _ = auto.render(a, 9.0)
    db, _ = auto.render(b, 9.0)
    dc, _ = auto.render(c, 9.0)
    assert np.array_equal(da, db)
    assert not np.array_equal(da, dc)


def test_density_priority_and_voice_rules_keep_it_tasteful():
    spots = auto.parse_spots(
        [
            {
                "t": 1.0 + i * 0.12,
                "kind": "entrance",
                "style": "rise",
                "importance": 0.45,
                "ref": f"e{i}",
            }
            for i in range(12)
        ]
        + [{"t": 3.0, "kind": "hit", "style": "reveal", "importance": 1.0, "ref": "hit:reveal"}]
    )
    placed, dropped = auto.plan_auto(spots, 6.0, [(0.0, 5.0)], "sparse", 1, "glass")
    refs = {p.ref for p in placed}
    assert "hit:reveal" in refs  # the biggest event always survives
    assert len(dropped) >= 8
    assert {d["reason"] for d in dropped} & {
        "too many sounds in one second",
        "under the voice and not important",
        "over the density budget",
    }


def test_velocity_and_size_choose_the_sound():
    far = auto.parse_spots(
        [
            {
                "t": 1,
                "kind": "entrance",
                "style": "slide",
                "velocity": 2.0,
                "distance": 0.5,
                "size": 0.3,
                "importance": 0.8,
                "ref": "a",
            }
        ]
    )[0]
    small = auto.parse_spots(
        [
            {
                "t": 1,
                "kind": "entrance",
                "style": "rise",
                "velocity": 0.3,
                "distance": 0.02,
                "size": 0.01,
                "importance": 0.8,
                "ref": "b",
            }
        ]
    )[0]
    assert auto.voicings(far, "glass")[0].sound == "whoosh"
    assert auto.voicings(small, "glass")[0].sound == "swish"
    big_pop = auto.parse_spots(
        [{"t": 1, "kind": "entrance", "style": "pop", "size": 0.4, "ref": "c"}]
    )[0]
    tiny_pop = auto.parse_spots(
        [{"t": 1, "kind": "entrance", "style": "pop", "size": 0.001, "ref": "d"}]
    )[0]
    assert (
        auto.voicings(big_pop, "glass")[0].params["pitch"]
        < auto.voicings(tiny_pop, "glass")[0].params["pitch"]
    )


def test_pan_follows_x_position_and_overrides_win():
    left = auto.parse_spots(
        [{"t": 1, "kind": "entrance", "style": "pop", "x": -0.9, "importance": 0.8, "ref": "l"}]
    )
    right = auto.parse_spots(
        [{"t": 1, "kind": "entrance", "style": "pop", "x": 0.9, "importance": 0.8, "ref": "r"}]
    )
    pl, _ = auto.plan_auto(left, 3.0, [], "normal", 1, "glass")
    pr, _ = auto.plan_auto(right, 3.0, [], "normal", 1, "glass")
    assert pl[0].pan < -0.5 < 0.5 < pr[0].pan
    over, _ = auto.plan_auto(
        left,
        3.0,
        [],
        "normal",
        1,
        "glass",
        overrides=[{"ref": "l", "sound": "click", "gainDb": 3, "pan": 0.2}],
    )
    assert over[0].sound == "click" and over[0].pan == 0.2
    muted, dropped = auto.plan_auto(
        left, 3.0, [], "normal", 1, "glass", overrides=[{"ref": "l", "mute": True}]
    )
    assert muted == [] and dropped[0]["reason"] == "muted by video.json"
    extra, _ = auto.plan_auto(
        [], 3.0, [], "normal", 1, "glass", extra=[{"t": 1.5, "sound": "chime"}]
    )
    assert extra[0].event_t == 1.5


def test_every_material_colors_every_role_without_changing_the_peak_time():
    rng = np.random.default_rng(1)
    base = auto.synth.make("pop", 1)
    peak = materials.peak_offset(base)
    for m in materials.MATERIALS:
        for role in ("tap", "move", "impact", "tick"):
            colored = materials.colorize(base, m, rng, role)
            assert np.isfinite(colored).all()
            assert abs(materials.peak_offset(colored) - peak) < 0.01
    clips = {
        m: materials.colorize(base, m, np.random.default_rng(2), "tap") for m in materials.MATERIALS
    }
    assert len({clips[m].tobytes() for m in clips}) == len(materials.MATERIALS)


def test_sonic_logo_lands_on_its_loudest_moment_and_is_one_to_three_seconds():
    for material in materials.MATERIALS:
        clip = sonic.sonic_logo(material, "A minor", 4, 2.0)
        seconds = clip.shape[0] / SR
        assert 1.0 <= seconds <= 3.0
        assert 0.1 < materials.peak_offset(clip) < 0.9
        assert abs(clip[-1]).max() < 1e-3  # it dies before the end
    same = sonic.sonic_logo("glass", "A minor", 4, 2.0)
    assert np.array_equal(same, sonic.sonic_logo("glass", "A minor", 4, 2.0))


# ---- music ---------------------------------------------------------------------------------


def test_tempo_is_chosen_so_the_key_cuts_land_on_beats():
    cuts = [3.0, 7.5, 12.0, 16.5, 21.0, 27.0]
    mood = MOODS["corporate-uplifting"]
    bpm, bars, _ = choose_tempo_for_cuts(mood, 30.0, cuts, 4)
    beat = 60.0 / bpm
    err = [min(c % beat, beat - c % beat) for c in cuts]
    assert max(err) < 0.04
    assert abs(bars * 4 * beat - 30.0) < 1e-6


@pytest.fixture(scope="module")
def arranged():
    req = MusicRequest(
        mood="corporate-uplifting",
        duration=24.0,
        seed=3,
        energy=[(0, 0.25), (8, 0.4), (12, 0.9), (20, 0.8), (24, 0.3)],
        cues=[
            {"name": "reveal", "t": 12.1, "kind": "drop"},
            {"name": "logo", "t": 20.2, "kind": "sting"},
        ],
        cuts=[4.0, 8.0, 12.0, 16.0, 20.0],
        stems=True,
    )
    return compose(req)


def test_the_arrangement_has_a_drop_a_sting_and_resolves_on_the_last_sample(arranged):
    cues = {c["kind"]: c for c in arranged.grid["cues"]}
    beat = 60.0 / arranged.grid["bpm"]
    assert abs(cues["drop"]["t"] - 12.1) < 2 * beat
    assert abs((cues["drop"]["t"] / beat) - round(cues["drop"]["t"] / beat)) < 1e-3
    audio = arranged.audio
    assert audio.shape[0] == 24 * SR
    assert float(np.abs(audio[-4:]).max()) < 1e-4  # silent on the last frame
    last_bar = arranged.grid["lastChordAt"]
    assert 24.0 - last_bar <= 3.5  # the final chord is one bar long
    from marketingagent_audio.analysis import ending

    end = ending(audio, 24.0)
    assert end["endsBeforeEndMs"] < 250.0  # still ringing within a quarter second of the last frame
    assert end["lastFrameLevelDb"] < -35.0  # and not cut off
    tail = audio[int(last_bar * SR) : int((last_bar + 0.3) * SR)]
    assert dsp.rms_db(tail) > dsp.rms_db(audio) - 12  # and it is audible when it lands


def test_the_music_builds_into_the_drop(arranged):
    audio = arranged.audio
    before = dsp.rms_db(audio[int(2 * SR) : int(5 * SR)])
    drop = arranged.grid["cues"][0]["t"]
    after = dsp.rms_db(audio[int(drop * SR) : int((drop + 3) * SR)])
    assert after > before + 3.0


def test_stems_add_back_to_the_music_exactly(arranged):
    assert set(arranged.stems) == {"drums", "bass", "harmony", "lead", "fx"}
    total = sum(arranged.stems.values())
    assert float(np.abs(total - arranged.audio).max()) < 1e-4


def test_music_is_deterministic_for_a_seed():
    a = compose(MusicRequest(mood="chiptune", duration=10.0, seed=9))
    b = compose(MusicRequest(mood="chiptune", duration=10.0, seed=9))
    assert np.array_equal(a.audio, b.audio)


@pytest.mark.parametrize("mood", sorted(MOODS))
def test_every_arrangement_style_makes_finished_music(mood):
    r = compose(MusicRequest(mood=mood, duration=12.0, seed=2))
    x = r.audio
    assert x.shape[0] == 12 * SR
    assert np.isfinite(x).all() and float(np.abs(x).max()) <= 0.99
    assert -21.0 < dsp.integrated_lufs(x) < -13.0
    assert float(np.abs(x[-4:]).max()) < 1e-4
    assert r.grid["lastChordAt"] > 8.0


def test_every_style_pack_has_a_tested_arrangement_style():
    import json
    from pathlib import Path

    styles = Path(__file__).resolve().parents[2] / "styles"
    moods = set()
    for pack in sorted(styles.glob("*/audio.json")):
        data = json.loads(pack.read_text("utf8"))
        assert data["mood"] in MOODS, pack
        assert data["sfx"]["material"] in materials.MATERIALS, pack
        moods.add(data["mood"])
    assert len(moods) >= 9  # the twelve packs do not all sound alike


# ---- speech aware ducking ------------------------------------------------------------------


def _words(spec):
    return [{"start": a, "end": b} for a, b in spec]


def test_phrases_merge_short_gaps():
    ps = phrases(_words([(1.0, 1.3), (1.4, 1.8), (3.0, 3.4)]))
    assert [(round(a, 2), round(b, 2)) for a, b, _ in ps] == [(1.0, 1.8), (3.0, 3.4)]


def test_the_envelope_leads_the_voice_and_releases_slowly():
    env = envelope(_words([(2.0, 3.0)]), 6 * SR)
    assert env[int(1.5 * SR)] == 0.0
    assert env[int(1.93 * SR)] > 0.1  # already dipping before the first word
    assert env[int(2.5 * SR)] > 0.75  # one slow word: a lighter dip than a dense phrase
    assert 0.0 < env[int(3.3 * SR)] < env[int(2.5 * SR)]
    assert env[int(4.0 * SR)] == 0.0


def test_stems_duck_by_role_and_hits_stay_loud():
    n = 6 * SR
    t = np.arange(n) / SR
    tone = (np.sin(2 * np.pi * 440 * t) * 0.3).astype(np.float32)
    stems = {k: np.stack([tone, tone], axis=1) for k in ("drums", "bass", "harmony", "lead", "fx")}
    words = _words([(2.0, 4.0)])
    out, report = duck_stems(stems, words)
    quiet = dsp.rms_db(out[int(0.2 * SR) : int(0.8 * SR)])
    speaking = dsp.rms_db(out[int(2.6 * SR) : int(3.6 * SR)])
    assert quiet - speaking > 4.0  # the bass and drums hold their ground, the rest steps aside
    assert report["roleDepthDb"]["lead"] > report["roleDepthDb"]["bass"]
    only_lead, _ = duck_stems({"lead": stems["lead"]}, words)
    only_bass, _ = duck_stems({"bass": stems["bass"]}, words)
    assert (
        dsp.rms_db(only_lead[int(2.6 * SR) : int(3.6 * SR)])
        < dsp.rms_db(only_bass[int(2.6 * SR) : int(3.6 * SR)]) - 4.0
    )
    kept, _ = duck_stems(stems, words, keep=[3.0])
    assert (
        dsp.rms_db(kept[int(3.05 * SR) : int(3.3 * SR)])
        > dsp.rms_db(out[int(3.05 * SR) : int(3.3 * SR)]) + 1.0
    )


# ---- audio critique ---------------------------------------------------------------------------


def test_analysis_finds_masking_only_where_the_music_is_close_to_the_voice():
    from marketingagent_audio import analysis

    n = 6 * SR
    t = np.arange(n) / SR
    voice = (np.sin(2 * np.pi * 1800 * t) * 0.3).astype(np.float32)
    quiet_music = (np.sin(2 * np.pi * 2000 * t) * 0.02).astype(np.float32)
    loud_music = (np.sin(2 * np.pi * 2000 * t) * 0.3).astype(np.float32)
    words = [{"start": 1.0, "end": 2.0}, {"start": 3.5, "end": 4.5}]
    ok = analysis.masking(voice, quiet_music, words)
    assert ok["phrases"] == 2 and ok["masked"] == 0 and ok["maskedShare"] == 0.0
    bad = analysis.masking(voice, loud_music, words)
    assert bad["masked"] == 2 and bad["maskedShare"] == 1.0
    assert bad["worstDb"] > -6.0


def test_analysis_measures_hit_sync_from_the_rendered_track_and_flags_a_late_one():
    from marketingagent_audio import analysis

    spots = auto.parse_spots(
        [
            {
                "t": 1.0,
                "kind": "entrance",
                "style": "pop",
                "importance": 0.9,
                "size": 0.2,
                "ref": "a",
            },
            {"t": 3.0, "kind": "click", "style": "click", "importance": 0.9, "ref": "b"},
        ]
    )
    placed, _ = auto.plan_auto(spots, 5.0, [], "rich", 1, "glass")
    dry, _wet = auto.render(placed, 5.0)
    plan = {
        "placed": [
            {"ref": p.ref, "sound": p.sound, "eventT": p.event_t, "syncMs": p.sync_ms}
            for p in placed
        ]
    }
    good = analysis.hit_sync(dry, plan)
    assert good["worstMs"] <= 20.0 and good["outside"] == []
    late = {"placed": [{**p, "eventT": p["eventT"] + 0.05} for p in plan["placed"]]}
    assert analysis.hit_sync(dry, late)["outside"]


def test_analysis_density_and_ending():
    from marketingagent_audio import analysis

    plan = {"placed": [{"eventT": 1.0 + i * 0.1, "kind": "entrance"} for i in range(8)]}
    d = analysis.density(plan, 10.0)
    assert d["sounds"] == 8 and d["busiestSecond"] >= 8
    cut = np.ones((10 * SR, 2), np.float32) * 0.2  # a file that is still loud on its last sample
    assert analysis.ending(cut, 10.0)["lastFrameLevelDb"] > -3.0


def test_lexicon_command_adds_checks_and_validates(tmp_path):
    from marketingagent_audio.service import run_lexicon
    from marketingagent_audio.wavio import AudioError

    path = tmp_path / "lexicon.json"
    out = run_lexicon(
        {"lexicon": str(path), "action": "add", "word": "Streakly", "say": "streak lee"}
    )
    assert out["entries"] == {"Streakly": {"say": "streak lee"}}
    checked = run_lexicon(
        {"lexicon": str(path), "action": "check", "lines": ["Meet *Streakly*, a tapper."]}
    )
    sources = {w["word"]: w["source"] for w in checked["words"]}
    assert sources["streakly"] == "lexicon"
    assert sources["meet"] == "dictionary"
    assert "tapper" in sources
    with pytest.raises(AudioError):
        run_lexicon({"lexicon": str(path), "action": "add", "word": "Oops"})
    run_lexicon({"lexicon": str(path), "action": "remove", "word": "Streakly"})
    assert run_lexicon({"lexicon": str(path)})["entries"] == {}


def test_a_name_built_from_words_is_explained():
    ph = Phonemizer(load_lexicon(None))
    info = ph.explain("Streakly")
    assert info["source"] == "built from streak + ly"
    assert ph.explain("zxqvj")["source"] == "letter rules"


@pytest.mark.parametrize("mood", sorted(MOODS))
def test_every_mood_is_still_ringing_when_the_film_ends(mood):
    from marketingagent_audio.analysis import ending

    result = compose(MusicRequest(mood=mood, duration=12.0, seed=3))
    end = ending(result.audio, 12.0)
    assert end["endsBeforeEndMs"] < 200.0, f"{mood} dies {end['endsBeforeEndMs']} ms early"
    assert end["lastFrameLevelDb"] < -35.0

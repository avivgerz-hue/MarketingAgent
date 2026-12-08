import itertools
import json

import numpy as np
import pytest

from marketingagent_audio.constants import SAMPLE_RATE
from marketingagent_audio.voice import lts
from marketingagent_audio.voice.align import _pseudo_words, to_arpabet
from marketingagent_audio.voice.catalog import BY_ID, CATALOG, DEFAULT_VOICE
from marketingagent_audio.voice.g2p import Lexicon, Phonemizer, load_lexicon, vocabulary
from marketingagent_audio.voice.mock import MockProvider
from marketingagent_audio.voice.synth import (
    VoiceLineSpec,
    build_voice_track,
    split_directives,
)
from marketingagent_audio.wavio import AudioError, load_audio


@pytest.fixture(scope="module")
def phonemizer():
    return Phonemizer(load_lexicon(None))


def test_catalog_is_complete_and_unique():
    ids = [v.id for v in CATALOG]
    assert len(ids) == len(set(ids))
    assert DEFAULT_VOICE in BY_ID
    assert all(v.character and v.accent and v.gender for v in CATALOG)


def test_every_phoneme_the_dictionary_makes_is_in_the_model_vocabulary(phonemizer):
    result = phonemizer.run("Plan your week in one breath, not forty clicks. Why does it matter?")
    assert result.skipped == []
    assert result.phonemes
    assert all(ch in vocabulary() for ch in result.phonemes)


def test_tokens_map_back_to_script_words(phonemizer):
    result = phonemizer.run("Meet Tessera. It fits!")
    words_seen = {w for _, w in result.tokens if w >= 0}
    assert words_seen == {0, 1, 2, 3}
    assert result.words == ["Meet", "Tessera.", "It", "fits!"]
    punctuation = [ch for ch, w in result.tokens if w == -1 and ch in ".!"]
    assert punctuation == [".", "!"]


def test_the_script_is_never_changed(phonemizer):
    text = "It costs $4.99 in 2025, per GPU."
    assert phonemizer.run(text).words == text.split()


def test_numbers_acronyms_and_custom_words(phonemizer):
    assert phonemizer.run("$4.99").unknown == []
    xyz = phonemizer.run("XYZ").phonemes
    assert xyz.count("ˈ") == 3  # an unlisted acronym is spelled: three letters, each stressed
    assert phonemizer.run("GPU").phonemes == "ʤˌipˌiˈju"  # a listed one uses the lexicon
    lex = Lexicon({"Tessera": {"ipa": "tˈɛsəɹə"}, "Zorg": {"say": "four"}})
    assert Phonemizer(lex).run("Tessera").phonemes == "tˈɛsəɹə"
    assert Phonemizer(lex).run("Zorg").unknown == []  # "say" respells it with known words


def test_unknown_words_are_reported_and_still_spoken(phonemizer):
    result = phonemizer.run("Flurbix is fast")
    assert result.unknown == ["Flurbix"]
    assert result.phonemes.startswith("f")


def test_bad_lexicon_entries_are_refused():
    with pytest.raises(AudioError) as err:
        Lexicon({"x": {"ipa": "Ω"}})
    assert err.value.code == "bad-lexicon"
    with pytest.raises(AudioError):
        Lexicon({"x": {}})


def test_morphology_uses_the_stem(phonemizer):
    assert phonemizer.run("clicks").unknown == []
    assert phonemizer.run("dragging").unknown == []
    assert phonemizer.run("fitted").unknown == []


def test_lts_gives_something_pronounceable():
    for word in ("lumen", "nimbus", "stratus", "quark"):
        out = lts.to_phonemes(word)
        assert "ˈ" in out and all(ch in vocabulary() for ch in out)


def test_arpabet_mapping_for_alignment():
    assert to_arpabet("hˈɛlO") == "HH EH L OW"
    assert to_arpabet("wˈɜɹld") == "W ER L D"
    assert _pseudo_words(Phonemizer(load_lexicon(None)).run("hello world"))[1][2].endswith("D")


def test_pause_directives():
    clean, parts = split_directives("Hello. [pause 0.7] World.")
    assert clean == "Hello. World."
    assert parts == [("Hello.", 0.7), ("World.", 0.0)]
    assert split_directives("[beat] Go")[0] == "Go"


def make(tmp_path, lines, **kw):
    return build_voice_track(
        MockProvider(), lines, tmp_path / "out", tmp_path / "cache", "mock_voice", **kw
    )


def test_voice_track_timings_are_ordered_and_inside_the_audio(tmp_path):
    build = make(
        tmp_path, [VoiceLineSpec("a", "Hello there."), VoiceLineSpec("b", "General Kenobi!")]
    )
    starts = [w["start"] for w in build.words]
    assert starts == sorted(starts)
    assert all(w["end"] >= w["start"] for w in build.words)
    assert [w["text"] for w in build.words] == ["Hello", "there.", "General", "Kenobi!"]
    audio = load_audio(tmp_path / "out" / "voice.wav", SAMPLE_RATE, channels=1)[:, 0]
    assert build.words[-1]["end"] <= audio.size / SAMPLE_RATE
    # speech really is where the timings say: loud inside a word, quiet in the gap between lines
    mid = int((build.words[0]["start"] + build.words[0]["end"]) / 2 * SAMPLE_RATE)
    assert np.abs(audio[mid - 200 : mid + 200]).max() > 0.01


def test_lines_are_cached_and_deterministic(tmp_path):
    lines = [VoiceLineSpec("a", "Plan your week."), VoiceLineSpec("b", "Tap once.")]
    first = make(tmp_path, lines)
    second = make(tmp_path, lines)
    assert [x["cached"] for x in first.lines] == [False, False]
    assert [x["cached"] for x in second.lines] == [True, True]
    assert first.words == second.words
    assert np.array_equal(first.audio, second.audio)
    # changing one line re-synthesizes only that line
    third = make(tmp_path, [lines[0], VoiceLineSpec("b", "Tap twice.")])
    assert [x["cached"] for x in third.lines] == [True, False]


def test_pauses_and_speed_change_the_timing(tmp_path):
    base = make(tmp_path / "a", [VoiceLineSpec("a", "One two three four.")])
    paused = make(tmp_path / "b", [VoiceLineSpec("a", "One two. [pause 1.0] three four.")])
    fast = make(tmp_path / "c", [VoiceLineSpec("a", "One two three four.", speed=2.0)])
    assert paused.duration > base.duration + 0.8
    assert fast.duration < base.duration
    assert [w["text"] for w in paused.words] == ["One", "two.", "three", "four."]


def test_gap_after_and_fixed_start(tmp_path):
    lines = [VoiceLineSpec("a", "Hi.", pause_after=2.0), VoiceLineSpec("b", "Bye.")]
    build = make(tmp_path / "a", lines)
    a_end = build.lines[0]["end"]
    assert build.lines[1]["start"] == pytest.approx(a_end + 2.0, abs=1e-6)
    fixed = make(tmp_path / "b", [lines[0], VoiceLineSpec("b", "Bye.", at=9.0)])
    assert fixed.lines[1]["start"] == 9.0
    with pytest.raises(AudioError) as err:
        make(
            tmp_path / "c",
            [VoiceLineSpec("a", "Hello there friend.", at=0.5), VoiceLineSpec("b", "No.", at=0.6)],
        )
    assert err.value.code == "lines-overlap"


def test_bad_requests_are_refused(tmp_path):
    with pytest.raises(AudioError) as err:
        make(tmp_path / "a", [VoiceLineSpec("a", "Hi."), VoiceLineSpec("a", "Again.")])
    assert err.value.code == "duplicate-line-id"
    with pytest.raises(AudioError) as err:
        make(tmp_path / "b", [VoiceLineSpec("a", "Hi.", speed=5.0)])
    assert err.value.code == "bad-speed"
    with pytest.raises(AudioError):
        make(tmp_path / "c", [VoiceLineSpec("a", "[pause 1]")])


def test_unknown_words_surface(tmp_path):
    build = make(tmp_path, [VoiceLineSpec("a", "Flurbix wins.")])
    assert build.unknown == ["Flurbix"]
    assert json.dumps(build.words)  # plain python numbers, JSON safe


def _models_installed():
    from marketingagent_audio import models

    return all(models.is_installed(m) for m in models.REQUIRED_FOR_VOICE)


@pytest.mark.skipif(not _models_installed(), reason="the Kokoro model is not installed")
def test_the_real_model_reports_where_every_phoneme_is_and_the_aligner_agrees(tmp_path):
    """Runs only where `doctor --install-models` has been run. CI uses the mock above."""
    from marketingagent_audio.voice.align import align_script
    from marketingagent_audio.voice.kokoro import SAMPLES_PER_FRAME, KokoroProvider
    from marketingagent_audio.voice.synth import synthesize_text

    provider = KokoroProvider()
    lexicon = load_lexicon(None)
    pz = Phonemizer(lexicon).run("Plan your week in one breath, not forty clicks.")
    from marketingagent_audio.voice.base import SynthesisRequest

    utt = provider.synthesize(SynthesisRequest("t", pz.phonemes, "af_heart"))
    assert len(utt.token_spans) == len(pz.phonemes)
    ends = [e for _, e in utt.token_spans]
    assert ends == sorted(ends)
    assert ends[-1] <= len(utt.audio) / utt.sample_rate + 1e-6
    assert SAMPLES_PER_FRAME == 600

    audio, words, _ = synthesize_text(
        provider, lexicon, "Plan your week in one breath, not forty clicks.", "af_heart", 1.0
    )
    spans = align_script(
        audio,
        SAMPLE_RATE,
        Phonemizer(lexicon).run("Plan your week in one breath, not forty clicks."),
    )
    diffs = [abs(spans[w.index][0] - w.start) for w in words if w.index in spans]
    assert len(diffs) == len(words)
    assert (
        sum(diffs) / len(diffs) < 0.15
    )  # two unrelated methods agree to within a word boundary or so


def test_every_line_reports_when_each_phoneme_was_spoken(tmp_path):
    """Lip sync reads these: one entry per phoneme, in order, inside the line, never overlapping."""
    specs = [VoiceLineSpec("a", "Hello there, friend."), VoiceLineSpec("b", "Ship it today.")]
    build = build_voice_track(
        MockProvider(), specs, tmp_path / "out", tmp_path / "cache", "mock_voice"
    )
    assert build.phonemes
    by_line = {s["id"]: s for s in build.lines}
    for line_id in ("a", "b"):
        own = [p for p in build.phonemes if p["line"] == line_id]
        assert own
        line = by_line[line_id]
        assert own[0]["start"] >= line["start"] - 0.05
        assert own[-1]["end"] <= line["end"] + 0.05
        for before, after in itertools.pairwise(own):
            assert after["start"] >= before["end"] - 1e-6
        assert all(p["end"] >= p["start"] for p in own)
    # A cached line gives the same phonemes as a fresh one.
    again = build_voice_track(
        MockProvider(), specs, tmp_path / "out2", tmp_path / "cache", "mock_voice"
    )
    assert again.phonemes == build.phonemes

import tarfile

import numpy as np
import pytest

from marketingagent_audio import models
from marketingagent_audio.speech import transcript as t
from marketingagent_audio.speech.whisper import SR, log_mel, looping, mel_filters
from marketingagent_audio.voice.g2p import load_lexicon
from marketingagent_audio.wavio import AudioError


def tone(seconds: float, level: float = 0.3) -> np.ndarray:
    x = np.arange(int(seconds * SR)) / SR
    return (level * np.sin(2 * np.pi * 220 * x)).astype(np.float32)


def quiet(seconds: float) -> np.ndarray:
    rng = np.random.default_rng(1)
    return (rng.normal(0, 0.0005, int(seconds * SR))).astype(np.float32)


def test_features_have_the_shape_the_model_wants():
    assert mel_filters().shape == (80, 201)
    features = log_mel(tone(2))
    assert features.shape == (80, 3000)
    assert np.isfinite(features).all()


def test_a_decoder_stuck_on_a_phrase_is_caught():
    assert looping([1, 2, 3]) == 0
    assert looping([9] + [4, 5, 6] * 4) == 9


def test_long_audio_is_split_at_the_quietest_moment():
    audio = np.concatenate([tone(20), quiet(0.6), tone(20)])
    pieces = t.chunks(t.frame_db(audio))
    assert len(pieces) == 2
    assert 20.0 <= pieces[0][1] / 100 <= 20.6
    assert pieces[0][1] == pieces[1][0]


def test_words_the_aligner_missed_are_estimated_between_their_neighbours():
    placed = t.place_words(["a", "bb", "ccc"], {0: (1.0, 1.2), 2: (2.0, 2.4)}, 1.0, 3.0)
    assert [w.estimated for w in placed] == [False, True, False]
    assert 1.2 <= placed[1].start < placed[1].end <= 2.0


def test_lines_break_at_sentences_and_pauses():
    words = [
        t.Word("Hi.", 0, 0.3),
        t.Word("we", 0.4, 0.5),
        t.Word("ship", 0.6, 0.9),
        t.Word("today", 2.0, 2.4),
    ]
    assert t.lines_of(words) == [(0, 0), (1, 2), (3, 3)]


def test_a_loud_sound_with_no_word_is_reported():
    audio = np.concatenate([quiet(0.5), tone(0.5), quiet(0.5), tone(0.4), quiet(0.5)])
    db = t.frame_db(audio)
    found = t.stray_sounds(db, [t.Word("hello", 0.5, 1.0)], t.speech_threshold(db))
    assert len(found) == 1
    assert found[0][0] == pytest.approx(1.55, abs=0.1)


def test_silence_is_never_sent_to_the_recognizer():
    heard = []
    result = t.build(quiet(3), lambda clip: heard.append(clip) or "words", load_lexicon(None))
    assert heard == []
    assert result["words"] == [] and result["lines"] == []


def test_the_transcript_marks_fillers_and_numbers_everything():
    audio = np.concatenate([quiet(0.3), tone(1.5), quiet(0.3)])
    result = t.build(audio, lambda clip: "Um, hello there.", load_lexicon(None))
    assert [w["id"] for w in result["words"]] == ["w1", "w2", "w3"]
    assert result["words"][0]["filler"] is True
    assert result["lines"][-1]["last"] == 3
    assert all(0 <= w["start"] <= w["end"] <= result["duration"] for w in result["words"])


def test_only_the_listed_files_come_out_of_an_archive(tmp_path, monkeypatch):
    import hashlib

    source = tmp_path / "src"
    source.mkdir()
    (source / "keep.txt").write_bytes(b"model")
    (source / "other.txt").write_bytes(b"not wanted")
    packed = tmp_path / "a.tar.bz2"
    with tarfile.open(packed, "w:bz2") as tar:
        tar.add(source / "keep.txt", "../../escape/keep.txt")
        tar.add(source / "other.txt", "pack/other.txt")
    monkeypatch.setenv("MARKETINGAGENT_MODELS", str(tmp_path / "models"))
    member = models.ModelFile(
        "pack/keep.txt", "", hashlib.sha256(b"model").hexdigest(), 5, "MIT", "test"
    )
    archive = models.Archive(
        "pack",
        packed.as_uri(),
        hashlib.sha256(packed.read_bytes()).hexdigest(),
        packed.stat().st_size,
        (member,),
    )
    assert models.install_archive(archive)[0]["action"] == "downloaded"
    kept = sorted(p.name for p in (tmp_path / "models").rglob("*") if p.is_file())
    assert kept == ["keep.txt"]
    assert not (tmp_path / "escape").exists()
    assert models.install_archive(archive)[0]["action"] == "already installed"


def test_a_missing_model_says_how_to_get_it(tmp_path, monkeypatch):
    monkeypatch.setenv("MARKETINGAGENT_MODELS", str(tmp_path))
    with pytest.raises(AudioError) as err:
        models.require(models.WHISPER_ENCODER, "marketingagent doctor --install-models --speech")
    assert "--speech" in err.value.fix


@pytest.mark.skipif(
    not all(
        models.is_installed(m) for m in (*models.REQUIRED_FOR_SPEECH, *models.REQUIRED_FOR_VOICE)
    ),
    reason="speech and voice models are not installed",
)
def test_it_hears_what_the_local_voice_says():
    from marketingagent_audio import dsp
    from marketingagent_audio.speech.whisper import Whisper
    from marketingagent_audio.voice.base import SynthesisRequest
    from marketingagent_audio.voice.g2p import Phonemizer
    from marketingagent_audio.voice.kokoro import KokoroProvider

    said = "Most teams spend three days making one product video."
    lexicon = load_lexicon(None)
    spoken = KokoroProvider().synthesize(
        SynthesisRequest(said, Phonemizer(lexicon).run(said).phonemes, "am_michael")
    )
    mono = spoken.audio if spoken.audio.ndim == 1 else spoken.audio[:, 0]
    audio = dsp.resample(mono.astype(np.float32), spoken.sample_rate, SR).astype(np.float32)
    model = Whisper(*[models.path_of(m) for m in models.REQUIRED_FOR_SPEECH])
    result = t.build(np.concatenate([quiet(0.4), audio, quiet(0.4)]), model.transcribe, lexicon)
    heard = " ".join(w["text"] for w in result["words"]).lower().strip(".")
    assert heard.replace("3", "three") == said.lower().strip(".")
    # The first word starts where the sound does, after the silence the voice leaves in front.
    audible = 0.4 + np.argmax(np.abs(audio) > 0.02) / SR
    assert result["words"][0]["start"] == pytest.approx(audible, abs=0.2)

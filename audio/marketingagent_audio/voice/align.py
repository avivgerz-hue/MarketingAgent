"""Forced alignment with PocketSphinx (BSD): where is each known script word in this audio?

Used for providers with no native timing, and as an independent check of the final mix. The
script is the ground truth. Nothing is transcribed: the recognizer is only asked WHEN the words
we already know were spoken. Pronunciations come from our own phonemes, so invented words and
brand names align like any other.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import dsp
from ..wavio import AudioError
from .g2p import Phonemized

IPA_TO_ARPA = {
    "ɑ": "AA",
    "æ": "AE",
    "ə": "AH",
    "ɚ": "ER",
    "ɛ": "EH",
    "ɪ": "IH",
    "ᵻ": "IH",
    "i": "IY",
    "u": "UW",
    "ʊ": "UH",
    "ʌ": "AH",
    "ɔ": "AO",
    "A": "EY",
    "I": "AY",
    "O": "OW",
    "W": "AW",
    "Y": "OY",
    "ɜ": "ER",
    "b": "B",
    "d": "D",
    "f": "F",
    "h": "HH",
    "j": "Y",
    "k": "K",
    "l": "L",
    "m": "M",
    "n": "N",
    "ŋ": "NG",
    "p": "P",
    "s": "S",
    "t": "T",
    "v": "V",
    "w": "W",
    "z": "Z",
    "ʃ": "SH",
    "ʒ": "ZH",
    "θ": "TH",
    "ð": "DH",
    "ʧ": "CH",
    "ʤ": "JH",
    "ɡ": "G",
    "ɾ": "D",
    "ᵊ": "AH",
    "ɹ": "R",
}


def to_arpabet(ipa: str) -> str:
    phones: list[str] = []
    skip = False
    for i, ch in enumerate(ipa):
        if skip:
            skip = False
            continue
        if ch == "ɜ" and i + 1 < len(ipa) and ipa[i + 1] == "ɹ":
            phones.append("ER")
            skip = True
            continue
        if ch == "ɚ" and i + 1 < len(ipa) and ipa[i + 1] == "ɹ":
            phones.append("ER")
            skip = True
            continue
        if ch in IPA_TO_ARPA:
            phones.append(IPA_TO_ARPA[ch])
    return " ".join(phones)


@lru_cache(maxsize=1)
def _model_paths() -> tuple[str, str]:
    try:
        from pocketsphinx import get_model_path
    except ImportError as err:
        raise AudioError(
            "PocketSphinx is not installed, so alignment is unavailable.",
            "aligner-missing",
            "Run: uv sync inside the audio folder.",
        ) from err
    base = get_model_path()
    return f"{base}/en-us/en-us", f"{base}/en-us/cmudict-en-us.dict"


def _pseudo_words(phonemized: Phonemized) -> list[tuple[str, int, str]]:
    """(key, display word index, arpabet) for each space separated stretch of sound."""
    out: list[tuple[str, int, str]] = []
    current: list[str] = []
    current_word = -1

    def flush():
        nonlocal current
        if current and current_word >= 0:
            arpa = to_arpabet("".join(current))
            if arpa:
                out.append((f"w{len(out)}", current_word, arpa))
        current = []

    for ch, word in phonemized.tokens:
        if word < 0:
            if ch == " ":
                flush()
            continue
        if word != current_word:
            flush()
            current_word = word
        if ch == " ":
            flush()
        else:
            current.append(ch)
    flush()
    return out


def align_script(
    audio: np.ndarray, sr: int, phonemized: Phonemized, offset: float = 0.0
) -> dict[int, tuple[float, float]]:
    """Word index -> (start, end) seconds, for the whole script, found in `audio`."""
    from pocketsphinx import Decoder

    mono = audio if audio.ndim == 1 else audio.mean(axis=1)
    pcm16 = (np.clip(dsp.resample(mono.astype(np.float32), sr, 16_000), -1, 1) * 32767).astype(
        "<i2"
    )
    pseudo = _pseudo_words(phonemized)
    if not pseudo:
        return {}
    from pocketsphinx import Config

    hmm, dictionary = _model_paths()
    config = Config(hmm=hmm, dict=dictionary, loglevel="FATAL", samprate=16000)
    decoder = Decoder(config)
    for key, _, arpa in pseudo:
        decoder.add_word(key, arpa, False)
    decoder.set_align_text(" ".join(key for key, _, _ in pseudo))
    decoder.start_utt()
    decoder.process_raw(pcm16.tobytes(), False, True)
    decoder.end_utt()
    index_of = {key: word for key, word, _ in pseudo}
    spans: dict[int, list[float]] = {}
    # Nothing at all comes back when the audio cannot be matched to the words.
    for seg in decoder.seg() or []:
        word = index_of.get(seg.word)
        if word is None:
            continue
        start, end = seg.start_frame / 100.0 + offset, (seg.end_frame + 1) / 100.0 + offset
        lo, hi = spans.setdefault(word, [start, end])
        spans[word] = [min(lo, start), max(hi, end)]
    return {w: (a, b) for w, (a, b) in spans.items()}

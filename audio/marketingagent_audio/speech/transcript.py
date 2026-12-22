"""From a recording to a transcript that can be edited: words with times, lines, and stray sounds.

The recognizer says what was said, the forced aligner says when. A sound that is loud enough to be a
voice but belongs to no word (an "um" the recognizer left out, a cough, a false start) is reported
as a sound, so that an edit can remove it.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from ..voice.align import align_script
from ..voice.g2p import Lexicon, Phonemizer
from .whisper import SR

FRAME = SR // 100  # 10 ms
MAX_CHUNK = 24.0
MIN_CHUNK = 12.0
LINE_PAUSE = 0.65
LINE_WORDS = 18
MIN_SOUND = 0.22
FILLERS = {"um", "uh", "umm", "uhm", "uhh", "erm", "er", "hmm", "mm", "mhm"}


@dataclass
class Word:
    text: str
    start: float
    end: float
    estimated: bool = False


def frame_db(audio: np.ndarray) -> np.ndarray:
    """Level of every 10 ms, in dB."""
    count = len(audio) // FRAME
    if count == 0:
        return np.full(1, -120.0)
    frames = audio[: count * FRAME].reshape(count, FRAME).astype(np.float64)
    return 10 * np.log10(np.mean(frames**2, axis=1) + 1e-12)


def speech_threshold(db: np.ndarray) -> float:
    """Above this a frame may be a voice: well over the room, and not far under the loudest."""
    floor = float(np.percentile(db, 10))
    loud = float(np.percentile(db, 95))
    return max(min(floor + 12.0, loud - 12.0), loud - 32.0, -55.0)


def chunks(db: np.ndarray) -> list[tuple[int, int]]:
    """Frame ranges of at most MAX_CHUNK seconds, split at the quietest moment available."""
    total = len(db)
    longest, shortest = int(MAX_CHUNK * 100), int(MIN_CHUNK * 100)
    smooth = np.convolve(db, np.ones(25) / 25, mode="same")
    out: list[tuple[int, int]] = []
    at = 0
    while total - at > longest:
        window = smooth[at + shortest : at + longest]
        cut = at + shortest + int(np.argmin(window))
        out.append((at, cut))
        at = cut
    out.append((at, total))
    return out


def _spread(words: list[str], start: float, end: float) -> list[tuple[float, float]]:
    """Times shared out by length, for a stretch the aligner could not place."""
    weights = [len(w) + 2 for w in words]
    total = sum(weights)
    out, at = [], start
    for weight in weights:
        step = (end - start) * weight / total
        out.append((at, at + step))
        at += step
    return out


def place_words(
    words: list[str], spans: dict[int, tuple[float, float]], start: float, end: float
) -> list[Word]:
    """One timed Word per word, in order. Words with no sound of their own are estimated."""
    out: list[Word] = []
    index = 0
    while index < len(words):
        if index in spans:
            a, b = spans[index]
            out.append(Word(words[index], a, b))
            index += 1
            continue
        stop = index
        while stop < len(words) and stop not in spans:
            stop += 1
        left = out[-1].end if out else start
        right = spans[stop][0] if stop < len(words) else end
        right = max(right, left + 0.01 * (stop - index))
        shares = _spread(words[index:stop], left, right)
        for text, (a, b) in zip(words[index:stop], shares, strict=True):
            out.append(Word(text, a, b, estimated=True))
        index = stop
    return out


def stray_sounds(db: np.ndarray, words: list[Word], threshold: float) -> list[tuple[float, float]]:
    """Voice-loud stretches that no word covers."""
    free = db > threshold
    for word in words:
        free[max(0, int((word.start - 0.06) * 100)) : int((word.end + 0.08) * 100) + 1] = False
    out: list[tuple[float, float]] = []
    start = None
    for i, on in enumerate([*free.tolist(), False]):
        if on and start is None:
            start = i
        elif not on and start is not None:
            if (i - start) / 100 >= MIN_SOUND:
                out.append((start / 100, i / 100))
            start = None
    return out


def lines_of(words: list[Word]) -> list[tuple[int, int]]:
    """(first, last) word indexes of each line: a sentence, a pause, or a long run at a comma."""
    out: list[tuple[int, int]] = []
    first = 0
    for i, word in enumerate(words):
        last = i == len(words) - 1
        sentence = bool(re.search(r"[.?!][\"')\]]*$", word.text))
        pause = not last and words[i + 1].start - word.end >= LINE_PAUSE
        long = i - first + 1 >= LINE_WORDS and (word.text.endswith(",") or i - first >= 28)
        if last or sentence or pause or long:
            out.append((first, i))
            first = i + 1
    return out


def is_filler(text: str) -> bool:
    return re.sub(r"[^a-z]", "", text.lower()) in FILLERS


def build(
    audio: np.ndarray,
    recognise: Callable[[np.ndarray], str],
    lexicon: Lexicon,
    progress: Callable[[int, int], None] = lambda done, total: None,
) -> dict:
    """The transcript of 16 kHz mono audio. `recognise` turns one chunk into text."""
    duration = len(audio) / SR
    db = frame_db(audio)
    threshold = speech_threshold(db)
    phonemizer = Phonemizer(lexicon)
    pieces = chunks(db)
    words: list[Word] = []
    for n, (a, b) in enumerate(pieces):
        progress(n, len(pieces))
        voiced = np.flatnonzero(db[a:b] > threshold)
        # Nothing loud enough to be a voice: the recognizer would only invent words.
        if len(voiced) < 15:
            continue
        clip = audio[a * FRAME : b * FRAME]
        text = recognise(clip)
        if not any(ch.isalnum() for ch in text):
            continue
        phonemized = phonemizer.run(text)
        offset = a / 100
        spans = align_script(clip, SR, phonemized, offset)
        first, last = offset + voiced[0] / 100, offset + (voiced[-1] + 1) / 100
        placed = place_words(phonemized.words, spans, first, last)
        words += [w for w in placed if any(ch.isalnum() for ch in w.text)]
    progress(len(pieces), len(pieces))

    lines = lines_of(words)
    return {
        "version": 1,
        "duration": round(duration, 3),
        "language": "en",
        "words": [
            {
                "id": f"w{i + 1}",
                "text": w.text,
                "start": round(w.start, 3),
                "end": round(min(w.end, duration), 3),
                **({"estimated": True} if w.estimated else {}),
                **({"filler": True} if is_filler(w.text) else {}),
            }
            for i, w in enumerate(words)
        ],
        "lines": [
            {
                "id": f"L{n + 1}",
                "start": round(words[a].start, 3),
                "end": round(min(words[b].end, duration), 3),
                "first": a + 1,
                "last": b + 1,
                "text": " ".join(w.text for w in words[a : b + 1]),
            }
            for n, (a, b) in enumerate(lines)
        ],
        "sounds": [
            {"id": f"s{n + 1}", "start": round(a, 3), "end": round(b, 3)}
            for n, (a, b) in enumerate(stray_sounds(db, words, threshold))
        ],
    }

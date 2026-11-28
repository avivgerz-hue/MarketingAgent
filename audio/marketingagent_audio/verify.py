"""Sync verification: align the finished mix against the script and measure how far words drift.

PocketSphinx knows nothing about our synthesis. It listens to the audio it is given and says when
each known script word starts. We compare that on the final mix with the same alignment of the
clean voice stem, so the number answers one question: did mixing, ducking, padding or encoding
move the speech relative to the captions? A second number compares the aligner with the voice
model's own timings, which differ by a constant that comes from where each method puts a word
boundary (it is reported, and removed from the drift).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from .constants import SAMPLE_RATE
from .voice.align import align_script
from .voice.g2p import Phonemizer, load_lexicon
from .wavio import load_audio

WINDOW_PAD = 0.4
"""Seconds of audio around a voice line that the aligner may use. Wide enough for a word that is
late, narrow enough that a whoosh or a hit in the next gap cannot be mistaken for speech."""


def _align(
    audio_path: Path, words: list[dict], lexicon_path: str | None
) -> dict[int, tuple[float, float]]:
    """Word index -> (start, end) in the file, found one voice line at a time.

    A line is aligned inside its own window only. Aligning the whole file at once lets any loud
    event in a silence (a transition effect, a hit) pull the next word early, which would be
    reported as drift that does not exist.
    """
    mono = load_audio(audio_path, SAMPLE_RATE, channels=1)[:, 0]
    lexicon = load_lexicon(lexicon_path)
    groups: dict[str, list[int]] = {}
    for i, w in enumerate(words):
        groups.setdefault(str(w.get("line", "")), []).append(i)
    found: dict[int, tuple[float, float]] = {}
    for indices in groups.values():
        first, last = words[indices[0]], words[indices[-1]]
        a = max(0.0, float(first["start"]) - WINDOW_PAD)
        b = min(mono.size / SAMPLE_RATE, float(last["end"]) + WINDOW_PAD)
        text = " ".join(str(words[i]["text"]) for i in indices)
        phonemized = Phonemizer(lexicon).run(text)
        spans = align_script(
            mono[int(a * SAMPLE_RATE) : int(b * SAMPLE_RATE)], SAMPLE_RATE, phonemized, offset=a
        )
        for local, span in spans.items():
            found[indices[local]] = span
    return found


def verify_sync(
    mix_path: str | Path,
    words: list[dict],
    stem_path: str | Path | None = None,
    lexicon_path: str | None = None,
) -> dict:
    mix_spans = _align(Path(mix_path), words, lexicon_path)
    ref = np.array([float(w["start"]) for w in words])
    mix = np.array([mix_spans[i][0] if i in mix_spans else np.nan for i in range(len(words))])
    raw = mix - ref
    result: dict = {
        "words": len(words),
        "aligned": int(np.isfinite(mix).sum()),
        "rawMeanAbsMs": round(float(np.nanmean(np.abs(raw)) * 1000), 1),
        "rawMedianMs": round(float(np.nanmedian(raw) * 1000), 1),
    }
    if stem_path:
        stem_spans = _align(Path(stem_path), words, lexicon_path)
        stem = np.array(
            [stem_spans[i][0] if i in stem_spans else np.nan for i in range(len(words))]
        )
        drift = mix - stem
        result.update(
            {
                "driftMeanAbsMs": round(float(np.nanmean(np.abs(drift)) * 1000), 1),
                "driftMedianMs": round(float(np.nanmedian(drift) * 1000), 1),
                "driftMaxMs": round(float(np.nanmax(np.abs(drift)) * 1000), 1),
                "alignerBiasMs": round(float(np.nanmedian(stem - ref) * 1000), 1),
            }
        )
        result["pass"] = bool(result["driftMeanAbsMs"] < 80.0)
    else:
        result["pass"] = bool(result["rawMeanAbsMs"] < 80.0)
    return result

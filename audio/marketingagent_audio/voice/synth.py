"""Per-line synthesis: script in, a voice track and word timestamps out.

Lines are split into sentences (better prosody, hard limits respected), synthesized one at a time,
trimmed of the model's own silence, and joined with pauses that WE control. Each line is cached by
a hash of everything that affects it, so editing one line re-synthesizes only that line.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .. import dsp
from ..constants import SAMPLE_RATE
from ..wavio import AudioError, load_audio, write_wav
from .base import SynthesisRequest, Utterance, VoiceProvider
from .g2p import Lexicon, Phonemized, Phonemizer, load_lexicon

SENTENCE_GAP = 0.24
DEFAULT_LINE_GAP = 0.35
DEFAULT_LEAD_IN = 0.30
LINE_LOUDNESS_LUFS = -21.0
PAUSE_RE = re.compile(r"\[\s*(?:pause|beat)\s*([0-9]*\.?[0-9]+)?\s*s?\s*\]", re.I)
SENTENCE_SPLIT = re.compile(r"(?<=[.!?…])\s+(?=[\"“(]?[A-Z0-9])")
SILENCE_DB = -52.0


@dataclass
class WordTiming:
    text: str
    index: int
    start: float
    end: float


@dataclass
class LineResult:
    id: str
    text: str
    audio: np.ndarray
    words: list[WordTiming]
    unknown: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    cached: bool = False


def split_directives(text: str) -> tuple[str, list[tuple[str, float]]]:
    """Separate [pause 0.5] markers from the words. Returns clean text and (text, pause) parts."""
    parts: list[tuple[str, float]] = []
    last = 0
    for match in PAUSE_RE.finditer(text):
        chunk = text[last : match.start()].strip()
        pause = float(match.group(1)) if match.group(1) else 0.5
        if chunk:
            parts.append((chunk, pause))
        elif parts:
            parts[-1] = (parts[-1][0], parts[-1][1] + pause)
        last = match.end()
    tail = text[last:].strip()
    if tail:
        parts.append((tail, 0.0))
    clean = " ".join(chunk for chunk, _ in parts)
    return clean, parts


def sentences(text: str) -> list[str]:
    return [s for s in SENTENCE_SPLIT.split(text) if s.strip()]


def _trim(utt: Utterance) -> tuple[np.ndarray, float, float]:
    """Trim the model's lead and tail silence. Returns audio, start offset, end offset (seconds)."""
    audio = utt.audio
    sr = utt.sample_rate
    spans = utt.token_spans or []
    if not spans:
        return audio, 0.0, len(audio) / sr
    t_start = spans[0][0]
    t_end = spans[-1][1]
    block = max(1, int(0.005 * sr))
    n_blocks = len(audio) // block
    level = 20 * np.log10(
        np.maximum(
            np.sqrt((audio[: n_blocks * block].reshape(n_blocks, block) ** 2).mean(axis=1)), 1e-9
        )
    )
    loud = np.where(level > SILENCE_DB)[0]
    if loud.size:
        first = max(0.0, loud[0] * block / sr - 0.03)
        last = min(len(audio) / sr, (loud[-1] + 1) * block / sr + 0.06)
    else:
        first, last = 0.0, len(audio) / sr
    first = min(first, t_start)
    last = max(last, t_end) if loud.size else last
    return audio[int(first * sr) : int(last * sr)], first, last


def _word_times(
    phonemized: Phonemized, spans: list[tuple[float, float]], offset: float
) -> dict[int, tuple[float, float]]:
    times: dict[int, list[float]] = {}
    index_of_token = 0
    for (_, word), (start, end) in zip(phonemized.tokens, spans, strict=False):
        index_of_token += 1
        if word < 0:
            continue
        lo, hi = times.setdefault(word, [start, end])
        times[word] = [min(lo, start), max(hi, end)]
    return {w: (a - offset, b - offset) for w, (a, b) in times.items()}


def line_key(
    provider: VoiceProvider,
    voice: str,
    speed: float,
    emotion: float | None,
    text: str,
    lexicon_hash: str,
) -> str:
    blob = json.dumps(
        [
            provider.fingerprint(),
            voice,
            round(speed, 4),
            emotion,
            text,
            lexicon_hash,
            "line-v5-phonemes",
        ],
        ensure_ascii=False,
    )
    return hashlib.sha256(blob.encode()).hexdigest()[:20]


def lexicon_hash(lexicon: Lexicon) -> str:
    blob = json.dumps(lexicon.custom, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode()).hexdigest()[:12]


def synthesize_text(
    provider: VoiceProvider,
    lexicon: Lexicon,
    text: str,
    voice: str,
    speed: float,
    emotion: float | None = None,
) -> tuple[np.ndarray, list[WordTiming], Phonemized]:
    """Synthesize one line to 48 kHz mono audio and word times relative to the line start."""
    clean, parts = split_directives(text)
    if not clean:
        raise AudioError("A voice line has no words in it.", "empty-line")
    phonemizer = Phonemizer(lexicon)
    all_words = clean.split()
    timings: dict[int, tuple[float, float]] = {}
    pieces: list[np.ndarray] = []
    cursor = 0.0
    word_base = 0
    merged = Phonemized(words=all_words)
    for part_text, pause in parts:
        sents = sentences(part_text) or [part_text]
        for s_index, sent in enumerate(sents):
            pz = phonemizer.run(sent)
            merged.unknown += pz.unknown
            merged.skipped += pz.skipped
            if not pz.phonemes.strip():
                word_base += len(pz.words)
                continue
            request = SynthesisRequest(sent, pz.phonemes, voice, speed, emotion)
            utt = provider.synthesize(request)
            if utt.token_spans is None:
                raise AudioError(
                    f"The {provider.name} voice does not give timings; use align_script instead.",
                    "no-native-timing",
                )
            audio24, first, _ = _trim(utt)
            audio = dsp.resample(audio24, utt.sample_rate, SAMPLE_RATE)
            for w, (a, b) in _word_times(pz, utt.token_spans, first).items():
                timings[word_base + w] = (cursor + a, cursor + b)
            kept = utt.tokens if utt.tokens is not None else list(pz.phonemes)
            for ch, (a, b) in zip(kept, utt.token_spans, strict=False):
                merged.phoneme_spans.append((ch, cursor + a - first, cursor + b - first))
            for w in pz.silent_words:
                prev = [timings[k][1] for k in sorted(timings) if k < word_base + w]
                at = prev[-1] if prev else cursor
                timings[word_base + w] = (at, at)
            word_base += len(pz.words)
            pieces.append(audio)
            cursor += len(audio) / SAMPLE_RATE
            gap = SENTENCE_GAP if s_index < len(sents) - 1 else pause
            if gap > 0:
                pieces.append(np.zeros(int(gap * SAMPLE_RATE), dtype=np.float32))
                cursor += gap
    if not pieces:
        raise AudioError("Nothing could be spoken in this line.", "empty-line")
    voice_audio = np.concatenate(pieces)
    # drop a trailing explicit pause: the line gap is applied by the track builder
    words = [
        WordTiming(
            all_words[i].replace("*", ""), i, round(timings[i][0], 4), round(timings[i][1], 4)
        )
        for i in range(len(all_words))
        if i in timings
    ]
    merged.unknown = sorted(set(merged.unknown), key=str.lower)
    merged.skipped = sorted(set(merged.skipped))
    voice_audio = _level_and_fade(voice_audio)
    return voice_audio, words, merged


def _level_and_fade(audio: np.ndarray) -> np.ndarray:
    padded = audio
    if len(padded) < int(0.5 * SAMPLE_RATE):
        padded = np.concatenate(
            [padded, np.zeros(int(0.5 * SAMPLE_RATE) - len(padded), np.float32)]
        )
    loud = dsp.integrated_lufs(padded, SAMPLE_RATE)
    gain_db = float(np.clip(LINE_LOUDNESS_LUFS - loud, -9.0, 9.0)) if loud > -60 else 0.0
    out = audio * dsp.db_to_lin(gain_db)
    peak = float(np.abs(out).max()) if out.size else 0.0
    if peak > 0.89:
        out = out * (0.89 / peak)
    return dsp.fade(out.astype(np.float32), SAMPLE_RATE, 0.004, 0.012)


@dataclass
class VoiceLineSpec:
    id: str
    text: str
    voice: str | None = None
    speed: float | None = None
    pause_after: float | None = None
    at: float | None = None
    emotion: float | None = None


@dataclass
class VoiceBuild:
    audio: np.ndarray
    words: list[dict[str, object]]
    lines: list[dict[str, object]]
    unknown: list[str]
    skipped: list[str]
    duration: float
    phonemes: list[dict[str, object]] = field(default_factory=list)


def build_voice_track(
    provider: VoiceProvider,
    specs: list[VoiceLineSpec],
    out_dir: Path,
    cache_dir: Path,
    default_voice: str,
    default_speed: float = 1.0,
    gap: float = DEFAULT_LINE_GAP,
    lead_in: float = DEFAULT_LEAD_IN,
    lexicon: Lexicon | None = None,
    aligner=None,
) -> VoiceBuild:
    """Synthesize every line (using the cache), place them on one timeline, write the stem."""
    lexicon = lexicon or load_lexicon(None)
    lex_hash = lexicon_hash(lexicon)
    cache_dir.mkdir(parents=True, exist_ok=True)
    ids = [s.id for s in specs]
    if len(set(ids)) != len(ids):
        raise AudioError("Voice line ids must be unique.", "duplicate-line-id")
    cursor = lead_in
    track = np.zeros(int((lead_in + 1) * SAMPLE_RATE), dtype=np.float32)
    flat_words: list[dict[str, object]] = []
    flat_phonemes: list[dict[str, object]] = []
    summaries: list[dict[str, object]] = []
    unknown: set[str] = set()
    skipped: set[str] = set()
    for spec in specs:
        voice = spec.voice or default_voice
        speed = float(spec.speed or default_speed)
        if not 0.5 <= speed <= 2.0:
            raise AudioError(f'Line "{spec.id}" has speed {speed}; use 0.5 to 2.0.', "bad-speed")
        key = line_key(provider, voice, speed, spec.emotion, spec.text, lex_hash)
        wav_path, json_path = cache_dir / f"{key}.wav", cache_dir / f"{key}.json"
        cached = wav_path.exists() and json_path.exists()
        if cached:
            audio = load_audio(wav_path, SAMPLE_RATE, channels=1)[:, 0]
            meta = json.loads(json_path.read_text("utf8"))
            words = [WordTiming(**w) for w in meta["words"]]
            line_unknown, line_skipped = meta["unknown"], meta["skipped"]
            line_phonemes = [tuple(p) for p in meta.get("phonemes", [])]
        else:
            if provider.native_timing:
                audio, words, pz = synthesize_text(
                    provider, lexicon, spec.text, voice, speed, spec.emotion
                )
            else:
                audio, words, pz = synthesize_aligned(
                    provider, lexicon, spec.text, voice, speed, spec.emotion, aligner
                )
            line_unknown, line_skipped = pz.unknown, pz.skipped
            line_phonemes = [
                (ch, round(a, 4), round(b, 4)) for ch, a, b in getattr(pz, "phoneme_spans", [])
            ]
            write_wav(wav_path, audio, SAMPLE_RATE, 24)
            # always continue from what is on disk, so a fresh line and a cached one are identical
            audio = load_audio(wav_path, SAMPLE_RATE, channels=1)[:, 0]
            json_path.write_text(
                json.dumps(
                    {
                        "words": [w.__dict__ for w in words],
                        "unknown": line_unknown,
                        "skipped": line_skipped,
                        "phonemes": line_phonemes,
                    },
                    ensure_ascii=False,
                ),
                "utf8",
            )
        start = spec.at if spec.at is not None else cursor
        if spec.at is not None and spec.at < cursor - 1e-6:
            raise AudioError(
                f'Line "{spec.id}" starts at {spec.at:.2f}s but the line before it runs '
                f"until {cursor:.2f}s.",
                "lines-overlap",
                "Move it later, shorten the previous line, or remove its explicit start.",
            )
        end = start + len(audio) / SAMPLE_RATE
        need = int(np.ceil((end + 1.0) * SAMPLE_RATE))
        if need > track.shape[0]:
            track = np.concatenate([track, np.zeros(need - track.shape[0], dtype=np.float32)])
        dsp.add_at(track, audio, start)
        for w in words:
            flat_words.append(
                {
                    "text": w.text,
                    "start": round(start + w.start, 4),
                    "end": round(start + w.end, 4),
                    "line": spec.id,
                    "index": w.index,
                }
            )
        for ch, a, b in line_phonemes:
            flat_phonemes.append(
                {
                    "p": ch,
                    "start": round(start + a, 4),
                    "end": round(start + b, 4),
                    "line": spec.id,
                }
            )
        summaries.append(
            {
                "id": spec.id,
                "text": spec.text,
                "voice": voice,
                "speed": speed,
                "start": round(start, 4),
                "end": round(end, 4),
                "cached": cached,
                "unknownWords": line_unknown,
            }
        )
        unknown.update(line_unknown)
        skipped.update(line_skipped)
        pause_after = spec.pause_after if spec.pause_after is not None else gap
        cursor = end + pause_after
    total = max(w["end"] for w in flat_words) if flat_words else lead_in  # type: ignore[type-var]
    track = track[: int((float(total) + 0.5) * SAMPLE_RATE)]
    out_dir.mkdir(parents=True, exist_ok=True)
    write_wav(out_dir / "voice.wav", track, SAMPLE_RATE, 24)
    return VoiceBuild(
        track,
        flat_words,
        summaries,
        sorted(unknown, key=str.lower),
        sorted(skipped),
        float(total),
        flat_phonemes,
    )


def synthesize_aligned(provider, lexicon, text, voice, speed, emotion, aligner):
    """For providers with no native timing (Chatterbox): synthesize, then force align the script."""
    from .align import align_script

    clean, _ = split_directives(text)
    pz = Phonemizer(lexicon).run(clean)
    utt = provider.synthesize(SynthesisRequest(clean, pz.phonemes, voice, speed, emotion))
    audio = dsp.resample(utt.audio, utt.sample_rate, SAMPLE_RATE)
    audio = _level_and_fade(audio)
    spans = align_script(audio, SAMPLE_RATE, pz)
    words = [
        WordTiming(pz.words[i], i, round(a, 4), round(b, 4)) for i, (a, b) in sorted(spans.items())
    ]
    return audio, words, pz

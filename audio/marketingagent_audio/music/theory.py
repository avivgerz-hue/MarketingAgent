"""Just enough music theory: keys, Roman numeral chords, voice leading, scales."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..wavio import AudioError

PITCH_CLASS = {
    "C": 0,
    "C#": 1,
    "DB": 1,
    "D": 2,
    "D#": 3,
    "EB": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "GB": 6,
    "G": 7,
    "G#": 8,
    "AB": 8,
    "A": 9,
    "A#": 10,
    "BB": 10,
    "B": 11,
}
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
MODES = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
    "mixolydian": [0, 2, 4, 5, 7, 9, 10],
    "phrygian": [0, 1, 3, 5, 7, 8, 10],
    "lydian": [0, 2, 4, 6, 7, 9, 11],
}
NUMERALS = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7}
CHORD_RE = re.compile(
    r"^(?P<acc>[b#]?)(?P<num>VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(?P<ext>.*)$"
)


@dataclass(frozen=True)
class Key:
    tonic: int
    mode: str

    @property
    def name(self) -> str:
        return f"{NAMES[self.tonic]} {self.mode}"

    @property
    def is_minor(self) -> bool:
        return self.mode in ("minor", "dorian", "phrygian")


def parse_key(text: str) -> Key:
    parts = text.strip().split()
    if not parts:
        raise AudioError("Empty key.", "bad-key")
    tonic = PITCH_CLASS.get(parts[0].upper().replace("♯", "#").replace("♭", "B"))
    if tonic is None:
        raise AudioError(
            f'Unknown key "{text}".', "bad-key", 'Try "A minor", "Eb major", "D dorian".'
        )
    mode = parts[1].lower() if len(parts) > 1 else "major"
    if mode == "min":
        mode = "minor"
    if mode == "maj":
        mode = "major"
    if mode not in MODES:
        raise AudioError(f'Unknown mode "{mode}".', "bad-key", f"Modes: {', '.join(MODES)}.")
    return Key(tonic, mode)


@dataclass(frozen=True)
class Chord:
    symbol: str
    root: int  # pitch class
    intervals: tuple[int, ...]

    def tones(self, root_midi: int) -> list[int]:
        return [root_midi + i for i in self.intervals]


def parse_chord(symbol: str, key: Key) -> Chord:
    m = CHORD_RE.match(symbol)
    if not m:
        raise AudioError(
            f'Cannot read chord "{symbol}".',
            "bad-chord",
            'Use Roman numerals: "I", "vi", "IV7", "ii7".',
        )
    numeral, ext, acc = m.group("num"), m.group("ext"), m.group("acc")
    degree = NUMERALS[numeral.upper()]
    offset = MODES[key.mode][degree - 1] + (1 if acc == "#" else -1 if acc == "b" else 0)
    minor = numeral.islower()
    if ext.startswith("dim"):
        base = [0, 3, 6]
        ext = ext[3:]
    elif ext.startswith("sus4"):
        base, ext = [0, 5, 7], ext[4:]
    elif ext.startswith("sus2"):
        base, ext = [0, 2, 7], ext[4:]
    else:
        base = [0, 3, 7] if minor else [0, 4, 7]
    if ext.startswith("maj7"):
        base.append(11)
        ext = ext[4:]
    elif ext.startswith("7"):
        base.append(10)
        ext = ext[1:]
    if ext.startswith("9") or ext.startswith("add9"):
        base.append(14)
    return Chord(symbol, (key.tonic + offset) % 12, tuple(base))


def nearest_octave(pc: int, around: float) -> int:
    base = int(around // 12) * 12 + pc
    candidates = [base - 12, base, base + 12]
    return min(candidates, key=lambda m: abs(m - around))


def voice_chord(
    chord: Chord, previous: list[int] | None, low: int = 52, high: int = 79
) -> list[int]:
    """Choose inversions that move as little as possible from the previous voicing."""
    pcs = [(chord.root + i) % 12 for i in chord.intervals]
    center = (low + high) / 2 if not previous else sum(previous) / len(previous)
    notes: list[int] = []
    for pc in pcs:
        notes.append(nearest_octave(pc, center))
    notes = sorted(set(notes))
    # keep inside the register; pull outliers by an octave
    fixed = []
    for n in notes:
        while n < low:
            n += 12
        while n > high:
            n -= 12
        fixed.append(n)
    return sorted(set(fixed))


def bass_root(chord: Chord, octave_midi: int = 36) -> int:
    """The chord root in the octave starting at `octave_midi` (a C), e.g. 36 is C2."""
    return octave_midi + chord.root


def scale_midi(key: Key, low: int, high: int) -> list[int]:
    return [m for m in range(low, high + 1) if ((m - key.tonic) % 12) in MODES[key.mode]]


def pentatonic_midi(key: Key, low: int, high: int) -> list[int]:
    degrees = [0, 3, 5, 7, 10] if key.is_minor else [0, 2, 4, 7, 9]
    return [m for m in range(low, high + 1) if ((m - key.tonic) % 12) in degrees]

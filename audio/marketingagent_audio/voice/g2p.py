"""Script text to Kokoro phonemes, keeping track of which script word every sound belongs to.

The script is the ground truth: captions and word markers use the whitespace separated words of
the script exactly as written. Pronunciation never changes what is displayed.

Dictionary: the misaki US gold and silver lexicons (Apache-2.0, vendored in data/). Numbers,
acronyms and unknown words are handled by our own small rules (see `numbers.py` and
`lts.py`). A project lexicon overrides everything.
"""

from __future__ import annotations

import gzip
import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from ..paths import package_data
from ..wavio import AudioError
from . import lts, numbers

VOICELESS = set("ptkfθsʃʧ")
SIBILANT = set("szʃʒʧʤ")
SUFFIXES = (
    ("ness", "nəs"),
    ("less", "ləs"),
    ("ment", "mənt"),
    ("hood", "hʊd"),
    ("ship", "ʃɪp"),
    ("able", "əbᵊl"),
    ("ify", "ɪfI"),
    ("ize", "Iz"),
    ("ful", "fəl"),
    ("ers", "ɚz"),
    ("est", "ɪst"),
    ("ish", "ɪʃ"),
    ("er", "ɚ"),
    ("ly", "li"),
)
PUNCT_AFTER = set(",.;:!?…\u2014")
PUNCT_BEFORE = set('"“(')
LETTER_NAMES = {
    "A": "ˈA",
    "B": "bˈi",
    "C": "sˈi",
    "D": "dˈi",
    "E": "ˈi",
    "F": "ˈɛf",
    "G": "ʤˈi",
    "H": "ˈAʧ",
    "I": "ˈI",
    "J": "ʤˈA",
    "K": "kˈA",
    "L": "ˈɛl",
    "M": "ˈɛm",
    "N": "ˈɛn",
    "O": "ˈO",
    "P": "pˈi",
    "Q": "kjˈu",
    "R": "ˈɑɹ",
    "S": "ˈɛs",
    "T": "tˈi",
    "U": "jˈu",
    "V": "vˈi",
    "W": "dˈʌbᵊlju",
    "X": "ˈɛks",
    "Y": "wˈI",
    "Z": "zˈi",
}
SYMBOL_WORDS = {"&": "and", "+": "plus", "@": "at", "#": "number", "=": "equals", "~": "about"}
YEAR_HINTS = {
    "in",
    "by",
    "since",
    "from",
    "until",
    "of",
    "year",
    "circa",
    "during",
    "before",
    "after",
}


@lru_cache(maxsize=1)
def vocabulary() -> dict[str, int]:
    return json.loads(package_data("kokoro-vocab.json").read_text("utf8"))["vocab"]


@lru_cache(maxsize=1)
def _dictionaries() -> tuple[dict[str, object], dict[str, object]]:
    """The US English pronunciation dictionaries from misaki (Apache-2.0), vendored as gzip."""

    def read(name: str) -> dict[str, object]:
        with gzip.open(package_data(f"{name}.json.gz"), "rt", encoding="utf8") as handle:
            return json.load(handle)

    return read("us_gold"), read("us_silver")


def _flat(entry: object) -> str | None:
    if isinstance(entry, str):
        return entry
    if isinstance(entry, dict):
        value = entry.get("DEFAULT")
        return value if isinstance(value, str) else None
    return None


class Lexicon:
    """Pronunciation lookup: project overrides, then the dictionaries, then morphology."""

    def __init__(self, custom: dict[str, dict[str, str]] | None = None):
        self.gold, self.silver = _dictionaries()
        self.custom: dict[str, dict[str, str]] = {}
        for key, value in (custom or {}).items():
            self.custom[key.lower()] = value
            self._validate(key, value)

    @staticmethod
    def _validate(key: str, value: dict[str, str]) -> None:
        if "ipa" not in value and "say" not in value:
            raise AudioError(
                f'Lexicon entry "{key}" needs either "ipa" or "say".',
                "bad-lexicon",
                'Example: "Lumen": { "say": "loo men" } or { "ipa": "lˈumən" }.',
            )
        if "ipa" in value:
            bad = sorted({c for c in value["ipa"] if c not in vocabulary() and c != " "})
            if bad:
                raise AudioError(
                    f'Lexicon entry "{key}" uses symbols the voice cannot say: {" ".join(bad)}',
                    "bad-lexicon",
                    'Use the Kokoro phoneme alphabet, or use the "say" form with plain words.',
                )

    def custom_entry(self, word: str) -> dict[str, str] | None:
        return self.custom.get(word.lower())

    def _base(self, word: str) -> str | None:
        for table in (self.gold, self.silver):
            for candidate in (word, word.lower(), word.capitalize()):
                hit = _flat(table.get(candidate))
                if hit:
                    return hit
        return None

    def lookup(self, word: str) -> str | None:
        direct = self._base(word)
        if direct:
            return direct
        low = word.lower()
        if low.endswith(("'s", "’s")) and len(low) > 3:
            base = self._base(low[:-2])
            return base + _s_sound(base) if base else None
        if low.endswith("s") and len(low) > 3 and not low.endswith("ss"):
            for stem in ([low[:-3] + "y"] if low.endswith("ies") else []) + [low[:-1], low[:-2]]:
                base = self._base(stem)
                if base:
                    return base + _s_sound(base)
        if low.endswith("ed") and len(low) > 4:
            for stem in (low[:-2], low[:-1], low[:-3] if low[-3] == low[-4] else low[:-2]):
                base = self._base(stem)
                if base:
                    return base + _d_sound(base)
        if low.endswith("ing") and len(low) > 5:
            for stem in (low[:-3], low[:-3] + "e", low[:-4] if low[-4] == low[-5] else low[:-3]):
                base = self._base(stem)
                if base:
                    return base + "ɪŋ"
        return None

    def morph(self, word: str) -> tuple[str, str] | None:
        """A guess for a word the dictionary lacks, built from words it has.

        A known word plus a common ending (Streakly is streak + ly, Trackify is track + ify), or two
        known words joined (Pingboard is ping + board). Far closer to how a brand name is said than
        letter to sound rules. Returns the phonemes and a note on how they were built.
        """
        low = word.lower().replace("’", "'")
        if len(low) < 5 or not low.isalpha():
            return None
        for suffix, sound in SUFFIXES:
            if not low.endswith(suffix) or len(low) - len(suffix) < 3:
                continue
            stem = low[: -len(suffix)]
            doubled = stem[:-1] if len(stem) > 2 and stem[-1] == stem[-2] else None
            respelled = stem[:-1] + "y" if stem.endswith("i") else None
            for candidate in (stem, stem + "e", doubled, respelled):
                base = self._base(candidate) if candidate else None
                if base:
                    return base + sound, f"{candidate} + {suffix}"
        best: tuple[int, str, str, str, str] | None = None
        for i in range(3, len(low) - 2):
            left, right = low[:i], low[i:]
            a, b = self._base(left), self._base(right)
            if a and b:
                score = min(len(left), len(right))
                if best is None or score > best[0]:
                    best = (score, left, right, a, b)
        if best:
            _, left, right, a, b = best
            return a + b.replace("ˈ", "ˌ"), f"{left} + {right}"
        return None


def emphasise(phonemes: str) -> str:
    """Full stress on the first stressed syllable (or first vowel), and a rising pitch into it."""
    text = phonemes.replace("ˌ", "ˈ", 1) if "ˈ" not in phonemes else phonemes
    if "ˈ" not in text:
        for i, ch in enumerate(text):
            if ch in "aeiouɑæɛɪɔʊʌəɚAIOWYuiɐ":
                text = text[:i] + "ˈ" + text[i:]
                break
    return "↗" + text


def _last_sound(phonemes: str) -> str:
    stripped = phonemes.rstrip("ˈˌ ")
    return stripped[-1] if stripped else ""


def _s_sound(base: str) -> str:
    last = _last_sound(base)
    if last in SIBILANT:
        return "ᵻz"
    return "s" if last in VOICELESS else "z"


def _d_sound(base: str) -> str:
    last = _last_sound(base)
    if last in "td":
        return "ᵻd"
    return "t" if last in VOICELESS else "d"


def load_lexicon(path: str | Path | None) -> Lexicon:
    """Defaults first, then the project lexicon (if any) on top."""
    merged = json.loads(package_data("lexicon.default.json").read_text("utf8"))
    if path:
        p = Path(path)
        if p.exists():
            try:
                merged.update(json.loads(p.read_text("utf8")))
            except json.JSONDecodeError as err:
                raise AudioError(f"{p} is not valid JSON: {err}", "bad-lexicon") from err
    return Lexicon(merged)


@dataclass
class Phonemized:
    words: list[str]
    silent_words: list[int] = field(default_factory=list)
    tokens: list[tuple[str, int]] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    # Every phoneme with its start and end in seconds from the line start: (char, start, end).
    phoneme_spans: list[tuple[str, float, float]] = field(default_factory=list)

    @property
    def phonemes(self) -> str:
        return "".join(ch for ch, _ in self.tokens)


_EDGE = re.compile(r"^(?P<lead>[\"“(\[‘']*)(?P<core>.*?)(?P<tail>[\"”)\]’'.,;:!?…\u2014-]*)$", re.S)


def _split_edges(raw: str) -> tuple[str, str, str]:
    match = _EDGE.match(raw)
    assert match is not None
    lead, core, tail = match.group("lead"), match.group("core"), match.group("tail")
    # an apostrophe inside the word belongs to the word: "don't", "o'clock"
    if not core and (lead or tail):
        return "", raw, ""
    return lead, core, tail


def _spell(word: str) -> str:
    return "".join(LETTER_NAMES.get(ch, "") for ch in word.upper() if ch.isalpha())


class Phonemizer:
    def __init__(self, lexicon: Lexicon):
        self.lexicon = lexicon

    def _part(self, part: str, prev_word: str, unknown: list[str]) -> str:
        if not part:
            return ""
        entry = self.lexicon.custom_entry(part)
        if entry:
            return self._entry(entry, unknown)
        spoken = numbers.speak_number_token(part, year_hint=prev_word.lower() in YEAR_HINTS)
        if spoken:
            return " ".join(self._plain(w, unknown) for w in spoken.split())
        if part in SYMBOL_WORDS:
            return self._plain(SYMBOL_WORDS[part], unknown)
        return self._plain(part, unknown)

    def _entry(self, entry: dict[str, str], unknown: list[str]) -> str:
        if "ipa" in entry:
            return entry["ipa"]
        # a respelling is read with the dictionary only, so "Zorg": "zorg" cannot loop
        return " ".join(self._plain(w, unknown, custom=False) for w in entry["say"].split())

    def _plain(self, word: str, unknown: list[str], custom: bool = True) -> str:
        entry = self.lexicon.custom_entry(word) if custom else None
        if entry:
            return self._entry(entry, unknown)
        letters = "".join(ch for ch in word if ch.isalpha() or ch == "'")
        if not letters:
            return ""
        plural = len(letters) >= 3 and letters.endswith("s") and letters[:-1].isupper()
        if plural and not self.lexicon.gold.get(letters[:-1]) and len(letters) <= 6:
            return _spell(letters[:-1]) + "z"
        if letters.isupper() and 2 <= len(letters) <= 6 and not (self.lexicon.gold.get(letters)):
            return _spell(letters)
        hit = self.lexicon.lookup(letters.replace("’", "'"))
        if hit:
            return hit
        unknown.append(word)
        guess = self.lexicon.morph(letters)
        if guess:
            return guess[0]
        return lts.to_phonemes(letters)

    def explain(self, word: str) -> dict[str, str]:
        """How a word will be said, and why: lexicon, dictionary, built from words, or rules."""
        letters = "".join(ch for ch in word if ch.isalpha() or ch == "'")
        if not letters:
            return {"word": word, "source": "silent", "phonemes": ""}
        custom = self.lexicon.custom_entry(letters)
        if custom:
            return {"word": word, "source": "lexicon", "phonemes": self._entry(custom, [])}
        if self.lexicon.lookup(letters.replace("’", "'")):
            hit = self.lexicon.lookup(letters.replace("’", "'")) or ""
            return {"word": word, "source": "dictionary", "phonemes": hit}
        guess = self.lexicon.morph(letters)
        if guess:
            return {"word": word, "source": f"built from {guess[1]}", "phonemes": guess[0]}
        return {"word": word, "source": "letter rules", "phonemes": lts.to_phonemes(letters)}

    def run(self, text: str) -> Phonemized:
        """Phonemes for a script. A word written *like this* gets stress and a rising pitch."""
        emphasised: set[int] = set()
        raw_words = []
        for i, w in enumerate(text.split()):
            if "*" in w:
                emphasised.add(i)
                w = w.replace("*", "")
            raw_words.append(w)
        result = Phonemized(words=raw_words)
        vocab = vocabulary()
        prev = ""
        for index, raw in enumerate(raw_words):
            if not any(ch.isalnum() for ch in raw):
                # a lone dash or ellipsis keeps its place in the script but has no sound
                for ch in raw:
                    mapped = {"-": "\u2014", "–": "\u2014", "...": "…"}.get(ch, ch)
                    if mapped in PUNCT_AFTER and mapped in vocab:
                        result.tokens.append((mapped, -1))
                result.silent_words.append(index)
                continue
            lead, core, tail = _split_edges(raw)
            parts = [p for p in re.split(r"[-/_]+|(?<=[a-zA-Z])\.(?=[a-zA-Z]{2,})", core) if p]
            whole = self.lexicon.custom_entry(core)
            pieces: list[str] = []
            if whole:
                pieces.append(self._entry(whole, result.unknown))
            else:
                for part in parts:
                    pieces.append(self._part(part, prev, result.unknown))
            phon = " ".join(p for p in pieces if p)
            if index in emphasised and phon:
                phon = emphasise(phon)
            if index > 0 and result.tokens:
                result.tokens.append((" ", -1))
            for ch in lead:
                if ch in PUNCT_BEFORE and ch in vocab:
                    result.tokens.append((ch, -1))
            for ch in phon:
                if ch in vocab:
                    result.tokens.append((ch, index))
                else:
                    result.skipped.append(ch)
            for ch in tail:
                mapped = {"-": "\u2014", "”": '"'}.get(ch, ch)
                if (mapped in PUNCT_AFTER or mapped in '")') and mapped in vocab:
                    result.tokens.append((mapped, -1))
            if "..." in raw:
                result.tokens.append(("…", -1))
            prev = core
        result.unknown = sorted(set(result.unknown), key=str.lower)
        result.skipped = sorted(set(result.skipped))
        return result

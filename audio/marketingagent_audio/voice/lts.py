"""Letter to sound rules for words the dictionary does not know.

A deliberately small rule set. It gives a believable reading of invented words and brand names.
Anything that matters should go in the project lexicon instead: `voice` lists every word that
fell back to these rules so they can be checked.
"""

from __future__ import annotations

VOWELS = set("aeiouy")

# (grapheme, phonemes). Longest match wins. Phonemes use the Kokoro alphabet.
DIGRAPHS = [
    ("tch", "ʧ"),
    ("dge", "ʤ"),
    ("igh", "I"),
    ("ough", "O"),
    ("augh", "ɔ"),
    ("eigh", "A"),
    ("sch", "sk"),
    ("tion", "ʃən"),
    ("sion", "ʒən"),
    ("ture", "ʧɚ"),
    ("sure", "ʒɚ"),
    ("ph", "f"),
    ("sh", "ʃ"),
    ("ch", "ʧ"),
    ("th", "θ"),
    ("wh", "w"),
    ("ck", "k"),
    ("ng", "ŋ"),
    ("nk", "ŋk"),
    ("qu", "kw"),
    ("gh", ""),
    ("kn", "n"),
    ("wr", "ɹ"),
    ("gn", "n"),
    ("mb", "m"),
    ("ee", "i"),
    ("ea", "i"),
    ("oo", "u"),
    ("ou", "W"),
    ("oa", "O"),
    ("ai", "A"),
    ("ay", "A"),
    ("ei", "A"),
    ("ey", "A"),
    ("oi", "Y"),
    ("oy", "Y"),
    ("au", "ɔ"),
    ("aw", "ɔ"),
    ("ie", "i"),
    ("ue", "u"),
    ("ew", "u"),
    ("ar", "ɑɹ"),
    ("or", "ɔɹ"),
    ("er", "ɜɹ"),
    ("ir", "ɜɹ"),
    ("ur", "ɜɹ"),
    ("ow", "O"),
    ("ss", "s"),
    ("ll", "l"),
    ("tt", "t"),
    ("ff", "f"),
    ("pp", "p"),
    ("rr", "ɹ"),
    ("nn", "n"),
    ("mm", "m"),
    ("dd", "d"),
    ("bb", "b"),
    ("gg", "ɡ"),
    ("zz", "z"),
]
DIGRAPHS.sort(key=lambda item: -len(item[0]))

SINGLE = {
    "a": "æ",
    "e": "ɛ",
    "i": "ɪ",
    "o": "ɑ",
    "u": "ʌ",
    "y": "i",
    "b": "b",
    "c": "k",
    "d": "d",
    "f": "f",
    "g": "ɡ",
    "h": "h",
    "j": "ʤ",
    "k": "k",
    "l": "l",
    "m": "m",
    "n": "n",
    "p": "p",
    "q": "k",
    "r": "ɹ",
    "s": "s",
    "t": "t",
    "v": "v",
    "w": "w",
    "x": "ks",
    "z": "z",
}
LONG = {"a": "A", "e": "i", "i": "I", "o": "O", "u": "u", "y": "I"}
PHONEME_VOWELS = set("ɑæəɚɛɪᵻiuʊʌɔAIOWYɜ")


def _is_vowel_letter(ch: str) -> bool:
    return ch in "aeiou"


def to_phonemes(word: str) -> str:
    """Phonemes for one lowercase alphabetic word, with a primary stress mark."""
    w = "".join(ch for ch in word.lower() if ch.isalpha())
    if not w:
        return ""
    out: list[str] = []
    i, n = 0, len(w)
    while i < n:
        ch = w[i]
        # magic e: vowel, one consonant, final e makes the vowel long
        if ch in "aeiou" and i + 2 == n - 1 and w[n - 1] == "e" and not _is_vowel_letter(w[i + 1]):
            out.append(LONG[ch])
            i += 1
            continue
        matched = False
        for graph, phon in DIGRAPHS:
            if w.startswith(graph, i):
                if graph == "gh" and i == 0:
                    out.append("ɡ")
                else:
                    out.append(phon)
                i += len(graph)
                matched = True
                break
        if matched:
            continue
        if ch == "c" and i + 1 < n and w[i + 1] in "eiy":
            out.append("s")
        elif ch == "g" and i + 1 < n and w[i + 1] in "eiy" and w[i : i + 3] != "get":
            out.append("ʤ")
        elif (
            ch == "s"
            and 0 < i < n - 1
            and _is_vowel_letter(w[i - 1])
            and _is_vowel_letter(w[i + 1])
        ):
            out.append("z")
        elif ch == "e" and i == n - 1 and n > 2 and not _is_vowel_letter(w[i - 1]):
            pass  # silent final e
        elif ch == "e" and w.endswith("le") and i == n - 2:
            out.append("əl")
            i += 2
            continue
        elif ch == "y" and i == 0:
            out.append("j")
        elif ch == "y" and i == n - 1 and n <= 3:
            out.append("I")
        elif ch == "o" and i == n - 1 and n <= 3:
            out.append("O")
        elif ch == "i" and i == n - 1:
            out.append("i")
        elif ch == "a" and i == n - 1 and n > 2:
            out.append("ə")
        elif ch == "u" and i + 1 < n and w[i + 1] not in "aeiou" and i == 0:
            out.append("ʌ")
        else:
            out.append(SINGLE.get(ch, ""))
        i += 1
    return _stress("".join(out))


def _stress(phon: str) -> str:
    """Put primary stress on the first vowel, and reduce later short vowels to schwa."""
    result: list[str] = []
    seen = 0
    for ch in phon:
        if ch in PHONEME_VOWELS:
            seen += 1
            if seen == 1:
                result.append("ˈ")
                result.append(ch)
                continue
            if ch in "æɑʌɛ":
                result.append("ə")
                continue
            if ch == "ɪ":
                result.append("ᵻ")
                continue
        result.append(ch)
    return "".join(result)

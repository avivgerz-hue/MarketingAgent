"""Turns digits into spoken words. Plain English, US conventions."""

from __future__ import annotations

import re

ONES = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
TENS = ["_", "_", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
SCALES = [
    (10**12, "trillion"),
    (10**9, "billion"),
    (10**6, "million"),
    (10**3, "thousand"),
]
ORDINAL_IRREGULAR = {
    "one": "first",
    "two": "second",
    "three": "third",
    "five": "fifth",
    "eight": "eighth",
    "nine": "ninth",
    "twelve": "twelfth",
}


def _below_thousand(n: int) -> list[str]:
    words: list[str] = []
    if n >= 100:
        words += [ONES[n // 100], "hundred"]
        n %= 100
    if n >= 20:
        word = TENS[n // 10]
        words.append(word if n % 10 == 0 else f"{word} {ONES[n % 10]}")
    elif (n > 0 or not words) and (n > 0 or not words):
        words.append(ONES[n])
    return words


def cardinal(n: int) -> str:
    if n < 0:
        return "minus " + cardinal(-n)
    if n < 1000:
        return " ".join(_below_thousand(n))
    parts: list[str] = []
    rest = n
    for size, name in SCALES:
        if rest >= size:
            count, rest = divmod(rest, size)
            parts += [cardinal(count), name]
    if rest:
        parts.append(" ".join(_below_thousand(rest)))
    return " ".join(parts)


def ordinal(n: int) -> str:
    words = cardinal(n).split(" ")
    last = words[-1]
    if last in ORDINAL_IRREGULAR:
        words[-1] = ORDINAL_IRREGULAR[last]
    elif last.endswith("y"):
        words[-1] = last[:-1] + "ieth"
    else:
        words[-1] = last + "th"
    return " ".join(words)


def year(n: int) -> str:
    if 2000 <= n <= 2009:
        return cardinal(n)
    hi, lo = divmod(n, 100)
    if lo == 0:
        return f"{cardinal(hi)} hundred"
    if lo < 10:
        return f"{cardinal(hi)} oh {ONES[lo]}"
    return f"{cardinal(hi)} {cardinal(lo)}"


def decimal(text: str) -> str:
    whole, _, frac = text.partition(".")
    out = cardinal(int(whole or "0"))
    if frac:
        out += " point " + " ".join(ONES[int(d)] for d in frac)
    return out


CURRENCY = {"$": ("dollar", "cent"), "£": ("pound", "penny"), "€": ("euro", "cent")}


def money(symbol: str, text: str) -> str:
    unit, sub = CURRENCY[symbol]
    clean = text.replace(",", "")
    whole, _, cents = clean.partition(".")
    amount = int(whole or "0")
    out = f"{cardinal(amount)} {unit if amount == 1 else unit + 's'}"
    if cents:
        c = int((cents + "0")[:2])
        if c:
            sub_name = sub if c == 1 else ("pence" if sub == "penny" else sub + "s")
            out += f" and {cardinal(c)} {sub_name}"
    return out


SUFFIX_WORDS = {"k": "K", "m": "million", "b": "billion", "x": "x", "%": "percent"}
NUMBER_RE = re.compile(r"^(?P<pre>[$£€])?(?P<num>\d[\d,]*(?:\.\d+)?)(?P<suf>[A-Za-z%]*)$")


def speak_number_token(token: str, year_hint: bool = False) -> str | None:
    """Spoken form of a token that starts or ends with digits, or None if it is not one."""
    match = NUMBER_RE.match(token)
    if not match:
        return None
    pre, num, suf = match.group("pre"), match.group("num"), match.group("suf")
    lower = suf.lower()
    if pre:
        spoken = money(pre, num)
        if lower in {"k", "m", "b"}:
            scale = {"k": "thousand", "m": "million", "b": "billion"}[lower]
            amount = decimal(num.replace(",", ""))
            unit = CURRENCY[pre][0] + "s"
            return f"{amount} {scale} {unit}"
        return spoken
    plain = num.replace(",", "")
    if lower in {"st", "nd", "rd", "th"} and "." not in plain:
        return ordinal(int(plain))
    if "." in plain:
        spoken = decimal(plain)
    elif (
        len(plain) == 4
        and "," not in num
        and 1100 <= int(plain) <= 2099
        and (year_hint or not suf)
        and year_hint
    ):
        spoken = year(int(plain))
    else:
        spoken = cardinal(int(plain))
    if not suf:
        return spoken
    if suf == "%":
        return spoken + " percent"
    if lower in SUFFIX_WORDS and lower != "k":
        return f"{spoken} {SUFFIX_WORDS[lower]}"
    if suf.isupper() and len(suf) <= 3:
        return f"{spoken} " + " ".join(suf)
    return f"{spoken} {suf}"

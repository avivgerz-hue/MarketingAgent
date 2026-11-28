"""Captions from the script and its word timings. The script is the ground truth for the text.

Rules (see docs/QUALITY_BAR.md): at most two lines, line length by aspect ratio, breaks at phrase
boundaries, never a lone word hanging on a line or a cue, at least one second on screen, and a
reading speed under about 17 characters per second. Outputs SRT, VTT and a JSON file with word
timings for animated, word by word highlighted captions.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

ASPECT_RULES = {
    "16:9": {"maxChars": 42, "maxLines": 2},
    "1:1": {"maxChars": 32, "maxLines": 2},
    "9:16": {"maxChars": 24, "maxLines": 2},
}
MIN_ON_SCREEN = 1.0
MAX_CPS = 17.0
LINGER = 0.35
MIN_GAP = 0.04
SENTENCE_END = re.compile(r"[.!?…]+[\"”')\]]*$")
CLAUSE_END = re.compile(r"[,;:\u2014–-]+[\"”')\]]*$")


@dataclass
class Word:
    text: str
    start: float
    end: float
    line: str = ""


def _chars(words: list[Word]) -> int:
    return sum(len(w.text) for w in words) + max(0, len(words) - 1)


def _clauses(words: list[Word]) -> list[list[Word]]:
    """Split a sentence into pieces at commas, colons and dashes."""
    out: list[list[Word]] = [[]]
    for w in words:
        out[-1].append(w)
        if CLAUSE_END.search(w.text):
            out.append([])
    return [c for c in out if c]


def _sentences(words: list[Word]) -> list[list[Word]]:
    out: list[list[Word]] = [[]]
    for w in words:
        out[-1].append(w)
        if SENTENCE_END.search(w.text):
            out.append([])
    return [c for c in out if c]


def break_lines(words: list[Word], max_chars: int, max_lines: int) -> list[list[Word]] | None:
    """Best split of `words` into at most `max_lines` lines, or None if it cannot fit.

    Scores favour balanced lines, breaking after punctuation, and never leave one word alone on a
    line (unless the whole cue is one word).
    """
    n = len(words)
    if _chars(words) <= max_chars:
        return [words]
    if max_lines < 2 or n < 2:
        return None
    best: tuple[float, list[list[Word]]] | None = None
    for cut in range(1, n):
        a, b = words[:cut], words[cut:]
        if _chars(a) > max_chars or _chars(b) > max_chars:
            continue
        if (len(a) == 1 or len(b) == 1) and n > 2:
            continue
        score = abs(_chars(a) - _chars(b)) * 1.0
        if CLAUSE_END.search(a[-1].text) or SENTENCE_END.search(a[-1].text):
            score -= 12.0
        if _chars(a) < _chars(b):
            score += 2.0  # a shorter first line reads like a pyramid, which is fine but less stable
        if best is None or score < best[0]:
            best = (score, [a, b])
    return best[1] if best else None


def _pack(words: list[Word], max_chars: int, max_lines: int) -> list[list[Word]]:
    """Split a run of words into cues that each fit in `max_lines` lines."""
    if break_lines(words, max_chars, max_lines):
        return [words]
    # too long: split at the best clause or word boundary near the middle, recursively
    n = len(words)
    best_cut, best_score = None, None
    for cut in range(2, n - 1):
        left, right = words[:cut], words[cut:]
        score = abs(_chars(left) - _chars(right)) * 0.5
        if CLAUSE_END.search(left[-1].text):
            score -= 20.0
        if SENTENCE_END.search(left[-1].text):
            score -= 30.0
        if best_score is None or score < best_score:
            best_cut, best_score = cut, score
    if best_cut is None:
        best_cut = max(1, n // 2)
    return _pack(words[:best_cut], max_chars, max_lines) + _pack(
        words[best_cut:], max_chars, max_lines
    )


def build_cues(words: list[Word], max_chars: int, max_lines: int) -> list[list[Word]]:
    """Group a script into cues: by voice line, then sentence, then clause."""
    groups: list[list[Word]] = []
    by_line: list[list[Word]] = []
    for w in words:
        if not by_line or by_line[-1][0].line != w.line:
            by_line.append([])
        by_line[-1].append(w)
    for line_words in by_line:
        for sentence in _sentences(line_words):
            pieces = _clauses(sentence)
            # merge neighbouring clauses while the cue still fits in the allowed lines
            current: list[Word] = []
            for piece in pieces:
                merged = current + piece
                if current and not break_lines(merged, max_chars, max_lines):
                    groups.extend(_pack(current, max_chars, max_lines))
                    current = list(piece)
                else:
                    current = merged
            if current:
                groups.extend(_pack(current, max_chars, max_lines))
    return _merge_short(_fix_orphans(groups, max_chars, max_lines), max_chars, max_lines)


def _natural_seconds(group: list[Word], following: list[Word] | None) -> float:
    """How long a cue could stay up: until its words are done plus a linger, or the next cue."""
    end = group[-1].end + LINGER
    if following:
        end = min(end, following[0].start - MIN_GAP)
    return end - group[0].start


def _merge_short(groups: list[list[Word]], max_chars: int, max_lines: int) -> list[list[Word]]:
    """A cue that cannot stay up for a second joins the next one from the same voice line."""
    out = list(groups)
    i = 0
    while i < len(out) - 1:
        a, b = out[i], out[i + 1]
        if (
            _natural_seconds(a, b) < MIN_ON_SCREEN
            and a[0].line == b[0].line
            and break_lines(a + b, max_chars, max_lines)
        ):
            out[i : i + 2] = [a + b]
            continue
        i += 1
    return out


def _fix_orphans(groups: list[list[Word]], max_chars: int, max_lines: int) -> list[list[Word]]:
    """A cue of one word that continues a sentence is moved into its neighbour when it fits."""
    out: list[list[Word]] = []
    for group in groups:
        if (
            out
            and len(group) == 1
            and group[0].line == out[-1][-1].line
            and not SENTENCE_END.search(out[-1][-1].text)
            and break_lines(out[-1] + group, max_chars, max_lines)
        ):
            out[-1] = out[-1] + group
        else:
            out.append(group)
    # a lone first word that leads into the next cue of the same sentence joins it
    merged: list[list[Word]] = []
    i = 0
    while i < len(out):
        group = out[i]
        if (
            len(group) == 1
            and i + 1 < len(out)
            and out[i + 1][0].line == group[0].line
            and not SENTENCE_END.search(group[0].text)
            and break_lines(group + out[i + 1], max_chars, max_lines)
        ):
            merged.append(group + out[i + 1])
            i += 2
        else:
            merged.append(group)
            i += 1
    return merged


def _times(groups: list[list[Word]]) -> list[tuple[float, float]]:
    """Cue start and end: from the first word to the last, a short linger, min one second."""
    spans: list[tuple[float, float]] = []
    for i, g in enumerate(groups):
        start = g[0].start
        end = g[-1].end + LINGER
        next_start = groups[i + 1][0].start if i + 1 < len(groups) else float("inf")
        end = max(end, start + MIN_ON_SCREEN)
        chars = _chars(g)
        if chars / max(end - start, 1e-6) > MAX_CPS:
            end = start + chars / MAX_CPS
        end = min(end, next_start - MIN_GAP)
        end = max(end, g[-1].end)
        spans.append((start, end))
    return spans


def make_captions(words: list[Word], aspect: str = "16:9") -> dict[str, object]:
    if aspect not in ASPECT_RULES:
        raise ValueError(f"Unknown aspect {aspect}")
    rules = ASPECT_RULES[aspect]
    groups = build_cues(words, rules["maxChars"], rules["maxLines"])
    spans = _times(groups)
    cues: list[dict[str, object]] = []
    warnings: list[dict[str, object]] = []
    for i, (g, (start, end)) in enumerate(zip(groups, spans, strict=True)):
        lines = break_lines(g, rules["maxChars"], rules["maxLines"]) or [g]
        text = "\n".join(" ".join(w.text for w in line) for line in lines)
        cps = _chars(g) / max(end - start, 1e-6)
        cue = {
            "id": f"c{i + 1}",
            "start": round(start, 3),
            "end": round(end, 3),
            "text": text,
            "lines": [
                [{"text": w.text, "start": round(w.start, 3), "end": round(w.end, 3)} for w in line]
                for line in lines
            ],
        }
        cues.append(cue)
        if end - start < MIN_ON_SCREEN - 1e-3:
            warnings.append(
                {"code": "cue-too-short", "cue": cue["id"], "seconds": round(end - start, 2)}
            )
        if cps > MAX_CPS + 0.01:
            warnings.append(
                {
                    "code": "reading-speed",
                    "cue": cue["id"],
                    "charsPerSecond": round(cps, 1),
                    "message": "Too fast to read. Slow the voice line or use fewer words.",
                }
            )
    return {
        "version": 1,
        "aspect": aspect,
        "maxCharsPerLine": rules["maxChars"],
        "maxLines": rules["maxLines"],
        "cues": cues,
        "warnings": warnings,
    }


# ---- text formats ------------------------------------------------------------------------------


def _stamp(seconds: float, comma: bool) -> str:
    ms = round(seconds * 1000)
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    sep = "," if comma else "."
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def to_srt(captions: dict[str, object]) -> str:
    out = []
    for i, cue in enumerate(captions["cues"], 1):  # type: ignore[arg-type]
        out.append(
            f"{i}\n{_stamp(cue['start'], True)} --> {_stamp(cue['end'], True)}\n{cue['text']}\n"
        )
    return "\n".join(out)


def to_vtt(captions: dict[str, object]) -> str:
    out = ["WEBVTT\n"]
    for cue in captions["cues"]:  # type: ignore[arg-type]
        out.append(
            f"{_stamp(cue['start'], False)} --> {_stamp(cue['end'], False)}\n{cue['text']}\n"
        )
    return "\n".join(out)


def write_all(captions: dict[str, object], out_dir: Path, stem: str) -> dict[str, str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    files = {
        "json": out_dir / f"{stem}.json",
        "srt": out_dir / f"{stem}.srt",
        "vtt": out_dir / f"{stem}.vtt",
    }
    files["json"].write_text(json.dumps(captions, indent=2, ensure_ascii=False) + "\n", "utf8")
    files["srt"].write_text(to_srt(captions), "utf8")
    files["vtt"].write_text(to_vtt(captions), "utf8")
    return {k: str(v) for k, v in files.items()}


def words_from_json(items: list[dict[str, object]]) -> list[Word]:
    return [
        Word(str(w["text"]), float(w["start"]), float(w["end"]), str(w.get("line", "")))  # type: ignore[arg-type]
        for w in items
    ]

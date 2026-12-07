import itertools
import json

import pytest

from marketingagent_audio import captions as c

MIN_ON_SCREEN = 1.0


def words(text, start=0.5, step=0.3, line="l1"):
    out, t = [], start
    for w in text.split():
        out.append(c.Word(w, round(t, 3), round(t + step * 0.8, 3), line))
        t += step
    return out


SCRIPT = (
    words("Your week is a puzzle.", 0.5, 0.3, "a")
    + words("Forty meetings. Three deadlines. One you.", 3.0, 0.45, "b")
    + words(
        "It takes every task, every invite, every promise, and fits them into a week that actually works.",
        9.0,
        0.28,
        "c",
    )
    + words("Tessera.", 20.0, 0.5, "d")
)


@pytest.mark.parametrize("aspect", ["16:9", "9:16", "1:1"])
def test_rules_hold_in_every_aspect(aspect):
    result = c.make_captions(SCRIPT, aspect)
    rules = c.ASPECT_RULES[aspect]
    for cue in result["cues"]:
        assert len(cue["lines"]) <= rules["maxLines"]
        for line in cue["lines"]:
            assert sum(len(w["text"]) for w in line) + len(line) - 1 <= rules["maxChars"]
        # never leave one word hanging on a line when the cue has several
        n_words = sum(len(line) for line in cue["lines"])
        if n_words > 2:
            assert all(len(line) >= 2 for line in cue["lines"]), cue["text"]
        assert cue["end"] - cue["start"] >= MIN_ON_SCREEN - 1e-6 or cue is result["cues"][-1]


def test_the_script_is_the_text():
    result = c.make_captions(SCRIPT, "16:9")
    said = " ".join(w["text"] for cue in result["cues"] for line in cue["lines"] for w in line)
    assert said == " ".join(w.text for w in SCRIPT)


def test_cues_never_overlap_and_follow_the_voice():
    cues = c.make_captions(SCRIPT, "9:16")["cues"]
    for a, b in itertools.pairwise(cues):
        assert a["end"] <= b["start"] + 1e-9
    for cue in cues:
        first = cue["lines"][0][0]
        assert cue["start"] == pytest.approx(first["start"], abs=1e-3)


def test_phrases_break_at_punctuation():
    result = c.make_captions(words("First we plan, then we ship it all together today."), "16:9")
    assert any(
        cue["text"].replace("\n", " ").endswith("plan,") or "plan," in cue["text"].split("\n")[0]
        for cue in result["cues"]
    )


def test_vertical_lines_are_shorter():
    wide = c.make_captions(SCRIPT, "16:9")["cues"]
    tall = c.make_captions(SCRIPT, "9:16")["cues"]
    assert len(tall) >= len(wide)
    assert max(len(line_text) for cue in tall for line_text in cue["text"].split("\n")) <= 24


def test_reading_speed_is_flagged_not_hidden():
    fast = words("a lot of words in a very short time.", 0.5, 0.1, "x") + words(
        "and even more words right behind them now.", 1.5, 0.1, "y"
    )
    result = c.make_captions(fast, "16:9")
    assert any(w["code"] == "reading-speed" for w in result["warnings"])


def test_formats(tmp_path):
    result = c.make_captions(SCRIPT, "16:9")
    srt, vtt = c.to_srt(result), c.to_vtt(result)
    assert srt.startswith("1\n00:00:00,500 --> ")
    assert vtt.startswith("WEBVTT")
    assert "00:00:00.500 -->" in vtt
    files = c.write_all(result, tmp_path, "captions")
    assert json.loads((tmp_path / "captions.json").read_text())["cues"]
    assert set(files) == {"json", "srt", "vtt"}


def test_unknown_aspect_is_an_error():
    with pytest.raises(ValueError):
        c.make_captions(SCRIPT, "4:3")

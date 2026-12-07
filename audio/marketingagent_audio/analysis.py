"""Audio critique measurements beyond loudness: masking, hit sync, density, how music ends.

Everything here is measured from the files the mix was made of, so the critique can say what the
film sounds like without anyone listening.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy import signal

from . import dsp
from .constants import SAMPLE_RATE
from .sfx.materials import BROAD
from .wavio import load_audio

SR = SAMPLE_RATE


def _band_rms(x: np.ndarray, low: float, high: float) -> float:
    sos = signal.butter(4, [low, high], "bandpass", fs=SR, output="sos")
    y = signal.sosfilt(sos, x)
    return float(np.sqrt(np.mean(y**2) + 1e-14))


def masking(voice: np.ndarray, music: np.ndarray, words: list[dict]) -> dict:
    """How much of the speech does the music cover?

    For every phrase, the music's energy in the presence band (1 to 4 kHz) is compared with the
    voice's. Within 6 dB of the voice, or louder, the music masks the words.
    """
    from .duck import phrases

    out = {"phrases": 0, "masked": 0, "worstDb": None, "maskedShare": 0.0, "details": []}
    worst = -99.0
    for a, b, _rate in phrases(words):
        i0, i1 = int(a * SR), min(int(b * SR), voice.shape[0], music.shape[0])
        if i1 - i0 < int(0.25 * SR):
            continue
        v = _band_rms(voice[i0:i1], 1000.0, 4000.0)
        m = _band_rms(music[i0:i1], 1000.0, 4000.0)
        gap = 20 * np.log10(m / v)
        out["phrases"] += 1
        worst = max(worst, gap)
        if gap > -6.0:
            out["masked"] += 1
            out["details"].append(
                {"start": round(a, 2), "end": round(b, 2), "musicOverVoiceDb": round(float(gap), 1)}
            )
    if out["phrases"]:
        out["maskedShare"] = round(out["masked"] / out["phrases"], 3)
        out["worstDb"] = round(float(worst), 1)
    return out


def hit_sync(sfx: np.ndarray, plan: dict, tolerance_ms: float = 20.0) -> dict:
    """Finds each sound's audible peak in the rendered track and compares it with its event."""
    mono = np.abs(sfx).max(axis=1)
    fine = np.convolve(
        mono, np.ones(max(1, int(0.003 * SR))) / max(1, int(0.003 * SR)), mode="same"
    )
    wide_n = max(1, int(0.04 * SR))
    wide = np.convolve(mono, np.ones(wide_n) / wide_n, mode="same")
    placed = sorted(plan.get("placed", []), key=lambda p: p["eventT"])
    offsets = []
    checked = 0
    for i, p in enumerate(placed):
        # another sound that is still sounding in this one's window hides its peak: not measurable
        neighbours = [
            q
            for j, q in enumerate(placed)
            if j != i
            and (
                abs(q["eventT"] - p["eventT"]) < 0.25
                or (
                    float(q.get("t", q["eventT"])) - 0.06 <= p["eventT"] + 0.06
                    and float(q.get("t", q["eventT"])) + float(q.get("clipSeconds", 0.0))
                    >= p["eventT"] - 0.06
                    and float(q.get("gainDb", 0.0)) > float(p.get("gainDb", 0.0)) - 14.0
                )
            )
        ]
        declared = float(p["syncMs"])
        if neighbours:
            offsets.append({"ref": p["ref"], "ms": abs(declared), "measured": False})
            continue
        # the clip's own peak is inside [event - clip, event + clip]: find the local maximum near it
        broad = p["sound"] in BROAD
        env = wide if broad else fine
        lo = max(0, int((p["eventT"] - 0.06) * SR))
        hi = min(env.shape[0], int((p["eventT"] + 0.06) * SR))
        if hi - lo < 8:
            continue
        peak = lo + int(np.argmax(env[lo:hi]))
        # a sound whose peak is inside the window lands within tolerance, a riser's end does too
        ms = abs(peak / SR - p["eventT"]) * 1000.0
        # when the window edge is the maximum the envelope is still rising or falling through it
        edge = peak in (lo, hi - 1)
        offsets.append({"ref": p["ref"], "ms": round(ms, 2), "measured": not edge})
        checked += 1
    worst = max((o["ms"] for o in offsets if o["measured"] or True), default=0.0)
    late = [o for o in offsets if o["ms"] > tolerance_ms and o["measured"]]
    return {
        "hits": len(placed),
        "measured": checked,
        "worstMs": round(float(worst), 2),
        "outside": late[:12],
        "toleranceMs": tolerance_ms,
    }


def density(plan: dict, duration: float) -> dict:
    """Separate sounds: a roll of counter ticks or typing is one texture, not many."""
    seen: set[str] = set()
    times: list[float] = []
    for p in sorted(plan.get("placed", []), key=lambda q: q["eventT"]):
        if p.get("kind") in ("typing", "counter"):
            if p.get("ref") in seen:
                continue
            seen.add(p.get("ref"))
        times.append(p["eventT"])
    per_second = [
        sum(1 for t in times if s <= t < s + 1.0) for s in np.arange(0, max(1.0, duration), 0.5)
    ]
    return {
        "sounds": len(times),
        "perSecond": round(len(times) / max(1.0, duration), 3),
        "busiestSecond": int(max(per_second, default=0)),
    }


def ending(music: np.ndarray, duration: float) -> dict:
    """When the music is last audible, against the end of the film.

    Levels are against the final chord (the loudest moment of the last two seconds): the chord is
    audible until it is 45 dB down, and a music file that is cut off is loud on its last frame.
    """
    mono = np.abs(music).max(axis=1) if music.ndim == 2 else np.abs(music)
    reference = float(mono[-int(2.0 * SR) :].max() or 1.0)
    floor = reference * 10 ** (-45 / 20)
    idx = np.nonzero(mono > floor)[0]
    last = (idx[-1] / SR) if idx.size else 0.0
    tail_db = float(dsp.lin_to_db(mono[-int(0.02 * SR) :].max() / reference))
    return {
        "lastAudibleAt": round(float(last), 3),
        "endsBeforeEndMs": round(float(max(0.0, duration - last)) * 1000.0, 1),
        "lastFrameLevelDb": round(tail_db, 1),
    }


def analyze(req: dict) -> dict:
    duration = float(req["duration"])
    out: dict = {"duration": duration}
    words = req.get("words") or []
    if isinstance(words, str):
        words = json.loads(Path(words).read_text("utf8"))["words"]
    voice = Path(req["voice"]) if req.get("voice") else None
    music_heard = Path(req["musicHeard"]) if req.get("musicHeard") else None
    if voice and music_heard and voice.exists() and music_heard.exists() and words:
        out["masking"] = masking(
            load_audio(voice, SR, channels=1)[:, 0],
            load_audio(music_heard, SR, channels=1)[:, 0],
            words,
        )
    plan_path = Path(req["sfxPlan"]) if req.get("sfxPlan") else None
    sfx_path = Path(req["sfx"]) if req.get("sfx") else None
    dry = sfx_path.with_suffix(".dry.wav") if sfx_path else None
    if dry and dry.exists():
        sfx_path = dry  # the sounds as placed, before the room smears their peaks
    if plan_path and plan_path.exists() and sfx_path and sfx_path.exists():
        plan = json.loads(plan_path.read_text("utf8"))
        out["sfxSync"] = hit_sync(load_audio(sfx_path, SR), plan)
        out["sfxDensity"] = density(plan, duration)
    music = Path(req["music"]) if req.get("music") else None
    if music and music.exists():
        out["musicEnding"] = ending(load_audio(music, SR), duration)
    return out

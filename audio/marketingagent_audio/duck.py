"""Speech-aware ducking of music stems.

A fixed sidechain dips everything by the same amount whenever the voice is loud. A mixer does it by
role: the lead and the harmony step aside for speech, the bass and the drums barely move, and the
effects stay out of the way except on hits. The envelope comes from the words themselves: it starts
before the first word of a phrase (so the music is already down when the voice arrives), holds
through short gaps, scales with how dense the speech is, and recovers slowly so the music returns
as a swell, not a pump. The 2 to 4 kHz band, where the voice lives, is carved a little deeper.
"""

from __future__ import annotations

import numpy as np
from scipy import signal

from . import dsp
from .constants import SAMPLE_RATE

SR = SAMPLE_RATE

#: how far each stem steps aside while someone speaks, in dB, at normal speech density
ROLE_DEPTH_DB = {"lead": 13.0, "harmony": 9.0, "fx": 8.0, "bass": 3.5, "drums": 4.5}
#: how much of the voice band each stem gives up on top of the dip, in dB
ROLE_CARVE_DB = {"lead": 4.0, "harmony": 3.5, "fx": 2.0, "bass": 0.0, "drums": 1.5}
LOOKAHEAD = 0.09
ATTACK = 0.06
RELEASE = 0.55
HOLD_GAP = 0.32


def phrases(words: list[dict], gap: float = HOLD_GAP) -> list[tuple[float, float, float]]:
    """(start, end, words per second) per stretch of speech; gaps under `gap` are merged."""
    out: list[list[float]] = []
    for w in sorted(words, key=lambda w: w["start"]):
        a, b = float(w["start"]), float(w["end"])
        if out and a - out[-1][1] < gap:
            out[-1][1] = max(out[-1][1], b)
            out[-1][2] += 1
        else:
            out.append([a, b, 1.0])
    return [(a, b, n / max(0.4, b - a)) for a, b, n in out]


def envelope(words: list[dict], n: int, strength: float = 1.0) -> np.ndarray:
    """0 with nobody speaking, up to 1 at the deepest part of a phrase. Density sets the depth."""
    env = np.zeros(n, dtype=np.float32)
    for a, b, rate in phrases(words):
        depth = float(np.clip(0.72 + 0.28 * rate / 3.0, 0.7, 1.0)) * strength
        i0 = max(0, int((a - LOOKAHEAD - ATTACK) * SR))
        i1 = max(0, int((a - LOOKAHEAD) * SR))
        i2 = min(n, int(b * SR))
        i3 = min(n, int((b + RELEASE) * SR))
        if i1 > i0:
            env[i0:i1] = np.maximum(env[i0:i1], depth * np.linspace(0, 1, i1 - i0) ** 1.5)
        env[i1:i2] = np.maximum(env[i1:i2], depth)
        if i3 > i2:
            tail = depth * (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, i3 - i2)))
            env[i2:i3] = np.maximum(env[i2:i3], tail)
    return env


def duck_stems(
    stems: dict[str, np.ndarray],
    words: list[dict],
    keep: list[float] | None = None,
    strength: float = 1.0,
) -> tuple[np.ndarray, dict]:
    """Ducks each stem by its own role under the speech and returns their sum and a report.

    `keep` lists moments (hits, drops) whose first half second is exempt from ducking.
    """
    n = max(s.shape[0] for s in stems.values())
    env = envelope(words, n, strength)
    for t in keep or []:
        a = int(max(0, (t - 0.05)) * SR)
        b = int(min(n, (t + 0.5) * SR))
        fade = np.linspace(1.0, 0.0, max(1, b - a))
        env[a:b] = env[a:b] * (1 - 0.85 * fade)
    out = np.zeros((n, 2), np.float32)
    depths = {}
    for name, stem in stems.items():
        depth_db = ROLE_DEPTH_DB.get(name, 8.0)
        carve_db = ROLE_CARVE_DB.get(name, 2.0)
        x = np.zeros((n, 2), np.float32)
        x[: stem.shape[0]] = stem
        gain = np.power(10.0, -(depth_db * env) / 20.0).astype(np.float32)
        y = x * gain[:, None]
        if carve_db > 0:
            carved = signal.sosfilt(dsp.biquad("peaking", 2900.0, SR, 0.9, -carve_db), y, axis=0)
            y = y + (carved - y) * env[:, None]
        out += y.astype(np.float32)
        depths[name] = depth_db
    speaking = env > 0.5
    report = {
        "roleDepthDb": depths,
        "speechShare": round(float(speaking.mean()), 3),
        "phrases": len(phrases(words)),
    }
    return out, report

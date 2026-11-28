"""The sound effect synthesizer. Every sound is generated from a seed, so variations are free.

Fifteen sounds: whoosh, swish, pop, click, tick, typing, riser, downlifter, impact, sub-boom,
glitch, chime, sparkle, paper, pen-scratch. Each function returns stereo float32 at 48 kHz with
a peak near -6 dBFS; the placement step sets the final level.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from scipy import signal

from .. import dsp
from ..constants import SAMPLE_RATE
from ..music import instruments as inst
from ..synthlib import noise, soft_saturate, swept_filter

SR = SAMPLE_RATE
PEAK = 0.5


def _norm(x: np.ndarray, peak: float = PEAK) -> np.ndarray:
    top = float(np.abs(x).max())
    return (x * (peak / top)).astype(np.float32) if top > 1e-9 else x.astype(np.float32)


def _stereo(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    return dsp.pan_stereo(mono.astype(np.float32), pan)


def _sweep(
    n: int,
    rng: np.random.Generator,
    f0: float,
    f1: float,
    f2: float,
    q: float,
    pan_from: float,
    pan_to: float,
) -> np.ndarray:
    """Noise through a band pass that rises to f1 then settles to f2, panned across the field."""
    t = np.linspace(0, 1, n)
    env = np.sin(np.pi * t) ** 1.8
    cutoff = np.where(
        t < 0.45, f0 + (f1 - f0) * (t / 0.45) ** 1.5, f1 + (f2 - f1) * ((t - 0.45) / 0.55)
    )
    nz = noise(n, rng, "pink")
    body = swept_filter(nz, cutoff, "bandpass", q, SR, 128) * env
    pan = np.linspace(pan_from, pan_to, n)
    angle = (pan + 1) * np.pi / 4
    return np.stack([body * np.cos(angle), body * np.sin(angle)], axis=1)


def whoosh(rng, duration=0.7, direction=1.0, brightness=1.0, **_):
    n = int(duration * SR)
    out = _sweep(n, rng, 250, 2600 * brightness, 500, 0.9, -0.7 * direction, 0.7 * direction)
    low = (
        swept_filter(noise(n, rng, "brown"), 220.0, "lowpass", 0.7, SR)
        * np.sin(np.pi * np.linspace(0, 1, n)) ** 2
        * 0.8
    )
    out += np.stack([low, low], axis=1)
    return _norm(dsp.fade(out, SR, 0.02, 0.1))


def swish(rng, duration=0.28, direction=1.0, brightness=1.0, **_):
    n = int(duration * SR)
    out = _sweep(n, rng, 1400, 6500 * brightness, 2400, 1.3, -0.5 * direction, 0.5 * direction)
    return _norm(dsp.fade(out, SR, 0.01, 0.05))


def pop(rng, pitch=520.0, **_):
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    f = 120.0 + (pitch - 120.0) * np.exp(-t / 0.018)
    body = np.sin(np.cumsum(f) / SR * 2 * np.pi) * np.exp(-t / 0.045)
    click = (
        signal.sosfilt(dsp.biquad("highpass", 2500, SR), noise(n, rng)) * np.exp(-t / 0.003) * 0.25
    )
    attack = np.minimum(1.0, t / 0.0015)  # the noise click must not start at full level
    return _norm(_stereo(soft_saturate((body + click) * attack, 1.2)))


def click(rng, **_):
    n = int(0.06 * SR)
    t = np.arange(n) / SR
    burst = signal.sosfilt(dsp.biquad("bandpass", 3600, SR, 1.5), noise(n, rng)) * np.exp(
        -t / 0.0016
    )
    tone = np.sin(2 * np.pi * 2300 * t) * np.exp(-t / 0.004) * 0.5
    return _norm(_stereo(burst + tone))


def tick(rng, pitch=2900.0, **_):
    n = int(0.05 * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * pitch * t) * np.exp(-t / 0.006)
    body = np.sin(2 * np.pi * pitch * 0.5 * t) * np.exp(-t / 0.012) * 0.4
    return _norm(_stereo(tone + body + noise(n, rng) * np.exp(-t / 0.001) * 0.2))


def _key(rng, big=False):
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    thock = np.sin(2 * np.pi * rng.uniform(150, 210) * t) * np.exp(-t / 0.018)
    click_ = signal.sosfilt(
        dsp.biquad("bandpass", rng.uniform(1800, 2800), SR, 1.2), noise(n, rng)
    ) * np.exp(-t / 0.004)
    return (thock * 0.9 + click_ * 0.7) * (1.2 if big else 1.0)


def typing(rng, count=14, rate=11.0, **_):
    """A burst of keystrokes with human timing: uneven gaps, the odd pause, a heavier last key."""
    gaps = rng.gamma(6.0, 1.0 / (6.0 * rate), size=count)
    gaps[rng.random(count) < 0.12] += 0.12
    starts = np.cumsum(gaps) - gaps[0]
    total = int((starts[-1] + 0.2) * SR)
    out = np.zeros(total, dtype=np.float32)
    for i, s in enumerate(starts):
        k = _key(rng, big=i == count - 1)
        a = int(s * SR)
        out[a : a + k.shape[0]] += (k * rng.uniform(0.55, 1.0))[: total - a]
    pans = rng.uniform(-0.25, 0.25)
    return _norm(_stereo(out, pans))


def riser(rng, duration=1.6, brightness=1.0, **_):
    return _norm(inst.riser(duration, rng, brightness))


def downlifter(rng, duration=1.2, **_):
    r = inst.riser(duration, rng, 0.8)[::-1]
    return _norm(dsp.fade(r, SR, 0.005, 0.2))


def impact(rng, size=1.0, **_):
    return _norm(inst.impact(rng, size))


def sub_boom(rng, size=1.0, **_):
    n = int(2.4 * SR * size)
    t = np.arange(n) / SR
    f = 32.0 + 40.0 * np.exp(-t / 0.35)
    body = np.sin(np.cumsum(f) / SR * 2 * np.pi) * np.exp(-t / (0.7 * size))
    body = soft_saturate(body * 1.4, 1.5)
    return _norm(_stereo(body * np.minimum(1.0, t / 0.004)))


def glitch(rng, duration=0.35, **_):
    n = int(duration * SR)
    out = np.zeros(n, dtype=np.float32)
    pos = 0
    while pos < n:
        seg = int(rng.integers(int(0.01 * SR), int(0.045 * SR)))
        kind = int(rng.integers(0, 3))
        t = np.arange(seg) / SR
        if kind == 0:
            chunk = np.sign(np.sin(2 * np.pi * rng.uniform(300, 2400) * t))
        elif kind == 1:
            chunk = noise(seg, rng)
        else:
            chunk = np.sin(2 * np.pi * rng.uniform(80, 1200) * t)
        hold = int(rng.integers(3, 30))
        chunk = np.repeat(chunk[::hold], hold)[:seg]  # sample and hold: the crunch
        out[pos : pos + seg] += (
            chunk[: n - pos] * rng.uniform(0.3, 1.0) * np.hanning(seg)[: n - pos]
            if pos + seg <= n
            else 0
        )
        pos += seg + int(rng.integers(0, int(0.02 * SR)))
    return _norm(_stereo(soft_saturate(out, 1.4), rng.uniform(-0.3, 0.3)))


BELL = ((1.0, 1.0, 1.0), (2.76, 0.5, 0.7), (5.4, 0.3, 0.45), (8.93, 0.15, 0.3))


def chime(rng, pitch=1318.5, **_):
    n = int(2.0 * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, amp, decay in BELL:
        out += amp * np.sin(2 * np.pi * pitch * ratio * t + rng.uniform(0, 6)) * np.exp(-t / decay)
    out += 0.4 * np.sin(2 * np.pi * pitch * 1.25 * t) * np.exp(-t / 0.5)  # a major third on top
    out *= np.minimum(1.0, t / 0.002)
    return _norm(_stereo(out, rng.uniform(-0.15, 0.15)))


def sparkle(rng, duration=1.0, **_):
    n = int(duration * SR)
    out = np.zeros((n, 2), dtype=np.float32)
    count = int(duration * 16)
    for _ in range(count):
        start = int(rng.uniform(0, 0.8) * n)
        f = rng.choice([2637, 3136, 3520, 4186, 5274, 6272])
        length = int(rng.uniform(0.08, 0.22) * SR)
        t = np.arange(length) / SR
        ping = (
            np.sin(2 * np.pi * f * t) * np.exp(-t / rng.uniform(0.03, 0.08)) * rng.uniform(0.3, 1.0)
        )
        pan = rng.uniform(-0.9, 0.9)
        end = min(n, start + length)
        out[start:end] += _stereo(ping[: end - start], pan)
    return _norm(out)


def paper(rng, duration=0.5, **_):
    n = int(duration * SR)
    t = np.arange(n) / SR
    nz = signal.sosfilt(dsp.biquad("highpass", 1800, SR, 0.7), noise(n, rng))
    crinkle = np.abs(signal.sosfilt(dsp.biquad("lowpass", 38, SR), rng.standard_normal(n))) * 6
    env = np.sin(np.pi * np.minimum(1, t / duration)) ** 0.8 * np.clip(crinkle, 0, 1)
    pops = (rng.random(n) < 90 / SR).astype(np.float32)
    texture = (
        signal.sosfilt(dsp.biquad("bandpass", 3200, SR, 0.8), pops * rng.standard_normal(n)) * 4
    )
    return _norm(_stereo(nz * env * 0.6 + texture * env, rng.uniform(-0.2, 0.2)))


def pen_scratch(rng, duration=0.55, **_):
    n = int(duration * SR)
    t = np.arange(n) / SR
    strokes = np.abs(np.sin(2 * np.pi * rng.uniform(5, 9) * t + rng.uniform(0, 6))) ** 0.7
    env = strokes * np.sin(np.pi * np.minimum(1, t / duration)) ** 0.5
    cutoff = 2800 + 1400 * np.sin(2 * np.pi * rng.uniform(3, 6) * t)
    body = swept_filter(noise(n, rng), cutoff, "bandpass", 1.4, SR, 128) * env
    return _norm(_stereo(body, rng.uniform(-0.25, 0.25)))


CATALOG: dict[str, Callable] = {
    "whoosh": whoosh,
    "swish": swish,
    "pop": pop,
    "click": click,
    "tick": tick,
    "typing": typing,
    "riser": riser,
    "downlifter": downlifter,
    "impact": impact,
    "sub-boom": sub_boom,
    "glitch": glitch,
    "chime": chime,
    "sparkle": sparkle,
    "paper": paper,
    "pen-scratch": pen_scratch,
}


def make(name: str, seed: int = 1, **params) -> np.ndarray:
    if name not in CATALOG:
        raise KeyError(name)
    return CATALOG[name](np.random.default_rng(seed), **params)

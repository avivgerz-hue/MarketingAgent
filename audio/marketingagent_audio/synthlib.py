"""Synthesis building blocks shared by the music instruments and the sound effects."""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy import signal

from .constants import SAMPLE_RATE

TABLE = 4096


@lru_cache(maxsize=256)
def _table(kind: str, harmonics: int) -> np.ndarray:
    """One cycle of a band limited wave with `harmonics` partials."""
    phase = np.arange(TABLE) / TABLE
    wave = np.zeros(TABLE)
    if kind == "sine":
        wave = np.sin(2 * np.pi * phase)
    else:
        for k in range(1, harmonics + 1):
            if kind == "saw" or (kind == "square" and k % 2 == 1):
                wave += np.sin(2 * np.pi * k * phase) / k
            elif kind == "triangle" and k % 2 == 1:
                wave += ((-1) ** ((k - 1) // 2)) * np.sin(2 * np.pi * k * phase) / (k * k)
            elif kind not in ("saw", "square", "triangle"):
                raise ValueError(kind)
    return wave / (np.abs(wave).max() + 1e-12)


def osc(
    kind: str, freq: float | np.ndarray, n: int, sr: int = SAMPLE_RATE, phase: float = 0.0
) -> np.ndarray:
    """Band limited oscillator. `freq` may be a per sample array (vibrato, glides, FM)."""
    f = np.broadcast_to(np.asarray(freq, dtype=np.float64), (n,))
    base = float(np.max(f)) if n else 1.0
    harmonics = max(1, min(160, int(0.45 * sr / max(base, 20.0)) // 4 * 4 or 1))
    table = _table(kind, harmonics)
    ph = (phase + np.cumsum(f) / sr) % 1.0
    pos = ph * TABLE
    i0 = pos.astype(np.int64) % TABLE
    frac = pos - np.floor(pos)
    return (table[i0] * (1 - frac) + table[(i0 + 1) % TABLE] * frac).astype(np.float32)


def adsr(
    n: int, sr: int, a: float, d: float, s: float, r: float, hold: int | None = None
) -> np.ndarray:
    """Envelope with exponential curves. `hold` is the sample where the key is released."""
    hold = n if hold is None else min(hold, n)
    env = np.zeros(n, dtype=np.float64)
    na, nd = max(1, int(a * sr)), max(1, int(d * sr))
    t = np.arange(hold)
    attack = (1 - np.exp(-5.0 * t / na)) / (1 - np.exp(-5.0))
    decay = s + (1 - s) * np.exp(-5.0 * np.maximum(t - na, 0) / nd)
    env[:hold] = np.where(t < na, attack, decay)
    if hold < n:
        level = env[hold - 1] if hold > 0 else 0.0
        env[hold:] = level * np.exp(-5.0 * np.arange(n - hold) / max(1, int(r * sr)))
    return env.astype(np.float32)


def noise(n: int, rng: np.random.Generator, color: str = "white") -> np.ndarray:
    white = rng.standard_normal(n).astype(np.float32)
    if color == "white":
        return white
    if color == "pink":
        b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
        a = [1, -2.494956002, 2.017265875, -0.522189400]
        return (signal.lfilter(b, a, white) * 6.0).astype(np.float32)
    if color == "brown":
        brown = signal.lfilter([1], [1, -0.995], white)
        return (brown / (np.abs(brown).max() + 1e-9)).astype(np.float32)
    raise ValueError(color)


def swept_filter(
    x: np.ndarray,
    cutoffs: np.ndarray | float,
    kind: str = "lowpass",
    q: float = 0.8,
    sr: int = SAMPLE_RATE,
    block: int = 256,
) -> np.ndarray:
    """A filter whose cutoff changes over time. `cutoffs` is a scalar or one value per sample."""
    from .dsp import biquad

    n = x.shape[0]
    cut = np.broadcast_to(np.asarray(cutoffs, dtype=np.float64), (n,))
    out = np.zeros(x.shape, dtype=np.float32)
    zi = np.zeros((1, 2, *x.shape[1:]))
    for start in range(0, n, block):
        end = min(n, start + block)
        freq = float(np.clip(cut[start:end].mean(), 20.0, sr * 0.45))
        y, zi = signal.sosfilt(biquad(kind, freq, sr, q), x[start:end], axis=0, zi=zi)
        out[start:end] = y
    return out


def chorus(
    x: np.ndarray,
    sr: int = SAMPLE_RATE,
    depth_ms: float = 5.0,
    rate: float = 0.35,
    mix: float = 0.5,
) -> np.ndarray:
    """Stereo chorus from two slowly modulated delay lines. Returns stereo."""
    mono = x if x.ndim == 1 else x.mean(axis=1)
    n = mono.shape[0]
    t = np.arange(n) / sr
    wet = []
    for phase, base in ((0.0, 14.0), (np.pi * 0.7, 19.0)):
        pos = np.arange(n) - (base + depth_ms * np.sin(2 * np.pi * rate * t + phase)) / 1000 * sr
        i0 = np.clip(np.floor(pos).astype(np.int64), 0, n - 1)
        i1 = np.clip(i0 + 1, 0, n - 1)
        frac = pos - np.floor(pos)
        wet.append(mono[i0] * (1 - frac) + mono[i1] * frac)
    side = np.stack(wet, axis=1)
    dry = x if x.ndim == 2 else np.stack([x, x], axis=1)
    return (dry * (1 - mix * 0.4) + side * mix).astype(np.float32)


def echo(
    x: np.ndarray,
    seconds: float,
    feedback: float = 0.35,
    mix: float = 0.3,
    sr: int = SAMPLE_RATE,
    lowpass_hz: float = 4500.0,
    taps: int = 8,
) -> np.ndarray:
    """A feedback echo that darkens as it repeats, like tape. The right side lags a little."""
    d = int(seconds * sr)
    stereo = x if x.ndim == 2 else np.stack([x, x], axis=1)
    n = stereo.shape[0]
    wet = np.zeros_like(stereo)
    one_pole = signal.butter(1, lowpass_hz, "lowpass", fs=sr, output="sos")
    cur = stereo
    for k in range(1, taps + 1):
        if d * k >= n or feedback**k < 0.01:
            break
        shifted = np.zeros_like(stereo)
        shifted[d:] = cur[: n - d]
        cur = signal.sosfilt(one_pole, shifted, axis=0) * feedback
        wet += cur
    wet[:, 1] = np.roll(wet[:, 1], int(0.013 * sr))
    return (stereo + wet * mix).astype(np.float32)


def soft_saturate(x: np.ndarray, drive: float = 1.5) -> np.ndarray:
    return (np.tanh(x * drive) / np.tanh(drive)).astype(np.float32)


def stereo_width(x: np.ndarray, width: float) -> np.ndarray:
    mid, side = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    return np.stack([mid + side * width, mid - side * width], axis=1).astype(np.float32)

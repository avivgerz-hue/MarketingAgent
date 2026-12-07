"""Procedural reverb: impulse responses made from shaped noise, applied by convolution.

Nothing here is recorded, so it is CC0 by construction. An IR is built from a few early
reflections, then a dense tail of decorrelated noise whose high frequencies die faster than the
lows (as in a real room), with a predelay. Stereo decorrelation comes from separate noise per side.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy import signal

from .constants import SAMPLE_RATE

ROOMS = {
    # name: (rt60 seconds, predelay ms, high damping, early reflection level, width)
    "room": (0.45, 6.0, 0.55, 0.35, 0.8),
    "studio": (0.7, 9.0, 0.5, 0.3, 0.9),
    "plate": (1.5, 12.0, 0.35, 0.1, 1.0),
    "hall": (2.4, 22.0, 0.45, 0.2, 1.0),
    "cathedral": (4.2, 35.0, 0.55, 0.15, 1.0),
    "gated": (0.55, 0.0, 0.2, 0.0, 1.0),
}


@lru_cache(maxsize=32)
def impulse_response(room: str, seed: int = 7, sr: int = SAMPLE_RATE) -> np.ndarray:
    if room not in ROOMS:
        raise ValueError(f"unknown room {room}; choose from {sorted(ROOMS)}")
    rt60, predelay_ms, damping, early, width = ROOMS[room]
    rng = np.random.default_rng(seed)
    n = int((rt60 * 1.15 + predelay_ms / 1000) * sr)
    t = np.arange(n) / sr
    pre = int(predelay_ms / 1000 * sr)
    out = np.zeros((n, 2), dtype=np.float64)
    after = np.maximum(t - pre / sr, 0)
    decay = np.exp(-6.9078 * after / rt60)  # -60 dB at rt60
    hi_decay = np.exp(-6.9078 * after / (rt60 * (1 - damping)))
    low_sos = signal.butter(2, 900, "lowpass", fs=sr, output="sos")
    for ch in range(2):
        noise = rng.standard_normal(n)
        low = signal.sosfilt(low_sos, noise)
        high = noise - low
        tail = low * decay + high * hi_decay * 0.6
        tail[:pre] = 0
        out[:, ch] = tail * np.minimum(1.0, after / 0.012)  # bloom instead of a click
        if early > 0:
            for _ in range(7):
                d = int((predelay_ms / 1000 + rng.uniform(0.004, 0.06)) * sr)
                if d < n:
                    out[d, ch] += early * rng.uniform(0.4, 1.0) * rng.choice([-1, 1])
    if width < 1.0:
        mid = out.mean(axis=1, keepdims=True)
        out = mid + (out - mid) * width
    out /= np.sqrt((out**2).sum()) + 1e-12
    return out.astype(np.float32)


def _convolve(stereo: np.ndarray, ir: np.ndarray) -> np.ndarray:
    n = stereo.shape[0]
    left = signal.oaconvolve(stereo[:, 0], ir[:, 0])[:n]
    right = signal.oaconvolve(stereo[:, 1], ir[:, 1])[:n]
    return np.stack([left, right], axis=1)


def reverb_send(
    x: np.ndarray, room: str, seed: int = 7, sr: int = SAMPLE_RATE, tail: float = 0.0
) -> np.ndarray:
    """Only the wet part, so it can be summed from many sources. `tail` extends the output."""
    stereo = x if x.ndim == 2 else np.stack([x, x], axis=1)
    if tail > 0:
        stereo = np.vstack([stereo, np.zeros((int(tail * sr), 2), dtype=stereo.dtype)])
    return (_convolve(stereo, impulse_response(room, seed, sr)) * 3.0).astype(np.float32)


def apply_reverb(
    x: np.ndarray, room: str, wet: float = 0.25, seed: int = 7, sr: int = SAMPLE_RATE
) -> np.ndarray:
    """Dry plus a reverb of `room`. `wet` is the level of the wet signal."""
    stereo = x if x.ndim == 2 else np.stack([x, x], axis=1)
    return (stereo + wet * reverb_send(stereo, room, seed, sr)).astype(np.float32)

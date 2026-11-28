"""Small, dependable signal processing building blocks (filters, dynamics, loudness)."""

from __future__ import annotations

from math import gcd

import numpy as np
from scipy import signal

from .constants import SAMPLE_RATE


def db_to_lin(db: float | np.ndarray) -> float | np.ndarray:
    return 10.0 ** (np.asarray(db) / 20.0) if isinstance(db, np.ndarray) else 10.0 ** (db / 20.0)


def lin_to_db(x: float | np.ndarray, floor: float = -120.0) -> float | np.ndarray:
    return 20.0 * np.log10(np.maximum(np.abs(x), 10.0 ** (floor / 20.0)))


def midi_to_hz(note: float) -> float:
    return 440.0 * 2.0 ** ((note - 69.0) / 12.0)


# ---- filters (RBJ audio EQ cookbook) ---------------------------------------------------------


def _sos(b: np.ndarray, a: np.ndarray) -> np.ndarray:
    return np.array([[*b, *a]]) / a[0]


def biquad(kind: str, freq: float, sr: int = SAMPLE_RATE, q: float = 0.707, gain_db: float = 0.0):
    w0 = 2.0 * np.pi * freq / sr
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / (2.0 * q)
    amp = 10.0 ** (gain_db / 40.0)
    if kind == "lowpass":
        b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == "highpass":
        b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == "bandpass":
        b = [alpha, 0.0, -alpha]
        a = [1 + alpha, -2 * cw, 1 - alpha]
    elif kind == "peak":
        b = [1 + alpha * amp, -2 * cw, 1 - alpha * amp]
        a = [1 + alpha / amp, -2 * cw, 1 - alpha / amp]
    elif kind == "lowshelf":
        t = 2.0 * np.sqrt(amp) * alpha
        b = [
            amp * ((amp + 1) - (amp - 1) * cw + t),
            2 * amp * ((amp - 1) - (amp + 1) * cw),
            amp * ((amp + 1) - (amp - 1) * cw - t),
        ]
        a = [
            (amp + 1) + (amp - 1) * cw + t,
            -2 * ((amp - 1) + (amp + 1) * cw),
            (amp + 1) + (amp - 1) * cw - t,
        ]
    elif kind == "highshelf":
        t = 2.0 * np.sqrt(amp) * alpha
        b = [
            amp * ((amp + 1) + (amp - 1) * cw + t),
            -2 * amp * ((amp - 1) + (amp + 1) * cw),
            amp * ((amp + 1) + (amp - 1) * cw - t),
        ]
        a = [
            (amp + 1) - (amp - 1) * cw + t,
            2 * ((amp - 1) - (amp + 1) * cw),
            (amp + 1) - (amp - 1) * cw - t,
        ]
    else:
        raise ValueError(f"unknown filter kind {kind}")
    return _sos(np.array(b, dtype=np.float64), np.array(a, dtype=np.float64))


def apply_filters(x: np.ndarray, *sections: np.ndarray) -> np.ndarray:
    """Run biquads over a (n,) or (n, ch) array along time."""
    if not sections:
        return x
    sos = np.vstack(sections)
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def resample(x: np.ndarray, sr_in: int, sr_out: int) -> np.ndarray:
    if sr_in == sr_out:
        return x
    g = gcd(sr_in, sr_out)
    return signal.resample_poly(x, sr_out // g, sr_in // g, axis=0).astype(np.float32)


# ---- shaping ---------------------------------------------------------------------------------


def fade(x: np.ndarray, sr: int, fade_in: float = 0.0, fade_out: float = 0.0) -> np.ndarray:
    out = x.copy()
    n = out.shape[0]
    ni = min(n, round(fade_in * sr))
    no = min(n, round(fade_out * sr))
    if ni > 0:
        ramp = np.sin(np.linspace(0, np.pi / 2, ni, endpoint=False)) ** 2
        out[:ni] *= ramp.reshape((-1,) + (1,) * (out.ndim - 1))
    if no > 0:
        ramp = np.cos(np.linspace(0, np.pi / 2, no, endpoint=True)) ** 2
        out[n - no :] *= ramp.reshape((-1,) + (1,) * (out.ndim - 1))
    return out


def to_stereo(x: np.ndarray) -> np.ndarray:
    if x.ndim == 1:
        return np.stack([x, x], axis=1)
    if x.shape[1] == 1:
        return np.repeat(x, 2, axis=1)
    return x[:, :2]


def pan_stereo(x: np.ndarray, pan: float) -> np.ndarray:
    """Constant power pan. -1 is left, 1 is right. Input is mono (n,)."""
    angle = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    mono = x if x.ndim == 1 else x.mean(axis=1)
    return np.stack([mono * np.cos(angle), mono * np.sin(angle)], axis=1).astype(np.float32)


def add_at(
    buf: np.ndarray, clip: np.ndarray, at_sec: float, sr: int = SAMPLE_RATE, gain: float = 1.0
):
    """Mix `clip` into `buf` in place at a time. Anything past the end of `buf` is dropped."""
    start = round(at_sec * sr)
    if start >= buf.shape[0] or start + clip.shape[0] <= 0:
        return
    src0 = max(0, -start)
    dst0 = max(0, start)
    n = min(clip.shape[0] - src0, buf.shape[0] - dst0)
    if n <= 0:
        return
    buf[dst0 : dst0 + n] += clip[src0 : src0 + n] * gain


def soft_clip(x: np.ndarray, drive: float = 1.0) -> np.ndarray:
    return np.tanh(x * drive) / np.tanh(drive)


def compress(
    x: np.ndarray,
    sr: int = SAMPLE_RATE,
    threshold_db: float = -18.0,
    ratio: float = 3.0,
    attack_ms: float = 15.0,
    release_ms: float = 150.0,
    makeup_db: float = 0.0,
    knee_db: float = 6.0,
) -> np.ndarray:
    """Feed forward compressor. Gain is computed on a 1 ms grid and interpolated."""
    mono = np.abs(x if x.ndim == 1 else x.max(axis=1))
    block = max(1, sr // 1000)
    n_blocks = int(np.ceil(mono.size / block))
    padded = np.zeros(n_blocks * block, dtype=np.float64)
    padded[: mono.size] = mono
    peaks = padded.reshape(n_blocks, block).max(axis=1)
    level_db = 20.0 * np.log10(np.maximum(peaks, 1e-9))
    over = level_db - threshold_db
    half = knee_db / 2.0
    reduction = np.where(
        over <= -half,
        0.0,
        np.where(
            over >= half,
            over * (1 - 1 / ratio),
            ((over + half) ** 2) / (2 * knee_db) * (1 - 1 / ratio) if knee_db > 0 else 0.0,
        ),
    )
    atk = np.exp(-1.0 / max(attack_ms, 0.1))
    rel = np.exp(-1.0 / max(release_ms, 0.1))
    smoothed = np.zeros_like(reduction)
    state = 0.0
    for i, target in enumerate(reduction):
        coef = atk if target > state else rel
        state = coef * state + (1 - coef) * target
        smoothed[i] = state
    gain_db = -smoothed + makeup_db
    grid = (np.arange(n_blocks) + 0.5) * block
    full = np.interp(np.arange(x.shape[0]), grid, gain_db)
    gain = 10.0 ** (full / 20.0)
    return (x * (gain if x.ndim == 1 else gain[:, None])).astype(np.float32)


def limit_peak(x: np.ndarray, ceiling_db: float = -1.0, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Transparent lookahead limiter for stems. The mix is finished by FFmpeg's limiter."""
    ceiling = 10.0 ** (ceiling_db / 20.0)
    peak = np.abs(x if x.ndim == 1 else x.max(axis=1))
    need = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    look = max(1, int(0.005 * sr))
    # the gain is the minimum over a centred window, then smoothed so it never clicks
    from scipy.ndimage import minimum_filter1d, uniform_filter1d

    g = minimum_filter1d(need, size=2 * look + 1, mode="nearest")
    g = uniform_filter1d(g, size=2 * look + 1, mode="nearest")
    out = x * (g if x.ndim == 1 else g[:, None])
    over = np.abs(out).max()
    if over > ceiling:
        out = out * (ceiling / over)
    return out.astype(np.float32)


# ---- loudness (ITU-R BS.1770-4) ----------------------------------------------------------------


def _k_weight(x: np.ndarray, sr: int) -> np.ndarray:
    # Shelf and high-pass stages from BS.1770, designed for any rate with the bilinear transform.
    f0, q, gain_db = 1681.974450955533, 0.7071752369554196, 3.999843853973347
    k = np.tan(np.pi * f0 / sr)
    vh = 10.0 ** (gain_db / 20.0)
    vb = vh**0.4996667741545416
    a0 = 1.0 + k / q + k * k
    b_shelf = np.array(
        [(vh + vb * k / q + k * k) / a0, 2.0 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0]
    )
    a_shelf = np.array([1.0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0])
    f1, q1 = 38.13547087602444, 0.5003270373238773
    k1 = np.tan(np.pi * f1 / sr)
    a0h = 1.0 + k1 / q1 + k1 * k1
    b_hp = np.array([1.0, -2.0, 1.0])
    a_hp = np.array([1.0, 2.0 * (k1 * k1 - 1.0) / a0h, (1.0 - k1 / q1 + k1 * k1) / a0h])
    y = signal.lfilter(b_shelf, a_shelf, x, axis=0)
    return signal.lfilter(b_hp, a_hp, y, axis=0)


def integrated_lufs(x: np.ndarray, sr: int = SAMPLE_RATE) -> float:
    """Gated integrated loudness. Mono is treated as one front channel."""
    data = x[:, None] if x.ndim == 1 else x
    weighted = _k_weight(data.astype(np.float64), sr)
    block, step = int(0.4 * sr), int(0.1 * sr)
    if weighted.shape[0] < block:
        pad = np.zeros((block - weighted.shape[0], weighted.shape[1]))
        weighted = np.vstack([weighted, pad])
    sq = (weighted**2).sum(axis=1)
    csum = np.concatenate([[0.0], np.cumsum(sq)])
    starts = np.arange(0, weighted.shape[0] - block + 1, step)
    power = (csum[starts + block] - csum[starts]) / block
    loud = -0.691 + 10.0 * np.log10(np.maximum(power, 1e-12))
    keep = loud > -70.0
    if not keep.any():
        return -70.0
    rel = -0.691 + 10.0 * np.log10(power[keep].mean()) - 10.0
    keep &= loud > rel
    if not keep.any():
        return -70.0
    return float(-0.691 + 10.0 * np.log10(power[keep].mean()))


def short_term_lufs(
    x: np.ndarray, sr: int = SAMPLE_RATE, hop: float = 0.5
) -> tuple[np.ndarray, np.ndarray]:
    """Momentary (400 ms) loudness over time. Returns (times, lufs)."""
    data = x[:, None] if x.ndim == 1 else x
    weighted = _k_weight(data.astype(np.float64), sr)
    block, step = int(0.4 * sr), int(hop * sr)
    sq = (weighted**2).sum(axis=1)
    csum = np.concatenate([[0.0], np.cumsum(sq)])
    starts = np.arange(0, max(1, weighted.shape[0] - block + 1), step)
    ends = np.minimum(starts + block, weighted.shape[0])
    power = (csum[ends] - csum[starts]) / np.maximum(ends - starts, 1)
    return (starts + block / 2) / sr, -0.691 + 10.0 * np.log10(np.maximum(power, 1e-12))


def true_peak_db(x: np.ndarray, sr: int = SAMPLE_RATE) -> float:
    up = signal.resample_poly(x, 4, 1, axis=0)
    return float(lin_to_db(np.abs(up).max()))


def rms_db(x: np.ndarray) -> float:
    return float(lin_to_db(np.sqrt(np.mean(np.square(x, dtype=np.float64)) + 1e-18)))


def envelope(
    x: np.ndarray, sr: int, window: float = 0.05, hop: float = 0.025
) -> tuple[np.ndarray, np.ndarray]:
    """RMS envelope in dBFS. Returns (times, db)."""
    mono = x if x.ndim == 1 else x.mean(axis=1)
    w, h = max(1, int(window * sr)), max(1, int(hop * sr))
    sq = np.concatenate([[0.0], np.cumsum(mono.astype(np.float64) ** 2)])
    starts = np.arange(0, max(1, mono.size - w + 1), h)
    ends = np.minimum(starts + w, mono.size)
    power = (sq[ends] - sq[starts]) / np.maximum(ends - starts, 1)
    return (starts + w / 2) / sr, 10.0 * np.log10(np.maximum(power, 1e-12))

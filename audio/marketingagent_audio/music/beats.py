"""Beat and tempo detection for music we did not compose (the user's own track, or a model's).

Onset strength from a spectral flux, tempo from the autocorrelation of that curve with a prior
around 120 BPM, and beat times from dynamic programming (Ellis 2007): beats should fall on strong
onsets and be evenly spaced. Downbeats are the beat phase with the most low frequency energy.
"""

from __future__ import annotations

import numpy as np
from scipy import signal

from ..constants import SAMPLE_RATE
from ..wavio import AudioError, load_audio

HOP = 512
N_FFT = 2048
LATENCY_S = 0.0165
"""The detector sees an onset this much early (the analysis window starts before the hit lands).
Measured against music with a known grid, then removed."""


def onset_envelope(mono: np.ndarray, sr: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray, float]:
    """Onset strength per frame, low band strength per frame, and the frame rate."""
    f, _, z = signal.stft(
        mono, sr, nperseg=N_FFT, noverlap=N_FFT - HOP, boundary=None, padded=False
    )
    mag = np.log1p(np.abs(z) * 40.0)
    band = (f > 30) & (f < 9000)
    flux = np.maximum(mag[band][:, 1:] - mag[band][:, :-1], 0.0)
    onset = np.concatenate([[0.0], flux.sum(axis=0)])
    low = (f > 30) & (f < 150)
    low_flux = np.maximum(mag[low][:, 1:] - mag[low][:, :-1], 0.0)
    low_onset = np.concatenate([[0.0], low_flux.sum(axis=0)])
    rate = sr / HOP
    # remove the slow trend so only events remain
    win = max(3, int(0.5 * rate)) | 1
    onset = np.maximum(onset - signal.medfilt(onset, win), 0.0)
    low_onset = np.maximum(low_onset - signal.medfilt(low_onset, win), 0.0)
    return onset, low_onset, rate


def estimate_tempo(
    onset: np.ndarray, rate: float, lo: float = 60.0, hi: float = 190.0, prior: float = 118.0
) -> tuple[float, float]:
    """BPM and a 0-1 confidence from the autocorrelation of the onset curve."""
    x = onset - onset.mean()
    if np.allclose(x, 0):
        raise AudioError("No rhythm found in this audio.", "no-beat")
    ac = signal.correlate(x, x, mode="full")[x.size - 1 :]
    ac /= ac[0] + 1e-12
    lags = np.arange(1, ac.size)
    bpm = 60.0 * rate / lags
    mask = (bpm >= lo) & (bpm <= hi)
    weight = np.exp(-0.5 * (np.log2(bpm / prior) / 0.9) ** 2)
    # reward lags whose double and half also correlate: a steady pulse, not a one off
    score = ac[1:] * weight
    for mult in (2, 3):
        idx = np.minimum(lags * mult, ac.size - 1)
        score = score + 0.5 * ac[idx] * weight / mult
    score = np.where(mask, score, -np.inf)
    best = int(np.argmax(score))
    lag = float(lags[best])
    # parabolic refinement around the peak
    if 1 <= best < ac.size - 2:
        y0, y1, y2 = ac[best], ac[best + 1], ac[best + 2]
        denom = y0 - 2 * y1 + y2
        if abs(denom) > 1e-9:
            lag += 0.5 * (y0 - y2) / denom
    tempo = 60.0 * rate / lag
    conf = float(np.clip(ac[best + 1] / max(ac[1:].max(), 1e-9), 0, 1))
    return tempo, conf


def track_beats(onset: np.ndarray, rate: float, bpm: float, tightness: float = 100.0) -> np.ndarray:
    """Beat frame indices by dynamic programming over onset strength and tempo consistency."""
    period = 60.0 * rate / bpm
    n = onset.size
    norm = onset / (np.std(onset) + 1e-9)
    smooth = np.convolve(
        norm, signal.windows.gaussian(max(3, int(period / 16) | 1), period / 32), "same"
    )
    score = smooth.copy()
    back = np.full(n, -1, dtype=np.int64)
    lo, hi = round(period * 0.5), round(period * 2.0)
    offsets = np.arange(lo, hi + 1)
    penalty = -tightness * (np.log(offsets / period) ** 2)
    for i in range(n):
        prev = i - offsets
        valid = prev >= 0
        if not valid.any():
            continue
        cand = score[prev[valid]] + penalty[valid]
        k = int(np.argmax(cand))
        score[i] = smooth[i] + cand[k]
        back[i] = prev[valid][k]
    # start the backtrace from the best of the last beat period
    tail = slice(max(0, n - int(period)), n)
    i = int(np.argmax(score[tail])) + tail.start
    beats = [i]
    while back[i] >= 0:
        i = int(back[i])
        beats.append(i)
    return np.array(beats[::-1])


def refine_phase(beats: np.ndarray, onset: np.ndarray) -> np.ndarray:
    """Nudge each beat to the strongest onset within a few frames, keeping order."""
    out = beats.copy()
    for k, b in enumerate(beats):
        lo, hi = max(0, b - 2), min(onset.size, b + 3)
        out[k] = lo + int(np.argmax(onset[lo:hi]))
    return np.maximum.accumulate(out)


def detect(
    path_or_audio, sr: int = SAMPLE_RATE, beats_per_bar: int = 4, bpm_hint: float | None = None
) -> dict:
    """Tempo, beats, downbeats and bars of an audio file (or a mono array at `sr`)."""
    if isinstance(path_or_audio, np.ndarray):
        mono = path_or_audio if path_or_audio.ndim == 1 else path_or_audio.mean(axis=1)
    else:
        mono = load_audio(path_or_audio, sr, channels=1)[:, 0]
    if mono.size < sr * 3:
        raise AudioError("Beat detection needs at least 3 seconds of audio.", "too-short")
    onset, low, rate = onset_envelope(mono, sr)
    bpm, conf = (bpm_hint, 1.0) if bpm_hint else estimate_tempo(onset, rate)
    frames = refine_phase(track_beats(onset, rate, bpm), onset)
    times = frames / rate + LATENCY_S
    if times.size < 4:
        raise AudioError("Could not find a steady beat.", "no-beat")
    intervals = np.diff(times)
    bpm_measured = 60.0 / float(np.median(intervals))
    # downbeat: the phase of the bar whose beats carry the most low frequency energy
    strengths = np.array(
        [
            low[max(0, f - 1) : f + 3].max(initial=0.0)
            + 0.3 * onset[max(0, f - 1) : f + 3].max(initial=0.0)
            for f in frames
        ]
    )
    phase_scores = [
        strengths[p::beats_per_bar].sum() / max(1, len(strengths[p::beats_per_bar]))
        for p in range(beats_per_bar)
    ]
    phase = int(np.argmax(phase_scores))
    downbeats = times[phase::beats_per_bar]
    spread = float(np.std(intervals) / np.median(intervals))
    return {
        "bpm": round(bpm_measured, 3),
        "tempoEstimate": round(float(bpm), 3),
        "confidence": round(float(np.clip(conf * (1.0 - min(spread * 3, 0.8)), 0, 1)), 3),
        "beatsPerBar": beats_per_bar,
        "beats": [round(float(t), 4) for t in times],
        "downbeats": [round(float(t), 4) for t in downbeats],
        "downbeatPhase": phase,
        "duration": round(mono.size / sr, 3),
        "offset": round(float(times[0]), 4),
    }

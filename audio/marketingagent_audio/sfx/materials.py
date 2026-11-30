"""What a sound is made of. Every pack has a material (glass, paper, synth, wood, digital) and every
sound effect is colored by it: the same event is a glass tap in one film and a wood knock in
another. The coloring adds partials and texture at the sound's own peak, so the timing is unchanged.
"""

from __future__ import annotations

import numpy as np
from scipy import signal

from .. import dsp
from ..constants import SAMPLE_RATE
from ..synthlib import noise, soft_saturate

SR = SAMPLE_RATE
MATERIALS = ("glass", "paper", "synth", "wood", "digital")

#: reverb room and send level (0 to 1) per material: the space the film's sounds live in
SPACE = {
    "glass": ("plate", 0.34),
    "paper": ("room", 0.14),
    "synth": ("hall", 0.28),
    "wood": ("room", 0.2),
    "digital": ("studio", 0.1),
}

# how much of the colored layer is mixed in, by sound role
ROLE_AMOUNT = {"tap": 1.0, "move": 0.5, "impact": 0.7, "tick": 0.8, "sting": 0.8}


def _ring(freqs: list[tuple[float, float, float]], n: int, phase: float = 0.0) -> np.ndarray:
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f, amp, tau in freqs:
        out += amp * np.sin(2 * np.pi * f * t + phase) * np.exp(-t / tau)
    return out


#: sounds with no sharp attack: their peak is where the swell is, found with a wider window
BROAD = {
    "whoosh",
    "swish",
    "riser",
    "downlifter",
    "paper",
    "pen-scratch",
    "sparkle",
    "glitch",
    "typing",
}


def hit_window(sound: str) -> float:
    """Seconds of smoothing that find a sound's hit: short for a tap, long for a swell."""
    return 0.04 if sound in BROAD else 0.003


def _onset(clip: np.ndarray, window: float = 0.003) -> int:
    """The sample where the clip's loudest stretch is: the sound's hit."""
    mono = np.abs(clip).max(axis=1) if clip.ndim == 2 else np.abs(clip)
    win = max(1, int(window * SR))
    env = np.convolve(mono, np.ones(win) / win, mode="same")
    return int(np.argmax(env))


def peak_offset(clip: np.ndarray, window: float = 0.003) -> float:
    """Seconds from a clip's start to its loudest moment: where it hits the picture."""
    return _onset(clip, window) / SR


def colorize(
    clip: np.ndarray,
    material: str,
    rng: np.random.Generator,
    role: str = "tap",
    pitch: float = 1.0,
) -> np.ndarray:
    """Adds the material's character to a clip, anchored on the clip's own peak."""
    if material not in MATERIALS:
        raise ValueError(f"unknown material {material}")
    amount = ROLE_AMOUNT.get(role, 0.6)
    n = clip.shape[0]
    at = _onset(clip)
    tail = min(n - at, int(0.6 * SR))
    if tail < 64:
        return clip
    base = float(rng.uniform(0.96, 1.04)) * pitch
    layer = np.zeros(tail)
    if material == "glass":
        f0 = 1980.0 * base
        layer = _ring(
            [
                (f0, 1.0, 0.11),
                (f0 * 2.76, 0.5, 0.07),
                (f0 * 5.4, 0.28, 0.04),
                (f0 * 8.93, 0.14, 0.025),
            ],
            tail,
            float(rng.uniform(0, 6)),
        )
        layer *= np.minimum(1.0, np.arange(tail) / (0.0008 * SR))
        gain = 0.34
    elif material == "wood":
        f0 = 520.0 * base
        layer = _ring([(f0, 1.0, 0.03), (f0 * 2.31, 0.55, 0.022), (f0 * 4.1, 0.25, 0.012)], tail)
        layer += 0.35 * noise(tail, rng) * np.exp(-np.arange(tail) / (0.002 * SR))
        layer *= np.minimum(1.0, np.arange(tail) / (0.0004 * SR))
        gain = 0.55
    elif material == "paper":
        nz = signal.sosfilt(dsp.biquad("bandpass", 4200 * base, SR, 0.7), noise(tail, rng))
        layer = nz * np.exp(-np.arange(tail) / (0.05 * SR)) * 1.4
        layer *= np.minimum(1.0, np.arange(tail) / (0.001 * SR))
        gain = 0.5
    elif material == "synth":
        t = np.arange(tail) / SR
        f0 = 330.0 * base
        saw = signal.sawtooth(2 * np.pi * np.cumsum(f0 * (1 + 0.5 * np.exp(-t / 0.04))) / SR)
        saw2 = signal.sawtooth(
            2 * np.pi * np.cumsum(f0 * 1.007 * (1 + 0.5 * np.exp(-t / 0.04))) / SR
        )
        layer = (saw + saw2) * 0.5 * np.exp(-t / 0.12)
        layer = signal.sosfilt(dsp.biquad("lowpass", 2400, SR, 0.8), layer)
        layer *= np.minimum(1.0, np.arange(tail) / (0.001 * SR))
        gain = 0.4
    else:  # digital
        t = np.arange(tail) / SR
        f0 = 1760.0 * base
        sq = np.sign(np.sin(2 * np.pi * f0 * t)) * np.exp(-t / 0.035)
        sq2 = np.sign(np.sin(2 * np.pi * f0 * 1.5 * t)) * np.exp(-t / 0.02) * 0.5
        layer = np.repeat((sq + sq2)[::4], 4)[:tail]  # sample and hold: the crunch
        gain = 0.22
    layer = layer / (np.abs(layer).max() + 1e-9)
    mono_peak = float(np.abs(clip).max() or 1.0)
    coloured = clip.copy()
    stereo = np.stack([layer, layer], axis=1) if clip.ndim == 2 else layer
    coloured[at : at + tail] += (stereo * gain * amount * mono_peak).astype(np.float32)
    if material == "digital" and role in ("move", "impact"):
        # a little bit crushing across the whole clip
        crushed = np.round(coloured * 24.0) / 24.0
        coloured = (0.6 * coloured + 0.4 * crushed).astype(np.float32)
    if material == "glass" and role == "move":
        coloured = signal.sosfilt(dsp.biquad("highshelf", 5200, SR, 0.7, 3.0), coloured, axis=0)
    if material == "wood":
        coloured = signal.sosfilt(dsp.biquad("lowshelf", 300, SR, 0.7, 2.0), coloured, axis=0)
    if material == "synth":
        coloured = soft_saturate(coloured, 1.15)
    top = float(np.abs(coloured).max())
    base_peak = float(np.abs(clip).max())
    if top > 1e-9 and base_peak > 0:
        coloured = coloured * (base_peak / top)
    return coloured.astype(np.float32)

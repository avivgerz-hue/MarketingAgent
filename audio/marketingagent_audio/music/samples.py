"""The bundled CC0 instrument samples: loading, pitching, looping and playing single notes."""

from __future__ import annotations

import json
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

from .. import dsp
from ..constants import SAMPLE_RATE
from ..wavio import AudioError, load_audio

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"
SOURCE_RATE = 44_100
SUSTAINED = {"cello", "viola", "violin", "cymbal-swell"}
"""Instruments whose notes are held with a loop when they outlast the recording."""


@lru_cache(maxsize=1)
def manifest() -> dict:
    path = SAMPLES_DIR / "manifest.json"
    if not path.exists():
        raise AudioError(
            "The bundled instrument samples are missing.",
            "samples-missing",
            "Reinstall MarketingAgent; audio/marketingagent_audio/samples/ should hold them.",
        )
    return json.loads(path.read_text("utf8"))


def instruments() -> list[str]:
    return sorted(manifest()["instruments"])


@lru_cache(maxsize=512)
def _raw(file: str) -> np.ndarray:
    """A sample at the source rate, levelled so every recording peaks at the same height."""
    x = load_audio(SAMPLES_DIR / file, SOURCE_RATE, channels=1)[:, 0]
    peak = float(np.abs(x[: int(0.9 * SOURCE_RATE)]).max())
    return (x * (0.7 / peak)).astype(np.float32) if peak > 1e-6 else x


@lru_cache(maxsize=1024)
def _pitched(file: str, semitones_x20: int) -> np.ndarray:
    """A sample moved by a number of semitones (in 1/20ths) and converted to the working rate."""
    ratio = 2.0 ** (semitones_x20 / 20.0 / 12.0)
    frac = Fraction(SAMPLE_RATE / SOURCE_RATE / ratio).limit_denominator(300)
    return signal.resample_poly(_raw(file), frac.numerator, frac.denominator).astype(np.float32)


def nearest(instrument: str, midi: float) -> dict:
    items = manifest()["instruments"].get(instrument)
    if not items:
        raise AudioError(f'No samples for instrument "{instrument}".', "unknown-instrument")
    pitched = [e for e in items if "root" in e]
    if not pitched:
        return items[0]
    # prefer a sample at or below the note: shifting up costs less naturalness than down
    best = min(pitched, key=lambda e: abs(midi - e["root"]) + (0.4 if e["root"] > midi else 0.0))
    return best


def pick_variant(instrument: str, index: int) -> dict:
    items = manifest()["instruments"][instrument]
    return items[index % len(items)]


def extend_sustain(x: np.ndarray, need: int, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Hold a sustained recording longer by cross fading a steady middle section into itself."""
    if need <= len(x):
        return x
    start, end = int(len(x) * 0.30), int(len(x) * 0.80)
    cross = min(int(0.45 * sr), (end - start) // 2)
    out = x[:end].copy()
    fade_in = np.sin(np.linspace(0, np.pi / 2, cross)) ** 2
    while len(out) < need + (len(x) - end):
        nxt = x[start:end].copy()
        out[-cross:] = out[-cross:] * (1 - fade_in) + nxt[:cross] * fade_in
        out = np.concatenate([out, nxt[cross:]])
    return np.concatenate([out, x[end:]])


def play(
    instrument: str,
    midi: float,
    duration: float,
    velocity: float = 0.8,
    variant: int = 0,
    release: float = 0.25,
    sr: int = SAMPLE_RATE,
) -> np.ndarray:
    """One note: pitched, shaped by velocity, held for `duration`, then released."""
    entry = (
        nearest(instrument, midi)
        if "root" in manifest()["instruments"][instrument][0]
        else pick_variant(instrument, variant)
    )
    if "root" in entry:
        offset = midi - entry["root"] - entry.get("cents", 0.0) / 100.0
        x = _pitched(entry["file"], round(offset * 20))
    else:
        x = _pitched(entry["file"], 0)
    hold = int((duration + release) * sr)
    if instrument in SUSTAINED:
        x = extend_sustain(x, hold, sr)
    out = x[:hold].copy() if len(x) >= hold else x.copy()
    n = len(out)
    # velocity: louder and brighter when hit harder
    gain = 0.18 + 0.82 * float(np.clip(velocity, 0, 1)) ** 1.4
    if velocity < 0.75 and instrument not in {
        "clap",
        "shaker",
        "cajon",
        "tambourine",
        "cymbal",
        "hihat",
    }:
        cutoff = 1800.0 + 14000.0 * velocity**1.5
        out = signal.sosfilt(dsp.biquad("lowpass", cutoff, sr, 0.5), out).astype(np.float32)
    out = out * gain
    if instrument in SUSTAINED:
        out = dsp.fade(out, sr, fade_in=0.12, fade_out=min(release, n / sr))
    elif n > int(duration * sr):
        keep = int(duration * sr)
        tail = n - keep
        out[keep:] *= np.cos(np.linspace(0, np.pi / 2, tail)) ** 2
    return out.astype(np.float32)

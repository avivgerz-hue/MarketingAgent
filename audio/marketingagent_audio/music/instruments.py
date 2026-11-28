"""Instruments: sampled (CC0 recordings) and synthesized (our own DSP). Every one renders notes.

Each renderer takes a list of `Note`s and returns stereo audio of the full length, so the
composer only has to describe what is played and when.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np
from scipy import signal

from .. import dsp
from ..constants import SAMPLE_RATE
from ..synthlib import adsr, chorus, noise, osc, soft_saturate, swept_filter
from . import samples

SR = SAMPLE_RATE


@dataclass
class Note:
    t: float
    midi: float
    vel: float = 0.8
    dur: float = 0.5
    pan: float = 0.0
    extra: dict[str, float] = field(default_factory=dict)


def _hz(midi: float) -> float:
    return dsp.midi_to_hz(midi)


def _put(buf: np.ndarray, voice: np.ndarray, t: float, pan: float = 0.0) -> None:
    start = round(t * SR)
    if start >= buf.shape[0] or voice.shape[0] == 0:
        return
    if start < 0:
        voice = voice[-start:]
        start = 0
        if voice.shape[0] == 0:
            return
    if voice.ndim == 1:
        voice = dsp.pan_stereo(voice, pan)
    elif pan:
        angle = (np.clip(pan, -1, 1) + 1) * np.pi / 4
        voice = voice * np.array([np.cos(angle), np.sin(angle)]) * np.sqrt(2)
    end = min(buf.shape[0], start + voice.shape[0])
    if end > start:
        buf[start:end] += voice[: end - start]


def _empty(n: int) -> np.ndarray:
    return np.zeros((n, 2), dtype=np.float32)


# ---- sampled instruments ---------------------------------------------------------------------


def make_sampled(name: str, release: float = 0.25, spread: float = 0.12) -> Callable:
    def render(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
        buf = _empty(n)
        for _i, note in enumerate(notes):
            voice = samples.play(
                name,
                note.midi,
                note.dur,
                note.vel,
                variant=int(rng.integers(0, 64)),
                release=release,
            )
            pan = note.pan + float(rng.uniform(-spread, spread))
            _put(buf, voice, note.t, pan)
        return buf

    return render


# ---- synthesized melodic instruments ----------------------------------------------------------


def _voice_len(note: Note, tail: float) -> int:
    return int((note.dur + tail) * SR)


def render_pad(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    """A warm analog pad: detuned saws and a triangle, slow attack, a slowly opening filter."""
    buf = _empty(n)
    bright = float(params.get("brightness", 1.0))
    for note in notes:
        length = _voice_len(note, 1.4)
        f = _hz(note.midi)
        sides = []
        for detune in (-9.0, 9.0):
            v = osc(
                "saw", f * 2 ** ((detune + rng.uniform(-3, 3)) / 1200), length, SR, rng.random()
            )
            v += 0.8 * osc("saw", f * 2 ** ((-detune * 0.5) / 1200), length, SR, rng.random())
            v += 0.7 * osc("triangle", f, length, SR, rng.random())
            sides.append(v)
        env = adsr(length, SR, 0.55, 0.8, 0.85, 1.2, hold=int(note.dur * SR))
        sweep = (700.0 + 1800.0 * bright * np.minimum(1.0, np.arange(length) / SR / 1.6)) * (
            0.6 + 0.6 * note.vel
        )
        stereo = np.stack(
            [swept_filter(s * env, sweep, "lowpass", 0.6, SR, 512) for s in sides], axis=1
        )
        _put(buf, stereo * 0.16 * note.vel, note.t, note.pan)
    return buf


def render_supersaw(
    notes: list[Note], n: int, rng: np.random.Generator, params: dict
) -> np.ndarray:
    buf = _empty(n)
    cutoff = float(params.get("cutoff", 3200.0))
    gate = params.get("gate")
    for note in notes:
        length = _voice_len(note, 0.5)
        f = _hz(note.midi)
        left = np.zeros(length, dtype=np.float32)
        right = np.zeros(length, dtype=np.float32)
        for k, cents in enumerate((-24, -14, -6, 0, 6, 14, 24)):
            v = osc("saw", f * 2 ** (cents / 1200), length, SR, rng.random())
            (left if k % 2 == 0 else right)[:] += v * (1.0 - 0.1 * abs(cents) / 24)
            (right if k % 2 == 0 else left)[:] += v * 0.35
        env = adsr(length, SR, 0.012, 0.3, 0.75, 0.35, hold=int(note.dur * SR))
        if gate:
            env = env * (
                0.55 + 0.45 * (np.sin(2 * np.pi * float(gate) * np.arange(length) / SR) > 0)
            )
        st = np.stack([left, right], axis=1) * env[:, None] * 0.07 * note.vel
        st = signal.sosfilt(dsp.biquad("lowpass", cutoff * (0.5 + note.vel), SR, 0.7), st, axis=0)
        st = signal.sosfilt(dsp.biquad("highpass", 140.0, SR), st, axis=0)
        _put(buf, st.astype(np.float32), note.t, note.pan)
    return buf


def render_pluck(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    buf = _empty(n)
    decay = float(params.get("decay", 0.22))
    for note in notes:
        length = int((max(note.dur, 0.12) + 0.35) * SR)
        f = _hz(note.midi)
        v = osc("saw", f * 1.003, length, SR, rng.random()) + 0.7 * osc(
            "square", f * 0.997, length, SR, rng.random()
        )
        env = adsr(length, SR, 0.002, decay, 0.0, 0.08, hold=int(max(note.dur, 0.12) * SR))
        cut = 450.0 + (700.0 + 5200.0 * note.vel) * np.exp(-np.arange(length) / SR / (decay * 0.7))
        v = swept_filter(v * env, cut, "lowpass", 1.1, SR, 128)
        stereo = dsp.pan_stereo(v * 0.17 * note.vel, note.pan + float(rng.uniform(-0.2, 0.2)))
        _put(buf, stereo, note.t)
    return buf


def render_bass(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    """Round electronic bass: a sine and a little filtered saw, saturated to carry on laptops."""
    buf = _empty(n)
    grit = float(params.get("grit", 0.35))
    for note in notes:
        length = _voice_len(note, 0.12)
        f = _hz(note.midi)
        env = adsr(length, SR, 0.006, 0.25, 0.8, 0.09, hold=int(note.dur * SR))
        sub = osc("sine", f, length, SR)
        body = osc("saw", f, length, SR) * 0.55
        body = swept_filter(
            body,
            260.0 + 900.0 * note.vel * np.exp(-np.arange(length) / SR / 0.15),
            "lowpass",
            0.9,
            SR,
            256,
        )
        v = soft_saturate((sub + body * grit * 2) * env * (0.5 + 0.5 * note.vel), 1.6) * 0.55
        _put(buf, v.astype(np.float32), note.t, 0.0)
    return buf


def render_epiano(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    """A Rhodes like electric piano from two operator FM with a short tine, tremolo and warmth."""
    buf = _empty(n)
    tremolo = float(params.get("tremolo", 0.08))
    for note in notes:
        length = int((note.dur + 1.2) * SR)
        f = _hz(note.midi)
        t = np.arange(length) / SR
        index = (0.5 + 1.9 * note.vel) * np.exp(-t / 0.55) + 0.25
        mod = np.sin(2 * np.pi * f * t) * index
        car = np.sin(2 * np.pi * f * t + mod)
        tine = np.sin(2 * np.pi * f * 14.0 * t) * np.exp(-t / 0.028) * 0.18 * note.vel
        env = adsr(length, SR, 0.003, 1.6, 0.18, 0.35, hold=int(note.dur * SR))
        lfo = 1 + tremolo * np.sin(2 * np.pi * 4.8 * t + rng.random() * 6)
        v = (car + tine) * env * lfo * 0.32 * (0.35 + 0.65 * note.vel)
        v = signal.sosfilt(dsp.biquad("lowpass", 3400.0 + 2000.0 * note.vel, SR, 0.5), v).astype(
            np.float32
        )
        _put(buf, soft_saturate(v, 1.3), note.t, note.pan + float(rng.uniform(-0.15, 0.15)))
    return buf


def render_lead(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    buf = _empty(n)
    kind = str(params.get("wave", "saw"))
    cutoff = float(params.get("cutoff", 3600.0))
    for note in notes:
        length = _voice_len(note, 0.25)
        t = np.arange(length) / SR
        vib = 1 + 0.0035 * np.sin(2 * np.pi * 5.4 * t) * np.minimum(
            1.0, np.maximum(t - 0.12, 0) / 0.3
        )
        f = _hz(note.midi) * vib
        v = osc(kind, f, length, SR) + 0.6 * osc(kind, f * 1.004, length, SR, 0.3)
        env = adsr(length, SR, 0.015, 0.25, 0.7, 0.2, hold=int(note.dur * SR))
        v = signal.sosfilt(
            dsp.biquad("lowpass", cutoff, SR, 0.7), v * env * 0.14 * (0.4 + 0.6 * note.vel)
        )
        _put(buf, dsp.pan_stereo(v.astype(np.float32), note.pan), note.t)
    return buf


def _karplus(
    f: float, n: int, rng: np.random.Generator, brightness: float, decay: float
) -> np.ndarray:
    period = SR / f
    ni = int(period)
    frac = period - ni
    y = np.zeros(n + ni + 4)
    burst = rng.standard_normal(ni + 2)
    burst = signal.lfilter([1 - brightness * 0.5, brightness * 0.5], [1], burst)
    pick = max(1, int(period * 0.16))
    burst[pick:] -= 0.75 * burst[:-pick]  # a pick position comb gives the plucked, hollow character
    y[: ni + 2] = burst
    loop = 0.5 * decay
    for i in range(ni + 2, n + ni, ni):
        end = min(i + ni, y.shape[0])
        m = end - i
        a = y[i - ni : i - ni + m] * (1 - frac) + y[i - ni - 1 : i - ni - 1 + m] * frac
        b = y[i - ni - 1 : i - ni - 1 + m] * (1 - frac) + y[i - ni - 2 : i - ni - 2 + m] * frac
        y[i:end] = loop * (a + b)
    return y[:n].astype(np.float32)


def render_guitar(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    """Nylon or steel string guitar from a Karplus-Strong string model with a body resonance."""
    buf = _empty(n)
    steel = bool(params.get("steel", False))
    body = np.vstack(
        [
            dsp.biquad("peak", 105.0, SR, 1.2, 4.0),
            dsp.biquad("peak", 230.0, SR, 1.5, 2.5),
            dsp.biquad("peak", 2800.0, SR, 0.9, 1.5 if steel else -1.0),
            dsp.biquad("highshelf", 5200.0, SR, 0.7, -2.5),
        ]
    )
    for note in notes:
        f = _hz(note.midi)
        length = int((note.dur + 1.1) * SR)
        decay = 0.9965 if steel else 0.9945
        string = _karplus(f, length, rng, 0.35 + 0.5 * note.vel, decay - 0.002 * (f > 400))
        env = adsr(length, SR, 0.001, 1.8, 0.35, 0.18, hold=int(max(note.dur, 0.25) * SR))
        v = signal.sosfilt(body, string * env * 0.55 * (0.25 + 0.75 * note.vel))
        _put(
            buf,
            dsp.pan_stereo(v.astype(np.float32), note.pan + float(rng.uniform(-0.1, 0.1))),
            note.t,
        )
    return buf


# ---- drums ------------------------------------------------------------------------------------


def _decay(n: int, tau: float) -> np.ndarray:
    return np.exp(-np.arange(n) / SR / tau)


def kick(vel: float, style: str, rng: np.random.Generator) -> np.ndarray:
    spec = {
        "tight": (150.0, 52.0, 0.035, 0.22, 0.9),
        "soft": (110.0, 50.0, 0.05, 0.28, 0.4),
        "808": (120.0, 42.0, 0.07, 0.75, 0.2),
        "boom-bap": (100.0, 55.0, 0.04, 0.32, 0.15),
        "deep": (90.0, 38.0, 0.06, 0.9, 0.1),
    }[style]
    f0, f1, tau_p, tau_a, click = spec
    n = int((tau_a * 5.5 + 0.02) * SR)
    t = np.arange(n) / SR
    freq = f1 + (f0 - f1) * np.exp(-t / tau_p)
    phase = np.cumsum(freq) / SR * 2 * np.pi
    body = np.sin(phase) * _decay(n, tau_a)
    transient = noise(n, rng) * _decay(n, 0.004) * click * 0.35
    transient = signal.sosfilt(dsp.biquad("bandpass", 3200.0, SR, 0.8), transient)
    out = soft_saturate((body + transient) * (0.4 + 0.6 * vel), 1.4)
    out *= np.minimum(1.0, t / 0.001)
    return (out * 0.95).astype(np.float32)


def snare(vel: float, style: str, rng: np.random.Generator) -> np.ndarray:
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * (180.0 + 60.0 * np.exp(-t / 0.012)) * t) * _decay(n, 0.07)
    nz = noise(n, rng)
    if style == "lofi":
        nz = signal.sosfilt(dsp.biquad("lowpass", 5200.0, SR, 0.6), nz)
        nz = signal.sosfilt(dsp.biquad("highpass", 900.0, SR, 0.6), nz)
        out = tone * 0.5 + nz * _decay(n, 0.11) * 0.55
    elif style == "gated":
        nz = signal.sosfilt(dsp.biquad("highpass", 1400.0, SR, 0.6), nz)
        out = tone * 0.7 + nz * _decay(n, 0.16) * 0.75
    elif style == "brush":
        nz = signal.sosfilt(dsp.biquad("bandpass", 4200.0, SR, 0.5), nz)
        env = np.minimum(1.0, t / 0.02) * _decay(n, 0.12)
        out = nz * env * 0.6
    else:
        nz = signal.sosfilt(dsp.biquad("highpass", 1800.0, SR, 0.6), nz)
        out = tone * 0.6 + nz * _decay(n, 0.1) * 0.7
    return (soft_saturate(out * (0.35 + 0.65 * vel), 1.2) * 0.8).astype(np.float32)


def clap_synth(vel: float, rng: np.random.Generator) -> np.ndarray:
    n = int(0.45 * SR)
    out = np.zeros(n, dtype=np.float32)
    for k, delay in enumerate((0.0, 0.011, 0.023, 0.034)):
        start = int(delay * SR)
        burst = noise(n - start, rng) * _decay(n - start, 0.008 if k < 3 else 0.09)
        out[start:] += burst * (0.55 if k < 3 else 0.9)
    out = signal.sosfilt(dsp.biquad("bandpass", 1500.0, SR, 0.7), out)
    return (out * 0.8 * (0.3 + 0.7 * vel)).astype(np.float32)


_METAL = (205.3, 304.4, 369.6, 522.7, 540.0, 800.0)


def hat(vel: float, open_: bool, rng: np.random.Generator) -> np.ndarray:
    n = int((0.42 if open_ else 0.12) * SR)
    t = np.arange(n) / SR
    metal = sum(np.sign(np.sin(2 * np.pi * f * 2.1 * t + rng.random() * 6)) for f in _METAL)
    out = signal.sosfilt(dsp.biquad("highpass", 7200.0, SR, 0.7), metal + noise(n, rng) * 1.2)
    out = signal.sosfilt(dsp.biquad("peak", 10500.0, SR, 1.0, 3.0), out)
    return (out * _decay(n, 0.22 if open_ else 0.028) * 0.13 * (0.3 + 0.7 * vel)).astype(np.float32)


def rim(vel: float, rng: np.random.Generator) -> np.ndarray:
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * 1750.0 * t) * _decay(n, 0.012) + noise(n, rng) * _decay(n, 0.006) * 0.5
    return (out * 0.4 * (0.3 + 0.7 * vel)).astype(np.float32)


def tom(vel: float, pitch: float, rng: np.random.Generator) -> np.ndarray:
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    freq = pitch * (1 + 0.6 * np.exp(-t / 0.03))
    out = np.sin(np.cumsum(freq) / SR * 2 * np.pi) * _decay(n, 0.18)
    out += noise(n, rng) * _decay(n, 0.01) * 0.2
    return (out * 0.7 * (0.35 + 0.65 * vel)).astype(np.float32)


def render_drums(notes: list[Note], n: int, rng: np.random.Generator, params: dict) -> np.ndarray:
    """Drum notes use `midi` as an index into DRUM_NAMES (the piece to hit)."""
    buf = _empty(n)
    style = str(params.get("kick_style", "tight"))
    snare_style = str(params.get("snare_style", "tight"))
    for note in notes:
        piece = DRUM_NAMES[int(note.midi)]
        if piece == "kick":
            voice = kick(note.vel, style, rng)
        elif piece == "snare":
            voice = snare(note.vel, snare_style, rng)
        elif piece == "clap":
            voice = clap_synth(note.vel, rng)
        elif piece == "hat":
            voice = hat(note.vel, False, rng)
        elif piece == "open-hat":
            voice = hat(note.vel, True, rng)
        elif piece == "rim":
            voice = rim(note.vel, rng)
        elif piece == "tom-hi":
            voice = tom(note.vel, 190.0, rng)
        elif piece == "tom-mid":
            voice = tom(note.vel, 140.0, rng)
        elif piece == "tom-lo":
            voice = tom(note.vel, 100.0, rng)
        else:
            raise ValueError(piece)
        _put(buf, voice, note.t, note.pan)
    return buf


DRUM_NAMES = ["kick", "snare", "clap", "hat", "open-hat", "rim", "tom-hi", "tom-mid", "tom-lo"]
DRUM_INDEX = {name: i for i, name in enumerate(DRUM_NAMES)}


# ---- effects used by the arranger ------------------------------------------------------------


def riser(length: float, rng: np.random.Generator, bright: float = 1.0) -> np.ndarray:
    """Filtered noise that sweeps up and swells, with a pitched sine glide underneath."""
    n = int(length * SR)
    t = np.arange(n) / SR
    prog = (t / length) ** 1.6
    nz = noise(n, rng, "pink")
    cutoff = 300.0 + 9000.0 * bright * prog
    swept = swept_filter(nz, cutoff, "bandpass", 1.2, SR, 256)
    tone = np.sin(2 * np.pi * np.cumsum(180.0 + 900.0 * prog) / SR)
    env = prog**1.2
    out = (swept * 1.6 + tone * 0.12) * env
    out *= np.minimum(1.0, (length - t) / 0.02 + 0.0) if False else 1.0
    return dsp.fade(
        np.stack([out, np.roll(out, 211)], axis=1).astype(np.float32) * 0.5, SR, 0.0, 0.03
    )


def reverse_swell(sample: np.ndarray, length: float) -> np.ndarray:
    n = int(length * SR)
    seg = sample[-n:][::-1] if len(sample) >= n else np.pad(sample, (n - len(sample), 0))[::-1]
    env = (np.arange(n) / n) ** 2.0
    return (seg[:n] * env).astype(np.float32)


def impact(rng: np.random.Generator, size: float = 1.0) -> np.ndarray:
    n = int(2.6 * SR * size)
    t = np.arange(n) / SR
    freq = 38.0 + 60.0 * np.exp(-t / 0.18)
    boom = np.sin(np.cumsum(freq) / SR * 2 * np.pi) * _decay(n, 0.9 * size)
    nz = signal.sosfilt(dsp.biquad("lowpass", 900.0, SR, 0.7), noise(n, rng)) * _decay(n, 0.25)
    out = soft_saturate(boom + nz * 0.5, 1.5)
    return np.stack([out, out], axis=1).astype(np.float32) * 0.9


def vinyl_noise(n: int, rng: np.random.Generator, level: float = 0.02) -> np.ndarray:
    hiss = signal.sosfilt(dsp.biquad("bandpass", 3500.0, SR, 0.4), noise(n, rng)) * level * 0.35
    crackle = np.zeros(n, dtype=np.float32)
    pops = rng.random(n) < (6.0 / SR)
    idx = np.where(pops)[0]
    for i in idx:
        width = int(rng.integers(8, 40))
        end = min(n, i + width)
        crackle[i:end] += (
            rng.uniform(0.3, 1.0) * rng.choice([-1, 1]) * np.exp(-np.arange(end - i) / (width / 4))
        )
    crackle = signal.sosfilt(dsp.biquad("highpass", 1200.0, SR, 0.6), crackle) * level
    return np.stack([hiss + crackle, np.roll(hiss, 97) + np.roll(crackle, 37)], axis=1).astype(
        np.float32
    )


RENDERERS: dict[str, Callable] = {
    "pad": render_pad,
    "supersaw": render_supersaw,
    "pluck": render_pluck,
    "bass": render_bass,
    "epiano": render_epiano,
    "lead": render_lead,
    "guitar": render_guitar,
    "drums": render_drums,
    "piano": make_sampled("piano", release=0.3, spread=0.1),
    "harp": make_sampled("harp", release=0.35),
    "kalimba": make_sampled("kalimba", release=0.2),
    "marimba": make_sampled("marimba", release=0.12),
    "glockenspiel": make_sampled("glockenspiel", release=0.3),
    "vibraphone": make_sampled("vibraphone", release=0.4),
    "chimes": make_sampled("chimes", release=0.6),
    "cello": make_sampled("cello", release=0.9, spread=0.05),
    "viola": make_sampled("viola", release=0.9, spread=0.2),
    "violin": make_sampled("violin", release=0.9, spread=0.3),
    "bass-pizz": make_sampled("bass-pizz", release=0.1, spread=0.03),
    "cello-pizz": make_sampled("cello-pizz", release=0.1),
    "violin-pizz": make_sampled("violin-pizz", release=0.1, spread=0.3),
    "clap": make_sampled("clap", release=0.05, spread=0.15),
    "shaker": make_sampled("shaker", release=0.05, spread=0.3),
    "cajon": make_sampled("cajon", release=0.1, spread=0.1),
    "tambourine": make_sampled("tambourine", release=0.05, spread=0.3),
    "cymbal": make_sampled("cymbal", release=0.5, spread=0.1),
}


def render(
    inst: str, notes: list[Note], n: int, rng: np.random.Generator, params: dict | None = None
) -> np.ndarray:
    if inst not in RENDERERS:
        raise ValueError(f"unknown instrument {inst}")
    out = RENDERERS[inst](notes, n, rng, params or {})
    if inst in {"pad", "supersaw"} and params and params.get("chorus"):
        out = chorus(out, SR, 4.0, 0.3, 0.5)
    return out

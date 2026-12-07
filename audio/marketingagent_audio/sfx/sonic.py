"""Sonic logos: a one to three second signature built from a pack's own palette.

Two pickup notes climb into a landing chord on the tonic; the landing is the loudest moment, so a
placement puts it exactly on the logo's hit. The instrument follows the pack's material (glass is
glockenspiel and chimes, wood marimba, paper kalimba and harp, synth plucks over a pad, digital a
chip arpeggio) and the key follows the music, so the logo and the song agree.
"""

from __future__ import annotations

import numpy as np

from .. import dsp, reverb
from ..constants import SAMPLE_RATE
from ..music import instruments as inst
from ..music.instruments import Note
from ..music.theory import parse_key

SR = SAMPLE_RATE

#: (instrument, octave offset, params) for the motif, the landing chord and the sparkle on top
PALETTE = {
    "glass": ("glockenspiel", "chimes", {}),
    "wood": ("marimba", "marimba", {}),
    "paper": ("kalimba", "harp", {}),
    "synth": ("pluck", "pad", {"decay": 0.3}),
    "digital": ("lead", "pluck", {}),
}
#: motif shapes: degrees of the scale (0 = tonic) for two pickups, and the landing's added tones
MOTIFS = (
    ((4, 2), (0, 2, 4)),
    ((2, 4), (0, 4, 7)),
    ((4, 6), (0, 2, 4)),
    ((1, 4), (0, 4, 7)),
)


def _scale(key_name: str) -> tuple[int, list[int]]:
    key = parse_key(key_name)
    root = 60 + key.tonic
    steps = [0, 2, 3, 5, 7, 8, 10] if key.is_minor else [0, 2, 4, 5, 7, 9, 11]
    return root, steps


def _midi(root: int, steps: list[int], degree: int) -> int:
    octave, d = divmod(degree, 7)
    return root + steps[d] + 12 * octave


def sonic_logo(
    material: str = "glass",
    key: str = "C major",
    seed: int = 1,
    duration: float = 2.0,
    room: str | None = None,
) -> np.ndarray:
    """Stereo float32, peak near -6 dBFS, the landing at `peak_offset` (about 0.4 s in)."""
    rng = np.random.default_rng(seed)
    if material not in PALETTE:
        raise ValueError(f"unknown material {material}")
    lead_name, chord_name, params = PALETTE[material]
    root, steps = _scale(key)
    pick, landing = MOTIFS[int(rng.integers(0, len(MOTIFS)))]
    step = 0.13 + 0.03 * float(rng.random())
    land_t = 2 * step + 0.02
    n = int((duration + 1.2) * SR)
    lead_notes = [
        Note(0.0, _midi(root, steps, pick[0] + 7), 0.55, step * 1.4),
        Note(step, _midi(root, steps, pick[1] + 7), 0.65, step * 1.4),
    ]
    chord_notes = [
        Note(land_t, _midi(root, steps, d + (7 if i == 0 else 0)), 0.9 - 0.08 * i, duration)
        for i, d in enumerate(landing)
    ]
    lead = inst.render(lead_name, lead_notes, n, rng, params)
    chord = inst.render(
        chord_name, chord_notes, n, rng, params if chord_name in ("pad", "pluck") else {}
    )
    top = inst.render(
        lead_name,
        [Note(land_t, _midi(root, steps, 14), 0.7, duration * 0.8)],
        n,
        rng,
        params,
    )
    sub = np.zeros((n, 2), np.float32)
    t = np.arange(n) / SR
    f0 = dsp.midi_to_hz(root - 24)
    body = np.sin(2 * np.pi * f0 * np.clip(t - land_t, 0, None)) * np.exp(
        -np.clip(t - land_t, 0, None) / 0.5
    )
    body *= (t >= land_t) * np.minimum(1.0, np.clip(t - land_t, 0, None) / 0.004)
    sub += np.stack([body, body], axis=1).astype(np.float32) * 0.35
    dry = lead * 0.75 + chord * 1.0 + top * 0.5 + sub
    space_room = {
        "glass": "plate",
        "wood": "room",
        "paper": "room",
        "synth": "hall",
        "digital": "studio",
    }[material]
    send = 0.35
    wet = reverb.reverb_send(dry * send, room or space_room, seed=seed, sr=SR)[:n]
    out = dry + wet
    # the tail dies by the end of the requested length: no click, no hang
    end = int((duration + 0.4) * SR)
    out = out[:end]
    out = dsp.fade(out, SR, 0.0, min(0.9, duration * 0.45))
    peak = float(np.abs(out).max())
    return (out * (0.5 / peak)).astype(np.float32) if peak > 1e-9 else out.astype(np.float32)

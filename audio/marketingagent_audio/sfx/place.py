"""Turns timeline events (entrances, transitions, hits, counters, typing) into placed sound effects.

Taste lives here as rules. Not everything gets a sound: events compete for a limited budget by
importance, and a density cap keeps the track from turning into noise. Sounds under the voice are
quieter and the least important ones are dropped, so effects never fight speech.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .. import dsp
from ..constants import SAMPLE_RATE
from ..wavio import AudioError
from . import synth

SR = SAMPLE_RATE
DENSITY = {
    # events per second sustained, and the most in any one second
    "sparse": (0.3, 1),
    "normal": (0.55, 2),
    "rich": (0.9, 3),
}
BASE_DB = {
    "whoosh": -17,
    "swish": -22,
    "pop": -20,
    "click": -24,
    "tick": -27,
    "typing": -26,
    "riser": -19,
    "downlifter": -21,
    "impact": -11,
    "sub-boom": -13,
    "glitch": -21,
    "chime": -19,
    "sparkle": -25,
    "paper": -25,
    "pen-scratch": -24,
}
KIND_WEIGHT = {
    "hit": 1.0,
    "transition": 0.8,
    "counter": 0.55,
    "typing": 0.5,
    "entrance": 0.45,
    "exit": 0.3,
    "emphasis": 0.4,
    "icon": 0.5,
}
ENTRANCE_SOUND = {
    "reveal": "swish",
    "punch": "pop",
    "blur": "swish",
    "swap": "swish",
    "axis": "swish",
    "type": "swish",
    "rise": "swish",
    "slide": "swish",
    "drop": "swish",
    "grow": "swish",
    "wipe": "swish",
    "pop": "pop",
    "bump": "pop",
    "draw": "pen-scratch",
    "count": "tick",
    "push-in": "swish",
    "tween": "swish",
}
TRANSITION_SOUND = {
    "push": "whoosh",
    "cover": "whoosh",
    "reveal": "whoosh",
    "wipe": "swish",
    "dissolve": None,
    "match-cut": "click",
    "mask-wipe": "swish",
    "zoom-through": "whoosh",
    "shape-morph": "swish",
    "whip-pan": "whoosh",
    "ink-reveal": "swish",
    "paper-reveal": "paper",
    "light-sweep": "sparkle",
    "glitch": "glitch",
    "iris": "swish",
    "split-open": "whoosh",
    "luma-dissolve": None,
    "blinds": "swish",
    "flip": "swish",
    "dip": None,
    "flash": "impact",
}
# The character of a style pack's sound effects: which sounds stand in for which. The events and
# their timing do not change, only the voices that play them.
PALETTES = {
    "clean": {},
    "soft": {
        "whoosh": "swish",
        "impact": "pop",
        "sub-boom": "pop",
        "glitch": "swish",
        "click": "tick",
    },
    "punchy": {"swish": "whoosh", "tick": "click", "pop": "click"},
    "paper": {"whoosh": "paper", "swish": "paper", "pen-scratch": "paper", "impact": "pop"},
    "digital": {"swish": "tick", "whoosh": "swish", "pop": "click", "chime": "sparkle"},
    "glitch": {"whoosh": "glitch", "swish": "tick", "pop": "click"},
    "pen": {"swish": "pen-scratch", "whoosh": "swish", "pop": "tick", "impact": "click"},
}
HIT_SOUNDS = {
    "logo": [("impact", 0.0, 0), ("sparkle", 0.05, 1)],
    "payoff": [("sub-boom", 0.0, 0), ("chime", 0.03, 1)],
    "reveal": [("impact", 0.0, 0)],
    "default": [("impact", 0.0, 0)],
}


@dataclass
class Event:
    t: float
    kind: str
    style: str = ""
    name: str = ""
    importance: float = 0.5
    duration: float = 0.0
    direction: str = ""
    pan: float = 0.0
    steps: int = 0
    ref: str = ""


@dataclass
class Placement:
    t: float
    sound: str
    gain_db: float
    pan: float
    seed: int
    params: dict = field(default_factory=dict)
    ref: str = ""


def parse_events(items: list[dict]) -> list[Event]:
    out = []
    for i, it in enumerate(items):
        if "t" not in it or "kind" not in it:
            raise AudioError(f"SFX event {i} needs t and kind.", "bad-event")
        out.append(
            Event(
                t=float(it["t"]),
                kind=str(it["kind"]),
                style=str(it.get("style", "")),
                name=str(it.get("name", "")),
                importance=float(it.get("importance", 0.5)),
                duration=float(it.get("duration", 0.0)),
                direction=str(it.get("direction", "")),
                pan=float(it.get("pan", 0.0)),
                steps=int(it.get("steps", 0)),
                ref=str(it.get("ref", f"event-{i}")),
            )
        )
    return out


def _direction_value(direction: str) -> float:
    return {"left": -1.0, "right": 1.0, "up": 0.0, "down": 0.0}.get(direction, 0.6)


def _expand(event: Event) -> list[tuple[str, float, dict]]:
    """The sounds an event wants: (sound, time offset, params)."""
    k = event.kind
    if k == "transition":
        sound = TRANSITION_SOUND.get(event.style, "whoosh")
        if sound is None:
            return []
        dur = max(0.35, event.duration + 0.25)
        lead = -0.18 if sound == "whoosh" else -0.06
        return [(sound, lead, {"duration": dur, "direction": _direction_value(event.direction)})]
    if k == "entrance":
        sound = ENTRANCE_SOUND.get(event.style, "swish")
        if sound == "tick":
            return []
        return [
            (
                sound,
                -0.04,
                {"direction": _direction_value(event.direction) if event.direction else 0.4},
            )
        ]
    if k == "exit":
        return [
            (
                "swish",
                -0.05,
                {"direction": -_direction_value(event.direction) if event.direction else -0.4},
            )
        ]
    if k == "hit":
        return [
            (s, off, {"size": 1.0 + 0.3 * event.importance})
            for s, off, _ in HIT_SOUNDS.get(event.name, HIT_SOUNDS["default"])
        ]
    if k == "counter":
        steps = max(3, min(event.steps or 10, 14))
        span = max(0.4, event.duration)
        items = [
            ("tick", span * (i / steps) ** 0.85, {"pitch": 2600 + 90 * i}) for i in range(steps)
        ]
        items.append(("chime", span + 0.02, {"pitch": 1568.0}))
        return items
    if k == "typing":
        return [("typing", 0.0, {"count": max(6, int(event.duration * 11)), "rate": 11.0})]
    if k == "emphasis":
        return [("click", 0.0, {})]
    if k == "icon":
        return [("pop", -0.02, {"pitch": 560.0})]
    return []


def plan_placements(
    events: list[Event],
    duration: float,
    voice_windows: list[tuple[float, float]] | None = None,
    density: str = "normal",
    seed: int = 1,
    palette: str = "clean",
) -> tuple[list[Placement], list[dict]]:
    if palette not in PALETTES:
        raise AudioError(
            f'Unknown sound set "{palette}".', "bad-palette", f"Use one of: {', '.join(PALETTES)}."
        )
    swap = PALETTES[palette]
    if density not in DENSITY:
        raise AudioError(
            f'Unknown density "{density}".', "bad-density", f"Use one of: {', '.join(DENSITY)}."
        )
    rate, per_second = DENSITY[density]
    budget = max(1, math.ceil(duration * rate))
    voice = sorted(voice_windows or [])

    def speaking(t: float) -> bool:
        return any(a - 0.05 <= t <= b for a, b in voice)

    ranked = sorted(
        events, key=lambda e: -(e.importance * 0.65 + KIND_WEIGHT.get(e.kind, 0.3) * 0.35)
    )
    accepted: list[Event] = []
    dropped: list[dict] = []
    for ev in ranked:
        reason = None
        if ev.t < -0.2 or ev.t > duration:
            reason = "outside the video"
        elif len(accepted) >= budget and ev.importance < 0.9:
            reason = "over the density budget"
        elif (
            sum(1 for a in accepted if abs(a.t - ev.t) < 1.0) >= per_second and ev.importance < 0.9
        ):
            reason = "too many sounds in one second"
        elif (
            speaking(ev.t) and ev.importance < 0.45 and ev.kind in ("entrance", "exit", "emphasis")
        ):
            reason = "under the voice and not important"
        elif any(
            a.kind == ev.kind and a.style == ev.style and abs(a.t - ev.t) < 0.22 for a in accepted
        ):
            reason = "same sound just played"
        if reason:
            dropped.append({"ref": ev.ref, "t": round(ev.t, 3), "kind": ev.kind, "reason": reason})
        else:
            accepted.append(ev)
    placements: list[Placement] = []
    for n, ev in enumerate(sorted(accepted, key=lambda e: e.t)):
        under_voice = speaking(ev.t)
        for j, (sound, offset, params) in enumerate(_expand(ev)):
            sound = swap.get(sound, sound)
            gain = BASE_DB[sound] + (-4.0 + 4.0 * ev.importance)
            if under_voice:
                gain -= 6.0
            if ev.kind == "counter" and sound == "tick":
                gain += -2.0 * (1 - j / max(1, ev.steps or 10))
            placements.append(
                Placement(
                    t=max(0.0, ev.t + offset),
                    sound=sound,
                    gain_db=round(gain, 2),
                    pan=float(np.clip(ev.pan, -1, 1)),
                    seed=seed * 1009 + n * 31 + j,
                    params=params,
                    ref=ev.ref,
                )
            )
    return placements, dropped


def render_placements(
    placements: list[Placement], duration: float, tail: float = 2.5
) -> np.ndarray:
    total = int((duration + tail) * SR)
    out = np.zeros((total, 2), dtype=np.float32)
    for p in placements:
        clip = synth.make(p.sound, p.seed, **p.params)
        if p.pan:
            angle = (np.clip(p.pan, -1, 1) + 1) * np.pi / 4
            clip = (
                clip
                * np.array([np.cos(angle), np.sin(angle)], dtype=np.float32)
                * np.float32(np.sqrt(2))
            )
        dsp.add_at(out, clip, p.t, SR, float(dsp.db_to_lin(p.gain_db)) / synth.PEAK)
    return out[: int(duration * SR)]

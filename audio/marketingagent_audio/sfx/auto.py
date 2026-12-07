"""Automatic sound spotting: events from the motion data in, a placed and mixed sound track out.

A sound designer looks at how fast something moves, how far, how big it is, where it is on the
frame and what the pack is made of, then chooses a sound, its level, its pitch and its place. The
rules here do the same: velocity and distance choose between a whoosh and a swish, size chooses a
pop's pitch, x position pans, the pack's material colors every sound, density limits and
priorities keep it tasteful, seeded variation keeps it alive, and a reverb send gives the sounds a
room. Every sound is placed so that its own peak lands on its visual event, which the report proves.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .. import dsp, reverb
from ..constants import SAMPLE_RATE
from ..wavio import AudioError
from . import materials, sonic, synth
from .place import BASE_DB, DENSITY, TRANSITION_SOUND

SR = SAMPLE_RATE
PEAK = synth.PEAK

KIND_WEIGHT = {
    "hit": 1.0,
    "logo": 1.0,
    "transition": 0.8,
    "toast": 0.6,
    "modal": 0.6,
    "click": 0.7,
    "counter": 0.55,
    "typing": 0.4,
    "entrance": 0.45,
    "icon": 0.5,
    "swap": 0.4,
    "exit": 0.25,
}
#: sounds that already carry their own texture: the material is not added on top
OWN_TEXTURE = {"typing", "glitch", "paper", "pen-scratch", "sparkle", "sonic-logo", "downlifter"}
MIN_IMPORTANCE = 0.2


@dataclass
class Spot:
    t: float
    kind: str
    style: str = ""
    component: str = ""
    ref: str = ""
    importance: float = 0.5
    duration: float = 0.3
    velocity: float = 0.4
    distance: float = 0.0
    size: float = 0.05
    x: float = 0.0
    y: float = 0.0
    pieces: int = 1
    direction: str = ""
    times: list[float] = field(default_factory=list)
    scene: str = ""


@dataclass
class Voicing:
    sound: str
    role: str
    #: seconds from the event to this sound's own peak (negative: it hits before the event)
    at: float = 0.0
    params: dict = field(default_factory=dict)
    gain_db: float = 0.0
    send: float = 0.0
    pan: float | None = None
    event_t: float | None = None


@dataclass
class Placed:
    t: float
    event_t: float
    sound: str
    material: str
    gain_db: float
    pan: float
    send: float
    seed: int
    params: dict
    role: str
    ref: str
    kind: str
    peak_offset: float = 0.0
    peak_t: float = 0.0
    sync_ms: float = 0.0
    clip_seconds: float = 0.0


def parse_spots(items: list[dict]) -> list[Spot]:
    out = []
    for i, it in enumerate(items):
        if "t" not in it or "kind" not in it:
            raise AudioError(f"Spot {i} needs t and kind.", "bad-event")
        out.append(
            Spot(
                t=float(it["t"]),
                kind=str(it["kind"]),
                style=str(it.get("style", "")),
                component=str(it.get("component", "")),
                ref=str(it.get("ref", f"event-{i}")),
                importance=float(it.get("importance", 0.5)),
                duration=float(it.get("duration", 0.3)),
                velocity=float(it.get("velocity", 0.4)),
                distance=float(it.get("distance", 0.0)),
                size=float(it.get("size", 0.05)),
                x=float(it.get("x", 0.0)),
                y=float(it.get("y", 0.0)),
                pieces=int(it.get("pieces", 1)),
                direction=str(it.get("direction", "")),
                times=[float(v) for v in it.get("times", [])],
                scene=str(it.get("scene", "")),
            )
        )
    return out


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def voicings(s: Spot, material: str) -> list[Voicing]:
    """The sounds a spot wants, chosen by what moves and how."""
    k = s.kind
    size_c = _clamp(math.sqrt(s.size) * 1.6, 0.0, 1.0)
    direction = {"left": -1.0, "right": 1.0}.get(s.direction, 0.0)
    if k == "transition":
        sound = TRANSITION_SOUND.get(s.style, "whoosh")
        if sound is None:
            # a dissolve is felt, not heard: a breath of air under the cut, only if the film is rich
            return [
                Voicing(
                    "swish",
                    "move",
                    0.0,
                    {
                        "duration": _clamp(s.duration * 1.2, 0.3, 0.9),
                        "brightness": 0.55,
                        "direction": 0.0,
                    },
                    gain_db=-9.0,
                    send=0.35,
                    pan=0.0,
                )
            ]
        length = _clamp(s.duration * 1.9, 0.45, 1.1)
        role = "impact" if sound in ("impact", "glitch") else "move"
        params: dict = {"duration": length, "direction": direction or 0.6 * (1 if s.x >= 0 else -1)}
        if sound in ("impact", "glitch", "click", "sparkle", "paper"):
            params = (
                {} if sound in ("impact", "click") else {"duration": _clamp(s.duration, 0.35, 1.0)}
            )
        out = [Voicing(sound, role, 0.0, params, 0.0, 0.3, 0.0)]
        if sound == "whoosh" and s.importance >= 0.7:
            out.append(
                Voicing(
                    "swish",
                    "move",
                    0.02,
                    {"duration": 0.22, "direction": -direction},
                    -7.0,
                    0.2,
                    0.0,
                )
            )
        return out
    if k in ("hit", "logo"):
        big = _clamp(0.8 + 0.4 * s.importance, 0.8, 1.2)
        if k == "logo" or s.style == "logo":
            return [
                Voicing("sonic-logo", "sting", 0.0, {"duration": 2.0}, -1.0, 0.0, 0.0),
                Voicing("sub-boom", "impact", 0.0, {"size": 0.8}, -8.0, 0.0, 0.0),
            ]
        out = []
        if s.t > 1.6:
            out.append(
                Voicing(
                    "riser", "move", -0.03, {"duration": 1.3, "brightness": 0.9}, -3.0, 0.25, 0.0
                )
            )
        out.append(Voicing("impact", "impact", 0.0, {"size": big}, 0.0, 0.25, 0.0))
        if s.style in ("payoff", "reveal"):
            out.append(Voicing("sub-boom", "impact", 0.0, {"size": 0.9}, -3.0, 0.1, 0.0))
            out.append(Voicing("chime", "tap", 0.03, {}, -6.0, 0.35, 0.0))
        return out
    if k == "counter":
        times = s.times or [s.t - 0.6 + i * 0.06 for i in range(8)]
        stride = 2 if len(times) > 10 else 1
        picks = times[::stride]
        out = []
        for i, t in enumerate(picks):
            last = i == len(picks) - 1
            out.append(
                Voicing(
                    "tick",
                    "tick",
                    t - s.t,
                    {"pitch": 2500 * (1 + 0.5 * i / max(1, len(picks) - 1))},
                    5.0 - 2.0 * (1 - i / max(1, len(picks))),
                    0.12,
                    0.0,
                )
            )
            if last:
                out.append(Voicing("chime", "tap", t - s.t, {"pitch": 1568.0}, -5.0, 0.3, 0.0))
        return out
    if k == "typing":
        times = s.times or []
        stride = max(1, math.ceil(len(times) / 16))
        return [
            Voicing("click", "tick", t - s.t, {}, -9.0, 0.05, None) for t in times[::stride][:18]
        ]
    if k == "click":
        return [
            Voicing("click", "tap", 0.0, {}, -2.0, 0.1, None),
            Voicing("pop", "tap", 0.0, {"pitch": 900.0}, -9.0, 0.1, None),
        ]
    if k == "toast":
        return [
            Voicing("pop", "tap", 0.0, {"pitch": 1150.0}, -2.0, 0.2, None),
            Voicing("chime", "tap", 0.05, {"pitch": 1760.0}, -8.0, 0.3, None),
        ]
    if k == "modal":
        return [
            Voicing("swish", "move", 0.0, {"duration": 0.3, "direction": 0.0}, -4.0, 0.2, 0.0),
            Voicing("pop", "tap", 0.12, {"pitch": 420.0}, -4.0, 0.2, 0.0),
        ]
    if k == "exit":
        return [
            Voicing(
                "swish",
                "move",
                0.0,
                {
                    "duration": _clamp(s.duration * 0.9, 0.16, 0.34),
                    "direction": -direction or -0.4,
                    "brightness": 0.8,
                },
                -1.0,
                0.12,
                None,
            )
        ]
    # entrance, icon, swap
    st = s.style
    if st in ("pop", "punch", "bump") or (
        s.distance < 0.02 and s.velocity > 0.7 and st not in ("draw",)
    ):
        pitch = 920.0 * (0.55 + 0.45 * (1 - size_c))
        return [Voicing("pop", "tap", 0.0, {"pitch": round(pitch, 1)}, 0.0, 0.2, None)]
    if st == "draw":
        return [
            Voicing(
                "pen-scratch",
                "move",
                0.0,
                {"duration": _clamp(s.duration, 0.3, 0.9)},
                -3.0,
                0.1,
                None,
            )
        ]
    if st in ("assemble", "turn", "morph", "reshape", "liquid", "shape-reveal"):
        out = [
            Voicing(
                "whoosh",
                "move",
                0.0,
                {"duration": _clamp(s.duration * 1.6, 0.4, 0.9), "direction": direction},
                -2.0,
                0.3,
                None,
            )
        ]
        out.append(Voicing("pop", "tap", s.duration * 0.4, {"pitch": 640.0}, -8.0, 0.2, None))
        return out
    fast = s.velocity > 1.2
    far = s.distance > 0.2
    if far and fast and size_c > 0.35:
        return [
            Voicing(
                "whoosh",
                "move",
                0.0,
                {"duration": _clamp(s.duration * 1.5, 0.35, 0.8), "direction": direction},
                -2.0,
                0.28,
                None,
            )
        ]
    if far or fast or s.pieces >= 4:
        span = s.duration + (0.04 * s.pieces if s.pieces >= 4 else 0.0)
        return [
            Voicing(
                "swish",
                "move",
                0.0,
                {
                    "duration": _clamp(span, 0.2, 0.7),
                    "direction": direction,
                    "brightness": 0.7 + 0.5 * size_c,
                },
                0.0 + 3.0 * size_c,
                0.18,
                None,
            )
        ]
    return [
        Voicing(
            "swish",
            "move",
            0.0,
            {
                "duration": _clamp(s.duration * 0.9, 0.18, 0.5),
                "direction": direction * 0.5,
                "brightness": 0.5,
            },
            -2.0 + 3.0 * size_c,
            0.15,
            None,
        )
    ]


def _speaking(voice: list[tuple[float, float]], t: float) -> bool:
    return any(a - 0.05 <= t <= b for a, b in voice)


def plan_auto(
    spots: list[Spot],
    duration: float,
    voice_windows: list[tuple[float, float]] | None = None,
    density: str = "normal",
    seed: int = 1,
    material: str = "glass",
    overrides: list[dict] | None = None,
    extra: list[dict] | None = None,
) -> tuple[list[Placed], list[dict]]:
    if material not in materials.MATERIALS:
        raise AudioError(
            f'Unknown material "{material}".',
            "bad-material",
            f"Use one of: {', '.join(materials.MATERIALS)}.",
        )
    if density not in DENSITY:
        raise AudioError(
            f'Unknown density "{density}".', "bad-density", f"Use one of: {', '.join(DENSITY)}."
        )
    rate, per_second = DENSITY[density]
    budget = max(1, math.ceil(duration * rate * 1.25))
    voice = sorted(voice_windows or [])
    over = overrides or []

    def override_for(ref: str) -> dict | None:
        for o in over:
            key = str(o.get("ref", ""))
            if key == ref or (key.endswith("/") and ref.startswith(key)):
                return o
        return None

    ranked = sorted(
        spots, key=lambda e: -(e.importance * 0.65 + KIND_WEIGHT.get(e.kind, 0.3) * 0.35)
    )
    accepted: list[Spot] = []
    dropped: list[dict] = []
    for sp in ranked:
        reason = None
        ov = override_for(sp.ref)
        forced = ov is not None and not ov.get("mute")
        if ov is not None and ov.get("mute"):
            reason = "muted by video.json"
        elif forced:
            pass
        elif sp.t < -0.2 or sp.t > duration + 0.05:
            reason = "outside the video"
        elif sp.importance < MIN_IMPORTANCE and sp.kind not in ("hit", "logo", "click"):
            reason = "too minor to hear"
        elif len(accepted) >= budget and sp.importance < 0.9:
            reason = "over the density budget"
        elif (
            sum(
                1 for a in accepted if abs(a.t - sp.t) < 1.0 and a.kind not in ("typing", "counter")
            )
            >= per_second
            and sp.importance < 0.9
            and sp.kind not in ("typing", "counter")
        ):
            reason = "too many sounds in one second"
        elif (
            _speaking(voice, sp.t)
            and sp.importance < 0.5
            and sp.kind in ("entrance", "exit", "icon", "swap")
        ):
            reason = "under the voice and not important"
        elif any(
            a.kind == sp.kind
            and a.style == sp.style
            and abs(a.t - sp.t) < 0.2
            and sp.kind not in ("typing", "counter")
            for a in accepted
        ):
            reason = "same sound just played"
        elif any(
            abs(a.t - sp.t) < 0.07
            and a.kind in ("hit", "logo", "transition")
            and sp.kind in ("entrance", "exit", "icon")
            for a in accepted
        ):
            reason = "masked by a bigger sound at the same moment"
        if reason:
            dropped.append({"ref": sp.ref, "t": round(sp.t, 3), "kind": sp.kind, "reason": reason})
        else:
            accepted.append(sp)

    rng = np.random.default_rng(seed)
    placed: list[Placed] = []
    for n, sp in enumerate(sorted(accepted, key=lambda e: e.t)):
        ov = override_for(sp.ref) or {}
        under = _speaking(voice, sp.t)
        for j, v in enumerate(voicings(sp, material)):
            sound = str(ov.get("sound", v.sound)) if j == 0 else v.sound
            if sound != "sonic-logo" and sound not in synth.CATALOG:
                raise AudioError(f'Unknown sound "{sound}" in an override.', "bad-sound")
            vary = float(rng.uniform(-1.0, 1.0))
            gain = BASE_DB.get(sound, -20.0) + v.gain_db + 9.0 * (sp.importance - 0.5) + vary
            if sound == "sonic-logo":
                gain = -12.0 + v.gain_db
            if under and sp.kind not in ("hit", "logo", "transition"):
                gain -= 4.0
            elif under:
                gain -= 2.0
            if "gainDb" in ov and j == 0:
                gain += float(ov["gainDb"])
            pan = v.pan if v.pan is not None else _clamp(sp.x * 0.8, -0.8, 0.8)
            if "pan" in ov and j == 0:
                pan = float(ov["pan"])
            params = dict(v.params)
            if "pitch" in params:
                params["pitch"] = round(float(params["pitch"]) * float(rng.uniform(0.97, 1.03)), 2)
            event_t = sp.t + v.at + (float(ov.get("shift", 0.0)) if j == 0 else 0.0)
            placed.append(
                Placed(
                    t=0.0,
                    event_t=event_t,
                    sound=sound,
                    material=material,
                    gain_db=round(gain, 2),
                    pan=round(pan, 3),
                    send=v.send,
                    seed=seed * 1009 + n * 31 + j,
                    params=params,
                    role=v.role,
                    ref=sp.ref,
                    kind=sp.kind,
                )
            )
    for i, e in enumerate(extra or []):
        sound = str(e["sound"])
        if sound != "sonic-logo" and sound not in synth.CATALOG:
            raise AudioError(f'Unknown sound "{sound}" in sfx.extra.', "bad-sound")
        placed.append(
            Placed(
                t=0.0,
                event_t=float(e["t"]),
                sound=sound,
                material=material,
                gain_db=float(e.get("gainDb", BASE_DB.get(sound, -20.0))),
                pan=float(e.get("pan", 0.0)),
                send=float(e.get("send", 0.2)),
                seed=seed * 7919 + i,
                params=dict(e.get("params", {})),
                role="tap",
                ref=f"extra:{i}",
                kind="extra",
            )
        )
    return placed, dropped


def make_clip(p: Placed, key: str, seed_base: int = 0) -> np.ndarray:
    rng = np.random.default_rng(p.seed + 17)
    if p.sound == "sonic-logo":
        clip = sonic.sonic_logo(p.material, key, p.seed, float(p.params.get("duration", 2.0)))
    else:
        clip = synth.make(p.sound, p.seed, **p.params)
        if p.sound not in OWN_TEXTURE:
            clip = materials.colorize(clip, p.material, rng, p.role)
    return clip


def render(
    placements: list[Placed],
    duration: float,
    key: str = "C major",
    tail: float = 2.5,
    room: str | None = None,
    room_send: float | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Dry and reverb-send buses (stereo), both `duration` long. Fills the sync fields."""
    total = int((duration + tail) * SR)
    dry = np.zeros((total, 2), dtype=np.float32)
    wet = np.zeros((total, 2), dtype=np.float32)
    for p in placements:
        clip = make_clip(p, key)
        off = materials.peak_offset(clip, materials.hit_window(p.sound))
        p.peak_offset = off
        p.clip_seconds = clip.shape[0] / SR
        p.t = p.event_t - off
        if p.pan:
            angle = (np.clip(p.pan, -1, 1) + 1) * np.pi / 4
            clip = (
                clip
                * np.array([np.cos(angle), np.sin(angle)], dtype=np.float32)
                * np.float32(np.sqrt(2))
            )
        gain = float(dsp.db_to_lin(p.gain_db)) / PEAK
        start = round(p.t * SR)
        p.peak_t = (start + round(off * SR)) / SR
        p.sync_ms = round((p.peak_t - p.event_t) * 1000, 3)
        dsp.add_at(dry, clip, p.t, SR, gain)
        if p.send > 0:
            dsp.add_at(wet, clip, p.t, SR, gain * p.send)
    space_room, space_send = materials.SPACE.get(
        placements[0].material if placements else "glass", ("room", 0.2)
    )
    room_name = room or space_room
    scale = room_send if room_send is not None else space_send
    if np.abs(wet).max() > 0:
        wet = reverb.reverb_send(wet * (scale / 0.3), room_name, seed=7, sr=SR)[:total]
    return dry[: int(duration * SR)], wet[: int(duration * SR)]

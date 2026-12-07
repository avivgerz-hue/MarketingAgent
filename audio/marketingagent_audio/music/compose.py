"""The procedural composer: mood, tempo, key, energy curve and duration in; music and beat grid out.

How it works, in the order it happens:
1. Tempo is nudged so a whole number of bars fills the duration exactly, which is what lets the
   ending land on the last downbeat and every cut land on a beat.
2. The energy curve is sampled once per bar. Layers (see moods.py) join and leave as it rises
   and falls, and patterns inside a layer get busier with it.
3. Chords come from a progression (voice led, so notes move as little as possible), then each
   layer plays its patterns over them. Melodies repeat a short motif so they feel written.
4. Energy jumps get a riser, a crash and a drum fill. Named hit points get an impact on the
   nearest beat. The last bar resolves to the tonic and rings out.
5. Every layer is EQed, panned, sent to a procedural reverb and mixed; the bus is compressed,
   gently saturated and levelled. All randomness comes from the seed.
"""

from __future__ import annotations

import zlib
from dataclasses import dataclass, field

import numpy as np
from scipy import signal

from .. import dsp, reverb
from ..constants import SAMPLE_RATE
from ..synthlib import echo, soft_saturate
from ..wavio import AudioError
from . import instruments as inst_mod
from . import samples
from .instruments import DRUM_INDEX, Note
from .moods import LEAD_RHYTHMS, MOODS, LayerSpec, Mood
from .theory import (
    Chord,
    bass_root,
    parse_chord,
    parse_key,
    scale_midi,
    voice_chord,
)

SR = SAMPLE_RATE
MUSIC_TARGET_LUFS = -17.0
ENERGY_PRESETS = {
    "arc": [
        (0.0, 0.2),
        (0.12, 0.3),
        (0.35, 0.56),
        (0.5, 0.76),
        (0.75, 0.86),
        (0.9, 0.55),
        (1.0, 0.32),
    ],
    "steady": [(0.0, 0.5), (1.0, 0.5)],
    "build": [(0.0, 0.15), (0.6, 0.55), (0.9, 0.95), (1.0, 0.9)],
    "peak-early": [(0.0, 0.35), (0.2, 0.85), (0.7, 0.8), (1.0, 0.3)],
    "calm": [(0.0, 0.18), (0.5, 0.32), (1.0, 0.2)],
}


@dataclass
class MusicRequest:
    mood: str
    duration: float
    bpm: float | None = None
    key: str | None = None
    energy: list[tuple[float, float]] | str | None = None
    hits: dict[str, float] = field(default_factory=dict)
    seed: int = 1
    beats_per_bar: int = 4
    stems: bool = False
    progression: int | None = None
    #: arrangement cues: {"name", "t", "kind": drop|sting|breakdown|hit, "end"?}
    cues: list[dict] = field(default_factory=list)
    #: scene cuts that should land on beats (seconds), used to choose the tempo
    cuts: list[float] = field(default_factory=list)
    #: start time of each spoken word, to find stretches of dense speech
    speech_words: list[float] = field(default_factory=list)
    arrange: bool = True
    #: the film's frame rate, so beats can be chosen that fall on frames
    fps: float = 30.0
    #: the composer as it was before the arrangement work (for before and after comparisons)
    legacy: bool = False


@dataclass
class MusicResult:
    audio: np.ndarray
    grid: dict
    stems: dict[str, np.ndarray] | None = None
    layers: dict[str, np.ndarray] | None = None


def energy_function(spec: list[tuple[float, float]] | str | None, duration: float):
    if spec is None:
        spec = "arc"
    if isinstance(spec, str):
        if spec not in ENERGY_PRESETS:
            raise AudioError(
                f'Unknown energy preset "{spec}".',
                "bad-energy",
                f"Use one of: {', '.join(ENERGY_PRESETS)}.",
            )
        points = [(t * duration, e) for t, e in ENERGY_PRESETS[spec]]
    else:
        points = sorted((float(t), float(e)) for t, e in spec)
        if not points:
            raise AudioError("The energy curve is empty.", "bad-energy")
        if any(not 0.0 <= e <= 1.0 for _, e in points):
            raise AudioError("Energy values must be between 0 and 1.", "bad-energy")
    ts = np.array([p[0] for p in points])
    es = np.array([p[1] for p in points])
    return lambda t: float(np.interp(t, ts, es))


def choose_tempo(
    mood: Mood, duration: float, requested: float | None, bpb: int
) -> tuple[float, int, bool]:
    lo, default, hi = mood.bpm
    base = requested if requested else float(default)
    bars = max(2, round(duration * base / (60.0 * bpb)))
    bpm = bars * bpb * 60.0 / duration
    adjusted = abs(bpm - base) / base > 0.001
    if not requested:
        # stay inside the mood's natural range when we can, by trying one bar more or less
        for candidate in (bars, bars + 1, bars - 1):
            if candidate < 2:
                continue
            b = candidate * bpb * 60.0 / duration
            if lo * 0.95 <= b <= hi * 1.05:
                bars, bpm = candidate, b
                break
    return bpm, bars, adjusted


def choose_tempo_for_cuts(
    mood: Mood,
    duration: float,
    cuts: list[float],
    bpb: int,
    requested: float | None = None,
    fps: float = 30.0,
) -> tuple[float, int, bool]:
    """The tempo (whole bars filling the film) that puts the most cuts closest to a beat.

    Candidates are every bar count whose tempo stays inside the mood's range (a little beyond it,
    at a small penalty); the score is the mean distance of the cuts to the nearest beat, plus a
    pull toward the mood's own tempo so the music keeps its character.
    """
    lo, default, hi = mood.bpm
    base = requested if requested else float(default)
    if not cuts:
        return choose_tempo(mood, duration, requested, bpb)
    best: tuple[float, float, int] | None = None
    center = round(duration * base / (60.0 * bpb))
    for bars in range(max(2, center - 6), center + 7):
        bpm = bars * bpb * 60.0 / duration
        # stay near the tempo asked for (or the mood's own range): the music keeps its character
        if requested is None:
            if not (lo * 0.9 <= bpm <= hi * 1.1):
                continue
        elif abs(bpm - base) / base > 0.12:
            continue
        beat = 60.0 / bpm
        # how far each cut is from its beat, plus how far that beat is from a frame of the film:
        # a cut can only be placed on a frame, so a beat between frames is always a little off
        # `snap` walks the cuts in order: each lands on the nearest frame of its beat and the scenes
        # after it move with it, so the shifts add up and the last scene takes up the sum. Simulate
        # that walk: a good tempo keeps both the shifts and their sum small.
        total = 0.0
        acc = 0.0
        for c in cuts:
            pos = c + acc
            b = round(pos / beat) * beat
            if abs(b - pos) > 0.3:
                total += abs(b - pos)
                continue
            shift = round((b - pos) * fps) / fps
            acc += shift
            total += abs(pos + shift - b)
        err = total / len(cuts) + 0.5 * abs(acc) / len(cuts) + 0.1 * abs(acc) / max(duration, 1.0)
        span = hi - lo
        pull = abs(bpm - base) / max(10.0, span) * 0.012
        score = err + pull
        if best is None or score < best[0]:
            best = (score, bpm, bars)
    if best is None:
        return choose_tempo(mood, duration, requested, bpb)
    _, bpm, bars = best
    return bpm, bars, abs(bpm - base) / base > 0.001


def _tier(spec: LayerSpec, energy: float) -> int:
    span = max(1e-6, min(spec.exit, 1.0) - spec.enter)
    frac = float(np.clip((energy - spec.enter) / span, 0.0, 0.999))
    return min(len(spec.pats) - 1, int(frac * len(spec.pats)))


def _active(spec: LayerSpec, energy: float) -> bool:
    return spec.enter <= energy < spec.exit


class _Bar:
    def __init__(
        self,
        index: int,
        start: float,
        length: float,
        energy: float,
        chord: Chord,
        voicing: list[int],
        chord_start: bool,
    ):
        self.index, self.start, self.length = index, start, length
        self.energy, self.chord, self.voicing, self.chord_start = (
            energy,
            chord,
            voicing,
            chord_start,
        )


def _swung(step: int, step_dur: float, swing: float) -> float:
    return step * step_dur + (swing * step_dur if step % 2 == 1 else 0.0)


def _fit(notes: list[int], low: int, high: int) -> list[int]:
    out = []
    for n in notes:
        while n < low:
            n += 12
        while n > high:
            n -= 12
        out.append(n)
    return sorted(set(out))


def _layer_voicing(spec: LayerSpec, bar: _Bar) -> list[int]:
    pcs = [(bar.chord.root + i) % 12 for i in bar.chord.intervals]
    if spec.inst == "cello":
        pcs = pcs[:1]
    elif spec.inst == "viola":
        pcs = [pcs[0], pcs[2 if len(pcs) > 2 else 1]]
    notes = _fit([(spec.low + ((pc - spec.low) % 12)) for pc in pcs], spec.low, spec.high)
    if spec.inst in (
        "piano",
        "guitar",
        "epiano",
        "marimba",
        "pad",
        "supersaw",
        "violin",
        "vibraphone",
        "violin-pizz",
    ):
        # voice lead inside this layer's own range
        notes = voice_chord(bar.chord, None, spec.low, spec.high)
    return notes


class Composer:
    def __init__(self, request: MusicRequest):
        if request.mood not in MOODS:
            raise AudioError(
                f'Unknown mood "{request.mood}".', "unknown-mood", f"Moods: {', '.join(MOODS)}."
            )
        if request.duration < 3.0:
            raise AudioError("Music needs at least 3 seconds.", "too-short")
        self.req = request
        self.mood = MOODS[request.mood]
        self.rng = np.random.default_rng(request.seed)
        bpb = request.beats_per_bar
        key_cuts = list(request.cuts) + [
            float(c["t"]) for c in request.cues if c.get("kind") in ("drop", "sting")
        ]
        if request.arrange and key_cuts:
            self.bpm, self.bars, self.adjusted = choose_tempo_for_cuts(
                self.mood, request.duration, key_cuts, bpb, request.bpm, request.fps
            )
        else:
            self.bpm, self.bars, self.adjusted = choose_tempo(
                self.mood, request.duration, request.bpm, bpb
            )
        self.beat = 60.0 / self.bpm
        self.bar_len = self.beat * bpb
        self.step = self.beat / 4.0
        key_text = request.key or str(self.rng.choice(list(self.mood.keys)))
        self.key = parse_key(key_text)
        self.base_energy_fn = energy_function(request.energy, request.duration)
        self.cues = self._plan_cues() if request.arrange else []
        self.energy_fn = self._shaped_energy
        pool = self.mood.progressions
        idx = (
            request.progression
            if request.progression is not None
            else int(self.rng.integers(0, len(pool)))
        )
        self.progression = pool[idx % len(pool)]
        alt = pool[(idx + 1) % len(pool)]
        self.payoff_progression = alt
        self.n = round(request.duration * SR)

    # ---- cues and arrangement ----------------------------------------------------------------

    def _snap_downbeat(self, t: float) -> float:
        """The beat the cue is on (within 80 ms), else the nearest bar start, else a beat."""
        beat = round(t / self.beat) * self.beat
        if abs(beat - t) <= 0.08:
            return min(max(0.0, beat), self.req.duration)
        bar = round(t / self.bar_len) * self.bar_len
        if abs(bar - t) <= self.beat * 1.5:
            return min(max(0.0, bar), self.req.duration)
        return min(max(0.0, round(t / self.beat) * self.beat), self.req.duration)

    def _plan_cues(self) -> list[dict]:
        """Drops, stings and breakdowns, on the grid. Dense speech makes breakdowns by itself."""
        cues: list[dict] = []
        for c in sorted(self.req.cues, key=lambda c: c["t"]):
            kind = c.get("kind", "hit")
            t = float(c["t"])
            snapped = self._snap_downbeat(t) if kind in ("drop", "sting") else t
            cue = {
                "name": c.get("name", kind),
                "kind": kind,
                "requested": round(t, 4),
                "t": round(snapped, 4),
            }
            if kind == "breakdown":
                cue["end"] = float(c.get("end", t + self.bar_len * 2))
            cues.append(cue)
        words = sorted(self.req.speech_words)
        if len(words) >= 8:
            # the densest stretch: words per second over a three second window
            rates = []
            for w in words:
                n = sum(1 for x in words if w <= x < w + 3.0)
                rates.append((n / 3.0, w))
            threshold = 3.1
            run_start: float | None = None
            last_end = 0.0
            for rate, w in rates:
                if rate >= threshold and run_start is None and w >= last_end:
                    run_start = w
                if run_start is not None and (rate < threshold or w >= self.req.duration - 3.0):
                    end = w + 1.0
                    if end - run_start >= 3.0:
                        near_drop = any(
                            c["kind"] == "drop" and run_start - 1.0 <= c["t"] <= end + 2.0
                            for c in cues
                        )
                        if not near_drop:
                            cues.append(
                                {
                                    "name": "dense-voice",
                                    "kind": "breakdown",
                                    "requested": round(run_start, 4),
                                    "t": round(run_start, 4),
                                    "end": round(end, 4),
                                    "auto": True,
                                }
                            )
                    last_end = end
                    run_start = None
        return sorted(cues, key=lambda c: c["t"])

    def _shaped_energy(self, t: float) -> float:
        e = self.base_energy_fn(t)
        for c in self.cues:
            if c["kind"] == "drop":
                d = c["t"]
                if d - 2 * self.bar_len <= t < d:
                    ramp = 1 - (d - t) / (2 * self.bar_len)
                    e = max(e, 0.5 + 0.3 * ramp)
                elif d <= t < d + 4 * self.bar_len:
                    e = max(e, 0.9)
            elif c["kind"] == "breakdown" and c["t"] <= t < c["end"]:
                e = min(e, 0.3)
        return float(np.clip(e, 0.0, 1.0))

    def _in_pre_drop_gap(self, t: float) -> bool:
        """The last beat before a drop is hollowed out so the drop hits."""
        return any(
            c["kind"] == "drop" and c["t"] - self.beat * 0.9 <= t < c["t"] - 0.01 for c in self.cues
        )

    # ---- structure -------------------------------------------------------------------------

    def build_bars(self) -> list[_Bar]:
        bars: list[_Bar] = []
        previous: list[int] | None = None
        cb = self.mood.chord_bars
        for b in range(self.bars):
            start = b * self.bar_len
            energy = float(
                np.mean([self.energy_fn(start + f * self.bar_len) for f in (0.1, 0.5, 0.9)])
            )
            progression = self.payoff_progression if energy >= 0.7 else self.progression
            chord_index = (b // cb) % len(progression)
            symbol = progression[chord_index]
            if b == self.bars - 1:
                symbol = "i" if self.key.is_minor else "I"
            chord = parse_chord(symbol, self.key)
            chord_start = b % cb == 0 or b == self.bars - 1
            if chord_start or previous is None:
                previous = voice_chord(chord, previous, 52, 76)
            bars.append(_Bar(b, start, self.bar_len, energy, chord, list(previous), chord_start))
        return bars

    def sections(self, bars: list[_Bar]) -> list[dict]:
        def level(e: float) -> int:
            return 0 if e < 0.35 else 1 if e < 0.65 else 2

        runs: list[list] = []
        for b in bars:
            lv = level(b.energy)
            if runs and runs[-1][0] == lv:
                runs[-1][2] = b.index
                runs[-1][3].append(b.energy)
            else:
                runs.append([lv, b.index, b.index, [b.energy]])
        merged: list[list] = []
        for run in runs:
            if merged and run[2] - run[1] + 1 < 2:
                merged[-1][2] = run[2]
                merged[-1][3] += run[3]
            else:
                merged.append(run)
        out = []
        for i, (lv, s, e, es) in enumerate(merged):
            last_and_lower = i == len(merged) - 1 and i > 0 and (lv < merged[i - 1][0] or e - s < 2)
            if last_and_lower:
                label = "outro"
            elif lv == 2:
                label = "payoff"
            elif i == 0:
                label = "intro"
            elif lv == 1 and merged[i - 1][0] < 1:
                label = "build"
            elif merged[i - 1][0] == 2:
                label = "breakdown"
            else:
                label = "verse"
            out.append(
                {
                    "label": label,
                    "startBar": s,
                    "endBar": e,
                    "start": round(s * self.bar_len, 4),
                    "end": round((e + 1) * self.bar_len, 4),
                    "energy": round(float(np.mean(es)), 3),
                }
            )
        return out

    # ---- notes -----------------------------------------------------------------------------

    def _jitter(self, spec: LayerSpec, amount: float = 0.006) -> float:
        if spec.role in ("pad",) or spec.piece == "kick":
            return 0.0
        return float(self.rng.uniform(-amount, amount))

    def _vel(self, base: float, spec: LayerSpec, energy: float) -> float:
        scale = 0.72 + 0.28 * energy
        return float(np.clip(base * scale * (1.0 + self.rng.uniform(-0.07, 0.07)), 0.05, 1.0))

    def _comp_notes(self, spec: LayerSpec, bar: _Bar, pattern_name: str, arp: bool) -> list[Note]:
        from .moods import COMP

        pattern = COMP[pattern_name]
        voicing = _layer_voicing(spec, bar)
        if not voicing:
            return []
        tones = sorted(voicing + [v + 12 for v in voicing if v + 12 <= spec.high])
        notes: list[Note] = []
        for step, length, vel, sel in pattern:
            t = bar.start + _swung(step, self.step, self.mood.swing) + self._jitter(spec)
            dur = max(0.05, length * self.step * 0.96)
            if sel is None and not arp:
                for k, midi in enumerate(voicing):
                    notes.append(
                        Note(
                            t + k * spec.strum,
                            midi,
                            self._vel(vel, spec, bar.energy),
                            dur,
                            spec.pan,
                        )
                    )
            else:
                index = 0 if sel is None else sel
                notes.append(
                    Note(
                        t,
                        tones[index % len(tones)],
                        self._vel(vel, spec, bar.energy),
                        dur,
                        spec.pan,
                    )
                )
        return notes

    def _bass_notes(
        self, spec: LayerSpec, bar: _Bar, pattern_name: str, next_chord: Chord
    ) -> list[Note]:
        from .moods import BASS

        root = bass_root(bar.chord, 36)
        if root > 43:
            root -= 12
        fifth, third = root + 7, root + (3 if bar.chord.intervals[1] == 3 else 4)
        approach = bass_root(next_chord, 36)
        approach = approach - 12 if approach > 43 else approach
        approach = approach - 1 if approach > root else approach + 1
        pitch = {"r": root, "5": fifth, "3": third, "8": root + 12, "a": approach}
        notes = []
        for step, length, vel, kind in BASS[pattern_name]:
            t = bar.start + _swung(step, self.step, self.mood.swing) + self._jitter(spec, 0.004)
            notes.append(
                Note(
                    t,
                    pitch[kind],
                    self._vel(vel, spec, bar.energy),
                    max(0.06, length * self.step * 0.94),
                    spec.pan,
                )
            )
        return notes

    def _pad_notes(self, spec: LayerSpec, bar: _Bar) -> list[Note]:
        if not bar.chord_start:
            return []
        bars_held = self.mood.chord_bars if bar.index != self.bars - 1 else 1
        dur = self.bar_len * bars_held + 0.08
        voicing = _layer_voicing(spec, bar)
        vel = float(np.clip(0.55 + 0.4 * bar.energy, 0.3, 1.0))
        return [Note(bar.start + k * 0.012, m, vel, dur, spec.pan) for k, m in enumerate(voicing)]

    def _drum_notes(self, spec: LayerSpec, bar: _Bar, pattern: str) -> list[Note]:
        notes = []
        midi = DRUM_INDEX.get(spec.piece, 60) if spec.inst == "drums" else 60
        for step, ch in enumerate(pattern):
            if ch == ".":
                continue
            vel = int(ch) / 9.0
            t = bar.start + _swung(step, self.step, self.mood.swing) + self._jitter(spec, 0.003)
            notes.append(Note(t, midi, self._vel(vel, spec, bar.energy), 0.2, spec.pan))
        return notes

    def _lead_template(self, spec: LayerSpec) -> list[list[tuple[int, int, int]]]:
        """Two bars of (step, length, scale offset) built once, then repeated: the motif."""
        # zlib.crc32, not hash(): Python randomizes str hashes per process (a different motif)
        r = np.random.default_rng(
            self.req.seed * 7919 + zlib.crc32(spec.name.encode()) % 997 + spec.seed_shift
        )
        dense = int(spec.params.get("density", 1)) >= 1
        pool = (
            LEAD_RHYTHMS
            if dense
            else [
                "x.......x.......",
                "x.....x.........",
                "x.......x...x...",
                "x...............",
                "x.....x...x.....",
            ]
        )
        bars_tpl: list[list[tuple[int, int, int]]] = []
        offset = 0
        for bar_i in range(2):
            rhythm = pool[int(r.integers(0, len(pool)))]
            onsets = [i for i, ch in enumerate(rhythm) if ch == "x"]
            bar_notes = []
            for k, s in enumerate(onsets):
                nxt = onsets[k + 1] if k + 1 < len(onsets) else 16
                if k == 0:
                    offset = [0, 2, 4][int(r.integers(0, 3))] if bar_i == 0 else offset
                else:
                    offset = int(np.clip(offset + r.choice([-2, -1, -1, 1, 1, 2, 3]), -3, 7))
                if bar_i == 1 and k == len(onsets) - 1:
                    offset = [0, 2, 4][int(r.integers(0, 3))]
                bar_notes.append((s, nxt - s, offset))
            bars_tpl.append(bar_notes)
        return bars_tpl

    def _lead_notes(self, spec: LayerSpec, bar: _Bar, template: list) -> list[Note]:
        group = bar.index % 4
        if bar.energy < 0.7 and group >= 2:
            return []
        scale = scale_midi(self.key, spec.low, spec.high)
        if not scale:
            return []
        center = (spec.low + spec.high) // 2
        root_pc = bar.chord.root
        root_candidates = [m for m in scale if m % 12 == root_pc]
        anchor_midi = min(root_candidates or scale, key=lambda m: abs(m - center))
        anchor = scale.index(anchor_midi)
        notes = []
        for step, length, offset in template[group % 2]:
            idx = int(np.clip(anchor + offset, 0, len(scale) - 1))
            if group == 3 and offset > 0 and step > 6:
                idx = int(
                    np.clip(idx - 1, 0, len(scale) - 1)
                )  # a small variation on the fourth bar
            t = bar.start + _swung(step, self.step, self.mood.swing) + self._jitter(spec)
            notes.append(
                Note(
                    t,
                    scale[idx],
                    self._vel(0.72, spec, bar.energy),
                    max(0.1, length * self.step * 0.98),
                    spec.pan,
                )
            )
        return notes

    # ---- assembling ------------------------------------------------------------------------

    def compose(self) -> MusicResult:
        bars = self.build_bars()
        sections = self.sections(bars)
        layers_notes: dict[str, list[Note]] = {s.name: [] for s in self.mood.layers}
        templates = {s.name: self._lead_template(s) for s in self.mood.layers if s.role == "lead"}
        kick_times: list[float] = []
        specials: dict[str, list] = {"crash": [], "riser": [], "impact": [], "fill": []}
        last = self.bars - 1
        for bar in bars:
            next_chord = bars[min(bar.index + 1, last)].chord
            if bar.index == last:
                continue
            for spec in self.mood.layers:
                if not _active(spec, bar.energy):
                    continue
                tier = _tier(spec, bar.energy)
                pat = spec.pats[tier] if spec.pats else ""
                if spec.role == "pad":
                    layers_notes[spec.name] += self._pad_notes(spec, bar)
                elif spec.role == "comp":
                    layers_notes[spec.name] += self._comp_notes(spec, bar, pat, arp=False)
                elif spec.role == "arp":
                    layers_notes[spec.name] += self._comp_notes(spec, bar, pat, arp=True)
                elif spec.role == "bass":
                    layers_notes[spec.name] += [
                        n
                        for n in self._bass_notes(spec, bar, pat, next_chord)
                        if not self._in_pre_drop_gap(n.t)
                    ]
                elif spec.role in ("drum", "perc"):
                    notes = [
                        n
                        for n in self._drum_notes(spec, bar, pat)
                        if not self._in_pre_drop_gap(n.t)
                    ]
                    layers_notes[spec.name] += notes
                    if spec.piece == "kick":
                        kick_times += [n.t for n in notes]
                elif spec.role == "lead":
                    layers_notes[spec.name] += self._lead_notes(spec, bar, templates[spec.name])
        # a sting is the tonic chord struck on the cue, held for two beats
        for c in self.cues:
            if c["kind"] != "sting":
                continue
            bar = bars[min(last, max(0, int(c["t"] / self.bar_len + 1e-6)))]
            for spec in self.mood.layers:
                if spec.inst == self.mood.ending and spec.role in ("pad", "comp"):
                    for k, m in enumerate(_layer_voicing(spec, bar)):
                        layers_notes[spec.name].append(
                            Note(
                                c["t"] + k * (spec.strum or 0.02),
                                m,
                                0.85,
                                self.beat * 2.5,
                                spec.pan,
                            )
                        )
                    break
        # ending bar: the tonic rings out
        end_bar = bars[last]
        self._ending(end_bar, layers_notes)
        # energy jumps and named hits
        for bar in bars[1:]:
            jump = bar.energy - bars[bar.index - 1].energy
            if any(
                c["kind"] == "drop" and abs(c["t"] - bar.start) < self.bar_len * 0.6
                for c in self.cues
            ):
                continue
            if jump >= 0.18:
                specials["crash"].append((bar.start, min(1.0, 0.6 + jump)))
                specials["riser"].append(
                    (bar.start, self.bar_len * (2 if jump >= 0.3 and bar.index >= 2 else 1))
                )
                specials["fill"].append(bar.start - self.beat)
        for c in self.cues:
            if c["kind"] == "drop":
                specials["crash"].append((c["t"], 1.0))
                specials["impact"].append(c["t"])
                specials["riser"].append((c["t"], min(c["t"], self.bar_len * 2)))
                specials["fill"].append(c["t"] - self.beat)
            elif c["kind"] == "sting":
                specials["crash"].append((c["t"], 0.8))
                specials["impact"].append(c["t"])
                specials["sting"] = [*specials.get("sting", []), c["t"]]
        hits = self._snap_hits()
        for h in hits:
            specials["impact"].append(h["snapped"])
            specials["crash"].append((h["snapped"], 0.9))
            if h["snapped"] > self.beat * 2:
                specials["riser"].append((h["snapped"], self.beat * 2))
        return self._render(bars, sections, layers_notes, kick_times, specials, hits)

    def _ending(self, bar: _Bar, layers_notes: dict[str, list[Note]]) -> None:
        spec_by_name = {s.name: s for s in self.mood.layers}
        hold = max(self.req.duration - bar.start + 0.5, self.bar_len)
        for spec in self.mood.layers:
            plays = spec.inst == self.mood.ending or spec.inst in self.mood.ending_extra
            if not plays or spec.role in ("drum", "perc", "bass") or spec.role == "lead":
                continue
            voicing = _layer_voicing(spec, bar)
            for k, m in enumerate(voicing):
                layers_notes[spec.name].append(
                    Note(bar.start + k * (spec.strum or 0.03), m, 0.78, hold, spec.pan)
                )
        # make sure the ending instrument sounds even if its layer was gated off by energy
        if not any(layers_notes[n] and layers_notes[n][-1].t >= bar.start for n in layers_notes):
            first = next(s for s in spec_by_name.values() if s.role in ("pad", "comp"))
            for k, m in enumerate(_layer_voicing(first, bar)):
                layers_notes[first.name].append(
                    Note(bar.start + k * 0.03, m, 0.78, hold, first.pan)
                )

    def _snap_hits(self) -> list[dict]:
        grid = np.arange(0, self.bars * self.req.beats_per_bar + 1) * self.beat
        out = []
        for name, t in sorted(self.req.hits.items(), key=lambda kv: kv[1]):
            if t < 0 or t > self.req.duration:
                continue
            snapped = float(grid[int(np.argmin(np.abs(grid - t)))])
            out.append(
                {
                    "name": name,
                    "requested": round(t, 4),
                    "snapped": round(snapped, 4),
                    "delta": round(snapped - t, 4),
                }
            )
        return out

    # ---- rendering -------------------------------------------------------------------------

    def _render(self, bars, sections, layers_notes, kick_times, specials, hits) -> MusicResult:
        n = self.n
        dry: dict[str, np.ndarray] = {}
        wet: dict[str, np.ndarray] = {}
        groups: dict[str, np.ndarray] = {
            k: np.zeros((n, 2), np.float32) for k in ("drums", "bass", "harmony", "melody", "fx")
        }
        duck_curve = self._duck_curve(kick_times, n)
        wet_by_group: dict[str, dict[str, float]] = {}
        for i, spec in enumerate(self.mood.layers):
            notes = layers_notes[spec.name]
            if not notes:
                continue
            rng = np.random.default_rng(self.req.seed * 31 + i * 101)
            audio = inst_mod.render(spec.inst, notes, n + SR, rng, spec.params)[:n]
            hp = spec.hp or (
                0.0 if spec.role == "bass" or spec.piece in ("kick", "tom-lo") else 80.0
            )
            if hp:
                audio = signal.sosfilt(dsp.biquad("highpass", hp, SR, 0.7), audio, axis=0)
            if spec.lp:
                audio = signal.sosfilt(dsp.biquad("lowpass", spec.lp, SR, 0.7), audio, axis=0)
            if spec.role in ("lead", "arp") and self.mood.bus.get("delay"):
                audio = echo(audio, self.beat * 0.75, 0.4, float(self.mood.bus["delay"]), SR)[:n]
            if spec.pan and audio.shape[1] == 2:
                angle = (np.clip(spec.pan, -1, 1) + 1) * np.pi / 4
                audio = (
                    audio
                    * np.array([np.cos(angle), np.sin(angle)], dtype=np.float32)
                    * np.float32(np.sqrt(2))
                )
            if spec.duck:
                gain = 1.0 - (1.0 - dsp.db_to_lin(-spec.duck)) * duck_curve
                audio = audio * gain[:, None].astype(np.float32)
            audio = audio * np.float32(dsp.db_to_lin(spec.gain_db + _level_correction(audio)))
            dry[spec.name] = audio.copy()
            if spec.send > 0:
                send = reverb.reverb_send(audio * spec.send, spec.room, seed=self.req.seed, sr=SR)[
                    :n
                ]
                wet[spec.room] = wet.get(spec.room, 0) + send
            group = (
                "drums"
                if spec.role in ("drum", "perc")
                else "bass"
                if spec.role == "bass"
                else "melody"
                if spec.role == "lead"
                else "harmony"
            )
            groups[group] += audio
            if spec.send > 0:
                bucket = wet_by_group.setdefault(spec.room, {})
                bucket[group] = bucket.get(group, 0.0) + spec.send * float(np.mean(audio**2))
        fx = self._fx(specials, n)
        groups["fx"] += fx
        grouped = {k: v.copy() for k, v in groups.items()}
        for room_name, room_sig in wet.items():
            share = wet_by_group[room_name]
            total_share = sum(share.values()) or 1.0
            for g, w in share.items():
                grouped[g] += room_sig * np.float32(w / total_share)
        mix = np.zeros((n, 2), np.float32)
        for g in grouped.values():
            mix += g
        mix = self._bus(mix, None if self.req.legacy else self._macro_gain(bars, n))
        grid = self._grid(bars, sections, hits)
        stems = layers = None
        if self.req.stems:
            stems = _split_stems(mix, grouped)
            layers = dry
        return MusicResult(mix, grid, stems, layers)

    def _duck_curve(self, kick_times: list[float], n: int) -> np.ndarray:
        curve = np.zeros(n, dtype=np.float32)
        window = int(0.22 * SR)
        shape = np.exp(-np.arange(window) / (0.07 * SR)).astype(np.float32)
        for t in kick_times:
            i = int(t * SR)
            if i >= n:
                continue
            seg = curve[i : i + window]
            np.maximum(seg, shape[: seg.shape[0]], out=seg)
        return curve

    def _fx(self, specials: dict, n: int) -> np.ndarray:
        rng = np.random.default_rng(self.req.seed + 4242)
        out = np.zeros((n, 2), np.float32)
        brightness = 0.7 if self.mood.name in ("emotional-piano", "warm-acoustic", "lo-fi") else 1.0
        cinematic = self.mood.name == "cinematic-tension"
        for t, length in specials["riser"]:
            if self.mood.name == "emotional-piano" or self.mood.name == "lo-fi":
                continue
            r = inst_mod.riser(length, rng, brightness)
            if cinematic and "cymbal-swell" in samples.instruments():
                swell = samples.play(
                    "cymbal-swell", 0, length, 0.6, variant=int(rng.integers(0, 4)), release=0.05
                )
                r = np.stack([inst_mod.reverse_swell(swell, length)] * 2, axis=1) * 0.5 + r * 0.7
            dsp.add_at(out, r * np.float32(dsp.db_to_lin(-17)), t - length)
        for t, vel in specials["crash"]:
            if self.mood.name in ("emotional-piano",):
                continue
            c = samples.play(
                "cymbal", 0, 2.5, 0.5 + 0.4 * vel, variant=int(rng.integers(0, 8)), release=1.2
            )
            dsp.add_at(out, dsp.to_stereo(c) * np.float32(dsp.db_to_lin(-16)), t)
        for t in specials["impact"]:
            dsp.add_at(out, inst_mod.impact(rng, 1.0) * np.float32(dsp.db_to_lin(-9)), t)
        # a short snare roll into big entries, for moods with a snare
        snare_spec = next((s for s in self.mood.layers if s.piece == "snare"), None)
        if snare_spec is not None:
            for t in specials["fill"]:
                notes = [
                    Note(t + k * self.step, DRUM_INDEX["snare"], 0.35 + 0.1 * k, 0.1)
                    for k in range(4)
                ]
                fill = inst_mod.render("drums", notes, n, rng, snare_spec.params)
                out += fill * np.float32(dsp.db_to_lin(snare_spec.gain_db))
        return out

    def _macro_gain(self, bars, n: int) -> np.ndarray:
        """Loud where the arrangement is big, quiet where it is small: a build is felt."""
        centers = np.array([b.start + b.length / 2 for b in bars])
        db = -4.5 + 7.0 * np.array([b.energy for b in bars])
        t = np.arange(n) / SR
        curve = np.interp(t, centers, db)
        k = int(0.4 * SR)
        smooth = np.convolve(curve, np.ones(k) / k, mode="same")
        return np.power(10.0, smooth / 20.0).astype(np.float32)

    def _bus(self, mix: np.ndarray, macro: np.ndarray | None = None) -> np.ndarray:
        bus = self.mood.bus
        x = signal.sosfilt(dsp.biquad("highpass", 30.0, SR, 0.7), mix, axis=0).astype(np.float32)
        tilt = float(bus.get("tilt", 0.0))
        if tilt:
            x = signal.sosfilt(dsp.biquad("highshelf", 6000.0, SR, 0.7, tilt), x, axis=0).astype(
                np.float32
            )
        if bus.get("tape"):
            x = _tape(x)
        if bus.get("lowpass"):
            x = signal.sosfilt(
                dsp.biquad("lowpass", float(bus["lowpass"]), SR, 0.6), x, axis=0
            ).astype(np.float32)
        x = dsp.compress(
            x,
            SR,
            threshold_db=-22.0,
            ratio=float(bus.get("comp", 2.0)),
            attack_ms=22.0,
            release_ms=220.0,
            makeup_db=2.0,
        )
        x = soft_saturate(x, float(bus.get("sat", 1.0)) * 1.0)
        if macro is not None:
            x = x * macro[: x.shape[0], None]
        if bus.get("vinyl"):
            x = x + inst_mod.vinyl_noise(
                x.shape[0], np.random.default_rng(self.req.seed + 9), float(bus["vinyl"])
            )
        loud = dsp.integrated_lufs(x, SR)
        x = x * np.float32(dsp.db_to_lin(MUSIC_TARGET_LUFS - loud))
        x = dsp.limit_peak(x, -1.5, SR)
        if self.req.legacy:
            return dsp.fade(x, SR, 0.02, 0.6)
        return _land(x, self.bar_len)

    def _grid(self, bars, sections, hits) -> dict:
        bpb = self.req.beats_per_bar
        beats = [
            round(i * self.beat, 4)
            for i in range(self.bars * bpb + 1)
            if i * self.beat < self.req.duration - 1e-6
        ]
        return {
            "version": 1,
            "mood": self.mood.name,
            "key": self.key.name,
            "bpm": round(self.bpm, 4),
            "requestedBpm": self.req.bpm,
            "bpmAdjusted": self.adjusted,
            "beatsPerBar": bpb,
            "duration": self.req.duration,
            "offset": 0.0,
            "beats": beats,
            "downbeats": beats[::bpb],
            "bars": [
                {
                    "index": b.index,
                    "start": round(b.start, 4),
                    "end": round(min(b.start + b.length, self.req.duration), 4),
                    "chord": b.chord.symbol,
                    "energy": round(b.energy, 3),
                }
                for b in bars
            ],
            "sections": sections,
            "hits": hits,
            "cues": self.cues,
            "lastChordAt": round((self.bars - 1) * self.bar_len, 4),
            "progression": list(self.progression),
        }


def _land(x: np.ndarray, bar_len: float) -> np.ndarray:
    """The last chord rings and dies exactly at the last sample.

    The tail falls like a real decay, 26 dB over about a bar and held back until the end, then
    closes to zero in the last few milliseconds, so the chord is still audible until the final
    frame (within 90 ms of it, measured).
    """
    n = x.shape[0]
    tail = int(min(1.8, max(0.9, bar_len * 0.9)) * SR)
    tail = min(tail, n // 2)
    out = x.copy()
    head = int(0.02 * SR)
    out[:head] *= np.linspace(0.0, 1.0, head, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, tail)
    curve = np.power(10.0, -26.0 * u**2.2 / 20.0) * (1.0 - u**14)
    out[n - tail :] *= curve.astype(np.float32)[:, None]
    out[-1] = 0.0
    return out


def _split_stems(mix: np.ndarray, groups: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """Splits the finished music into stems that add back to it exactly.

    Each group's share at every moment is its short term energy over the sum of all groups',
    smoothed so there are no zipper artifacts. The shares sum to one, so the stems sum to the mix.
    """
    frame = 512
    n = mix.shape[0]
    count = n // frame + 1
    energies = {}
    for name, g in groups.items():
        pad = np.zeros((count * frame, 2), np.float32)
        pad[:n] = g
        energies[name] = (pad.reshape(count, frame, 2) ** 2).mean(axis=(1, 2)) + 1e-12
    total = sum(energies.values())
    kernel = np.hanning(9)
    kernel /= kernel.sum()
    shares = {}
    for name, e in energies.items():
        share = np.convolve(e / total, kernel, mode="same")
        shares[name] = share
    norm = sum(shares.values())
    stems = {}
    for name, share in shares.items():
        curve = np.interp(np.arange(n), (np.arange(count) + 0.5) * frame, share / norm)
        stems[name] = (mix * curve[:, None].astype(np.float32)).astype(np.float32)
    # the lead is called lead outside the composer
    stems["lead"] = stems.pop("melody")
    return stems


LAYER_REFERENCE_DB = -20.0


def _level_correction(audio: np.ndarray) -> float:
    """Gain (dB) that puts a layer's active loudness at the reference.

    Sampled instruments are recorded at wildly different levels, so `gain_db` in moods.py is
    relative to this reference, which makes it mean the same thing for every instrument.
    Only the parts that are actually playing count (gated 100 ms windows).
    """
    mono = audio.mean(axis=1) if audio.ndim == 2 else audio
    block = SR // 10
    n = mono.shape[0] // block
    if n == 0:
        return 0.0
    power = (mono[: n * block].reshape(n, block).astype(np.float64) ** 2).mean(axis=1)
    top = power.max()
    if top <= 1e-14:
        return 0.0
    active = power[power > top * 1e-4]
    level = 10.0 * np.log10(active.mean() + 1e-20)
    return float(np.clip(LAYER_REFERENCE_DB - level, -30.0, 30.0))


def _tape(x: np.ndarray) -> np.ndarray:
    """A little wow and flutter plus a soft top, the sound of a worn cassette."""
    n = x.shape[0]
    t = np.arange(n) / SR
    wobble = (0.0007 * np.sin(2 * np.pi * 0.55 * t) + 0.0002 * np.sin(2 * np.pi * 6.1 * t)) * SR
    pos = np.clip(np.arange(n) - 30.0 - wobble, 0, n - 1)
    i0 = np.floor(pos).astype(np.int64)
    i1 = np.minimum(i0 + 1, n - 1)
    frac = (pos - i0)[:, None].astype(np.float32)
    return x[i0] * (1 - frac) + x[i1] * frac


def compose(request: MusicRequest) -> MusicResult:
    return Composer(request).compose()

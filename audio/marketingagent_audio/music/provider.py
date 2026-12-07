"""Music providers behind one interface: procedural (CPU, always available) and ACE-Step (GPU).

The ACE-Step provider generates a few candidates, scores each against the requested energy curve,
keeps the best, and trims or extends it only at bar lines with a musical crossfade, so the result
has the same shape (a bar-aligned track of exact length with a beat grid) as the procedural one.
The scoring and the bar-aligned editing are plain NumPy and are tested without a GPU.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Callable

import numpy as np

from .. import dsp
from ..constants import SAMPLE_RATE
from ..wavio import AudioError
from . import beats as beat_tools
from .compose import MusicRequest, MusicResult, compose, energy_function
from .moods import MOODS

SR = SAMPLE_RATE


class MusicProvider(ABC):
    name: str

    @abstractmethod
    def available(self) -> tuple[bool, str]:
        """Whether this provider can run here, and if not, why."""

    @abstractmethod
    def generate(self, request: MusicRequest) -> MusicResult: ...


class ProceduralProvider(MusicProvider):
    name = "procedural"

    def available(self) -> tuple[bool, str]:
        return True, "built in; runs on any CPU"

    def generate(self, request: MusicRequest) -> MusicResult:
        return compose(request)


# ---- ACE-Step -----------------------------------------------------------------------------------

MOOD_PROMPTS = {
    "corporate-uplifting": "uplifting corporate background music, bright piano, light plucks, clean drums, optimistic, motivational",
    "warm-acoustic": "warm acoustic instrumental, fingerpicked guitar, soft piano, light percussion, intimate, heartfelt",
    "cinematic-tension": "cinematic tension, low drones, pulsing strings, dark atmosphere, building suspense, trailer",
    "lo-fi": "lo-fi hip hop instrumental, dusty electric piano, mellow boom bap drums, vinyl crackle, relaxed",
    "synthwave": "synthwave instrumental, analog arpeggios, pulsing bass, gated snare, retro 80s, driving",
    "playful": "playful quirky instrumental, marimba, pizzicato strings, handclaps, bouncy, cheerful",
    "minimal-tech": "minimal tech background, soft plucks, sub bass, clicks, airy pads, modern, clean",
    "emotional-piano": "emotional solo piano with swelling strings, tender, cinematic, slow build",
}


def build_prompt(request: MusicRequest, bpm: float) -> str:
    base = MOOD_PROMPTS.get(request.mood, request.mood)
    parts = [base, f"{round(bpm)} bpm", "instrumental, no vocals, no singing"]
    if request.key:
        parts.append(f"key of {request.key}")
    return ", ".join(parts)


def bar_energy(
    audio: np.ndarray, bar_starts: list[float], bar_len: float
) -> tuple[np.ndarray, np.ndarray]:
    """Loudness (dB) and onset density per bar: the two things an energy curve describes."""
    mono = audio.mean(axis=1) if audio.ndim == 2 else audio
    onset, _, rate = beat_tools.onset_envelope(mono, SR)
    loud, dens = [], []
    for start in bar_starts:
        a, b = int(start * SR), int((start + bar_len) * SR)
        seg = mono[a:b]
        loud.append(dsp.rms_db(seg) if seg.size else -90.0)
        fa, fb = int(start * rate), int((start + bar_len) * rate)
        dens.append(float(onset[fa:fb].sum()) if fb > fa else 0.0)
    return np.array(loud), np.array(dens)


def _corr(a: np.ndarray, b: np.ndarray) -> float:
    if a.size < 3 or np.std(a) < 1e-9 or np.std(b) < 1e-9:
        return 0.0
    return float(np.corrcoef(a, b)[0, 1])


def score_candidate(
    audio: np.ndarray,
    grid: dict,
    target: Callable[[float], float],
    requested_bpm: float | None = None,
) -> float:
    """Higher is better: how closely loudness and activity follow the requested energy curve."""
    bar_len = 60.0 / grid["bpm"] * grid["beatsPerBar"]
    starts = [d for d in grid["downbeats"] if d + bar_len <= grid["duration"] + 1e-6]
    if len(starts) < 3:
        return -1.0
    loud, dens = bar_energy(audio, starts, bar_len)
    want = np.array([target(s + bar_len / 2) for s in starts])
    score = 0.6 * _corr(loud, want) + 0.4 * _corr(dens, want)
    if requested_bpm:
        score -= min(0.3, abs(grid["bpm"] - requested_bpm) / requested_bpm)
    return float(score)


def fit_to_bars(audio: np.ndarray, grid: dict, duration: float) -> np.ndarray:
    """Cut or lengthen at bar lines so the music is exactly `duration` long, ending on a resolved note.

    Longer than needed: keep whole bars from the first downbeat, cut at the bar that fits, and fade
    the tail. Shorter: repeat a middle section (whole bars) with an equal power crossfade of half a
    beat so the join is musical rather than a click.
    """
    n_target = round(duration * SR)
    downs = grid["downbeats"]
    if not downs:
        raise AudioError("No bar lines were found in the generated music.", "no-beat")
    start = int(downs[0] * SR) if downs[0] < 1.0 else 0
    bar = round(60.0 / grid["bpm"] * grid["beatsPerBar"] * SR)
    body = audio[start:]
    cross = int(0.5 * 60.0 / grid["bpm"] * SR)
    if body.shape[0] >= n_target:
        bars = max(1, int(n_target // bar))
        keep = min(body.shape[0], bars * bar + bar)  # one extra bar rings out underneath the fade
        out = body[:keep]
        out = (
            out[:n_target]
            if out.shape[0] >= n_target
            else np.vstack([out, np.zeros((n_target - out.shape[0], 2), np.float32)])
        )
    else:
        out = body
        total_bars = body.shape[0] // bar
        lo, hi = max(1, total_bars // 4) * bar, max(2, (3 * total_bars) // 4) * bar
        loop = body[lo:hi] if hi - lo >= 2 * bar else body[bar : body.shape[0] - bar]
        fade = np.sin(np.linspace(0, np.pi / 2, cross)) ** 2
        while out.shape[0] < n_target + cross:
            join = out[-cross:] * (1 - fade)[:, None] + loop[:cross] * fade[:, None]
            out = np.vstack([out[:-cross], join, loop[cross:]])
        out = out[:n_target]
    return dsp.fade(out.astype(np.float32), SR, 0.02, min(1.2, 2 * 60.0 / grid["bpm"]))


class AceStepProvider(MusicProvider):
    """ACE-Step 1.5 text to music. Needs a CUDA or Apple MPS GPU and the `acestep` package."""

    name = "acestep"

    def __init__(
        self, generator: Callable[[str, float, int], np.ndarray] | None = None, candidates: int = 3
    ):
        self._generator = generator
        self.candidates = max(1, min(candidates, 4))

    def available(self) -> tuple[bool, str]:
        if self._generator is not None:
            return True, "custom generator"
        try:
            import torch
        except ImportError:
            return False, "PyTorch is not installed"
        if not (
            torch.cuda.is_available()
            or (getattr(torch.backends, "mps", None) and torch.backends.mps.is_available())
        ):
            return False, "no CUDA or Apple MPS GPU found"
        try:
            import acestep  # noqa: F401
        except ImportError:
            return False, "the acestep package is not installed (uv pip install ace-step)"
        return True, "GPU and acestep found"

    def _real_generator(self) -> Callable[[str, float, int], np.ndarray]:
        from acestep.pipeline_ace_step import ACEStepPipeline

        pipe = ACEStepPipeline(dtype="bfloat16", torch_compile=False)

        def generate(prompt: str, seconds: float, seed: int) -> np.ndarray:
            import tempfile
            from pathlib import Path

            from ..wavio import load_audio

            with tempfile.TemporaryDirectory() as tmp:
                out = Path(tmp) / "candidate.wav"
                pipe(
                    audio_duration=seconds,
                    prompt=prompt,
                    lyrics="[instrumental]",
                    infer_step=60,
                    guidance_scale=15.0,
                    scheduler_type="euler",
                    cfg_type="apg",
                    omega_scale=10.0,
                    manual_seeds=str(seed),
                    save_path=str(out),
                )
                return load_audio(out, SR, channels=2)

        return generate

    def generate(self, request: MusicRequest) -> MusicResult:
        ok, why = self.available()
        if not ok:
            raise AudioError(
                f"ACE-Step is not available: {why}.",
                "provider-unavailable",
                "Use the default procedural provider.",
            )
        generator = self._generator or self._real_generator()
        mood = MOODS.get(request.mood)
        bpm = request.bpm or (mood.bpm[1] if mood else 110)
        prompt = build_prompt(request, bpm)
        # ask for a little more than needed so there is room to cut at a bar line
        seconds = min(request.duration + 8.0, 240.0)
        target = energy_function(request.energy, request.duration)
        best: tuple[float, np.ndarray, dict] | None = None
        for k in range(self.candidates):
            audio = generator(prompt, seconds, request.seed + k)
            if audio.ndim == 1:
                audio = np.stack([audio, audio], axis=1)
            grid = beat_tools.detect(audio, SR, request.beats_per_bar, None)
            fitted = fit_to_bars(audio, grid, request.duration)
            fitted_grid = beat_tools.detect(fitted, SR, request.beats_per_bar, grid["bpm"])
            score = score_candidate(fitted, fitted_grid, target, request.bpm)
            if best is None or score > best[0]:
                best = (score, fitted, fitted_grid)
        assert best is not None
        score, audio, grid = best
        loud = dsp.integrated_lufs(audio, SR)
        audio = dsp.limit_peak(audio * np.float32(dsp.db_to_lin(-17.0 - loud)), -1.5, SR)
        grid = {
            **grid,
            "mood": request.mood,
            "provider": "acestep",
            "candidateScore": round(score, 3),
            "hits": [],
            "sections": [],
            "bars": [],
        }
        return MusicResult(audio, grid, None)


PROVIDERS = {"procedural": ProceduralProvider, "acestep": AceStepProvider}


def get_provider(name: str) -> MusicProvider:
    if name == "auto":
        ace = AceStepProvider()
        return ace if ace.available()[0] else ProceduralProvider()
    if name not in PROVIDERS:
        raise AudioError(
            f'Unknown music provider "{name}".',
            "unknown-provider",
            f"Use one of: auto, {', '.join(PROVIDERS)}.",
        )
    return PROVIDERS[name]()

"""Mix and master with an FFmpeg filter graph, then measure the result.

Voice goes through a speech chain (high pass, gentle compression, de-essing, presence EQ).
Music is ducked under the voice by a real sidechain (about 10 dB, 150 ms attack, 400 ms release).
Effects ride in their own bus, ducked a little. The sum is limited and normalized in two passes
to the platform target (default -14 LUFS integrated, -1 dBTP), and the finished file is measured
again so the report states what was actually delivered, not what was requested.
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import dsp
from .constants import LOUDNESS_TARGETS, SAMPLE_RATE
from .wavio import AudioError, load_audio

VOICE_TARGET_LUFS = -16.0
"""Where the voice stem is set before mixing (short term), so the music can sit under it."""


@dataclass
class MixRequest:
    out: Path
    voice: Path | None = None
    music: Path | None = None
    sfx: Path | None = None
    extra: list[tuple[Path, float]] = field(default_factory=list)
    duration: float | None = None
    target: str = "social"
    lufs: float | None = None
    true_peak: float | None = None
    music_level_db: float = -3.0
    """Music level under speech, relative to the voice, before ducking."""
    duck_db: float = 10.0
    duck_ratio: float | None = None
    sfx_level_db: float = 0.0
    voice_words: list[dict] | None = None
    #: the music as stems (drums, bass, harmony, lead, fx): ducked by role under the speech
    music_stems: dict[str, Path] | None = None
    #: moments the music must not be ducked at (drops, stings)
    keep_loud: list[float] = field(default_factory=list)


def run_ffmpeg(args: list[str], capture_stderr: bool = True) -> str:
    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-y", *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise AudioError(f"FFmpeg failed: {proc.stderr.strip()[-600:]}", "ffmpeg-failed")
    return proc.stderr


def measure(path: Path | str) -> dict[str, float]:
    """ITU-R BS.1770 / EBU R128 measurement of a finished file, with true peak."""
    err = run_ffmpeg(
        ["-i", str(path), "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]
    )
    tail = err[err.rfind("Summary:") :] if "Summary:" in err else err

    def grab(pattern: str) -> float:
        m = re.search(pattern, tail)
        if not m:
            raise AudioError("Could not read the loudness measurement.", "measure-failed")
        return float(m.group(1))

    return {
        "integratedLufs": grab(r"I:\s+(-?[\d.]+)\s+LUFS"),
        "loudnessRange": grab(r"LRA:\s+(-?[\d.]+)\s+LU"),
        "truePeakDb": grab(r"Peak:\s+(-?[\d.]+)\s+dBFS"),
    }


def _voice_chain() -> str:
    return (
        "highpass=f=85:p=2,"
        "equalizer=f=240:t=q:w=1.0:g=-1.5,"
        "acompressor=threshold=0.1:ratio=2.6:attack=12:release=140:makeup=1.6:knee=4,"
        "deesser=i=0.35:m=0.5:f=0.5:s=o,"
        "equalizer=f=3400:t=q:w=1.1:g=2.2,"
        "equalizer=f=9500:t=q:w=0.8:g=1.0,"
        # a subtle room: two early reflections, a few percent of the level, so the voice is
        # in a space and not in a vacuum
        "aecho=0.9:0.93:17|29:0.12|0.07"
    )


def _gain_for(path: Path, target_lufs: float, lo: float = -24.0, hi: float = 18.0) -> float:
    x = load_audio(path, SAMPLE_RATE)
    loud = dsp.integrated_lufs(x, SAMPLE_RATE)
    return float(np.clip(target_lufs - loud, lo, hi)) if loud > -69 else 0.0


def build_graph(
    req: MixRequest,
    voice_gain: float,
    music_gain: float,
    sfx_gain: float,
    duration: float,
    only: str | None = None,
) -> tuple[list[str], str]:
    inputs: list[str] = []
    labels: dict[str, str] = {}
    chains: list[str] = []
    idx = 0

    def add(path: Path, name: str):
        nonlocal idx
        inputs.extend(["-i", str(path)])
        labels[name] = f"[{idx}:a]"
        idx += 1

    if req.voice:
        add(req.voice, "voice")
    if req.music:
        add(req.music, "music")
    if req.sfx:
        add(req.sfx, "sfx")
    for i, (p, _) in enumerate(req.extra):
        add(p, f"extra{i}")
    fmt = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"
    pad = f"apad=whole_dur={duration:.4f},atrim=0:{duration:.4f}"
    # Both inputs of a sidechain filter get frames of the same size. With unequal frames FFmpeg 8
    # ends the output early (the music stops seconds before the end), so every signal that meets
    # a sidechain is cut into 1024 sample frames, and the result is trimmed back to the length.
    frames = "asetnsamples=n=1024:p=1"
    keep_length = f"atrim=0:{duration:.4f}"
    mix_inputs: list[str] = []

    def want(name: str) -> bool:
        # a single stem is built from only the branches it needs: the unused ones are never
        # created, because FFmpeg 8 can end a shared branch early when they are thrown away
        return only is None or only == name

    if req.voice:
        outs = ["[voice_mix]"] if want("voice") else []
        outs += ["[voice_sc_music]"] if req.music and want("music") else []
        outs += ["[voice_sc_sfx]"] if req.sfx and want("sfx") else []
        head = f"{labels['voice']}{fmt},{_voice_chain()},volume={voice_gain:.3f}dB,{pad},{frames}"
        if len(outs) == 1:
            chains.append(f"{head}{outs[0]}")
        elif outs:
            chains.append(f"{head},asplit={len(outs)}{''.join(outs)}")
        if want("voice"):
            mix_inputs.append("[voice_mix]")
    if req.music and want("music"):
        music = (
            f"{labels['music']}{fmt},volume={music_gain:.3f}dB,"
            f"equalizer=f=2800:t=q:w=0.9:g=-1.5,{pad}"
        )
        if req.voice:
            chains.append(f"{music},{frames}[music_raw]")
            # the voice envelope controls the music: ~duck_db of reduction while someone speaks
            threshold = 0.02
            ratio = req.duck_ratio or 4.0 + req.duck_db / 2
            chains.append(
                f"[music_raw][voice_sc_music]sidechaincompress=threshold={threshold}:ratio={ratio:.2f}:attack=150:release=400:"
                f"makeup=1:level_sc=1:mix=1,{keep_length}[music_mix]"
            )
        else:
            chains.append(f"{music}[music_mix]")
        mix_inputs.append("[music_mix]")
    if req.sfx and want("sfx"):
        sfx = f"{labels['sfx']}{fmt},volume={sfx_gain:.3f}dB,highpass=f=60,{pad}"
        if req.voice:
            chains.append(f"{sfx},{frames}[sfx_raw]")
            chains.append(
                "[sfx_raw][voice_sc_sfx]sidechaincompress=threshold=0.04:ratio=3:attack=40:release=250:"
                f"makeup=1,{keep_length}[sfx_mix]"
            )
            mix_inputs.append("[sfx_mix]")
        else:
            chains.append(f"{sfx}[sfx_mix]")
            mix_inputs.append("[sfx_mix]")
    for i, (_, db) in enumerate(req.extra if only is None else []):
        chains.append(f"{labels[f'extra{i}']}{fmt},volume={db:.3f}dB,{pad}[extra_mix{i}]")
        mix_inputs.append(f"[extra_mix{i}]")
    if not mix_inputs:
        raise AudioError("Nothing to mix: give a voice, music or sfx file.", "empty-mix")
    if only:
        # a single stem as the mix would hear it (ducked, EQed), for measuring the balance
        chains.append(f"[{only}_mix]{keep_length}[stem]")
        return inputs, ";".join(chains)
    chains.append(
        f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:normalize=0:dropout_transition=0,"
        f"alimiter=limit=0.95:attack=5:release=60:level=disabled,{keep_length}[premaster]"
    )
    return inputs, ";".join(chains)


def mix(req: MixRequest) -> dict:
    target = LOUDNESS_TARGETS.get(req.target)
    if target is None:
        raise AudioError(
            f'Unknown target "{req.target}".',
            "bad-target",
            f"Use one of: {', '.join(LOUDNESS_TARGETS)}.",
        )
    lufs = req.lufs if req.lufs is not None else target["lufs"]
    ceiling = req.true_peak if req.true_peak is not None else target["true_peak"]
    # the length of the film is the longest input unless told
    lengths = []
    for p in (req.voice, req.music, req.sfx):
        if p:
            lengths.append(load_audio(p, SAMPLE_RATE).shape[0] / SAMPLE_RATE)
    duration = req.duration or max(lengths)
    stem_report: dict = {}
    if req.music_stems and req.voice_words and req.voice:
        # speech aware ducking by role replaces most of the fixed sidechain
        from .duck import duck_stems

        loaded = {k: load_audio(p, SAMPLE_RATE) for k, p in req.music_stems.items()}
        ducked, stem_report = duck_stems(loaded, req.voice_words, req.keep_loud)
        ducked_path = req.out.with_suffix(".music-ducked.wav")
        from .wavio import write_wav

        write_wav(ducked_path, ducked, SAMPLE_RATE, 24)
        req.music = ducked_path
        req.duck_db = min(req.duck_db, 2.5)
        req.duck_ratio = 1.6

    voice_gain = _gain_for(req.voice, VOICE_TARGET_LUFS) if req.voice else 0.0
    music_gain = 0.0
    if req.music:
        # place the music at a known level under the voice (or at its own level with no voice)
        base = VOICE_TARGET_LUFS + req.music_level_db if req.voice else lufs - 1.0
        music_gain = _gain_for(req.music, base)
    sfx_gain = req.sfx_level_db
    ducking = _calibrate_duck(req, duration, voice_gain, music_gain, sfx_gain)
    inputs, graph = build_graph(req, voice_gain, music_gain, sfx_gain, duration)
    work = req.out.with_suffix(".premaster.wav")
    req.out.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        [
            *inputs,
            "-filter_complex",
            graph,
            "-map",
            "[premaster]",
            "-ar",
            "48000",
            "-c:a",
            "pcm_f32le",
            str(work),
        ]
    )

    # two pass loudness normalization, then verify and correct if the measurement disagrees
    attempt_target, attempt_tp = lufs, ceiling - 0.4
    passes = []
    final = None
    for _ in range(4):
        first = run_ffmpeg(
            [
                "-i",
                str(work),
                "-af",
                f"loudnorm=I={attempt_target}:TP={attempt_tp}:LRA=11:print_format=json",
                "-f",
                "null",
                "-",
            ]
        )
        m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", first, re.S)
        if not m:
            raise AudioError("Loudness analysis produced no result.", "loudnorm-failed")
        stats = json.loads(m.group(0))
        second_filter = (
            f"loudnorm=I={attempt_target}:TP={attempt_tp}:LRA=11:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}"
            f":measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:offset={stats['target_offset']}:linear=true:print_format=summary,"
            "aresample=48000:resampler=soxr"
        )
        tmp = req.out.with_suffix(".final.wav")
        run_ffmpeg(
            ["-i", str(work), "-af", second_filter, "-ar", "48000", "-c:a", "pcm_s24le", str(tmp)]
        )
        measured = measure(tmp)
        passes.append({"targetLufs": attempt_target, "targetTp": attempt_tp, **measured})
        ok = (
            abs(measured["integratedLufs"] - lufs) <= 0.5
            and measured["truePeakDb"] <= ceiling + 0.001
        )
        final = tmp
        if ok:
            break
        attempt_target += lufs - measured["integratedLufs"]
        if measured["truePeakDb"] > ceiling:
            attempt_tp -= measured["truePeakDb"] - ceiling + 0.2
    assert final is not None
    final.replace(req.out)
    work.unlink(missing_ok=True)
    result = measure(req.out)
    x = load_audio(req.out, SAMPLE_RATE)
    report = {
        "file": str(req.out),
        "seconds": round(x.shape[0] / SAMPLE_RATE, 3),
        "target": {"name": req.target, "lufs": lufs, "truePeakDb": ceiling},
        "measured": {
            "integratedLufs": round(result["integratedLufs"], 2),
            "truePeakDb": round(result["truePeakDb"], 2),
            "loudnessRange": round(result["loudnessRange"], 2),
            "samplePeakDb": round(float(dsp.lin_to_db(np.abs(x).max())), 2),
            "clippedSamples": int((np.abs(x) >= 0.99999).sum()),
        },
        "passes": passes,
        "gains": {
            "voiceDb": round(voice_gain, 2),
            "musicDb": round(music_gain, 2),
            "sfxDb": sfx_gain,
        },
        "pass": abs(result["integratedLufs"] - lufs) <= 1.0
        and result["truePeakDb"] <= ceiling + 0.001
        and int((np.abs(x) >= 0.99999).sum()) == 0,
    }
    report["balance"] = _balance(req, duration, voice_gain, music_gain, sfx_gain)
    report["ducking"] = ducking
    if stem_report:
        report["stemDucking"] = stem_report
        # kept: the critique measures masking on the music as the mix heard it
    return report


def _calibrate_duck(
    req: MixRequest, duration: float, voice_gain: float, music_gain: float, sfx_gain: float
) -> dict:
    """Pick the sidechain ratio that really ducks the music by `duck_db` (measured, not assumed)."""
    if not (req.voice and req.music and req.voice_words) or req.duck_ratio is not None:
        return {}
    ratio = 4.0 + req.duck_db / 2
    depth = None
    best: tuple[float, float, float] | None = None  # (distance from target, ratio, depth)
    for _ in range(6):
        req.duck_ratio = ratio
        depth = _balance(req, duration, voice_gain, music_gain, sfx_gain).get("musicDuckDb")
        if depth is None:
            break
        distance = abs(depth - req.duck_db)
        if best is None or distance < best[0]:
            best = (distance, ratio, depth)
        if distance <= 1.0:
            break
        if depth < 0.5:
            ratio = min(20.0, ratio * 1.8)
            continue
        over = depth / (1.0 - 1.0 / ratio)
        ratio = float(np.clip(1.0 / (1.0 - min(req.duck_db / over, 0.97)), 1.5, 20.0))
    if best is not None:
        # keep the closest try, not the last one: the search can overshoot on some machines
        _, ratio, depth = best
        req.duck_ratio = ratio
    return {"ratio": round(ratio, 2), "measuredDb": depth}


def _balance(
    req: MixRequest, duration: float, voice_gain: float, music_gain: float, sfx_gain: float
) -> dict:
    """Is the voice on top, and how far does the music duck while someone speaks?"""
    if not (req.voice and req.music and req.voice_words):
        return {}
    stems = {}
    for name in ("voice", "music"):
        inputs, graph = build_graph(req, voice_gain, music_gain, sfx_gain, duration, only=name)
        tmp = req.out.with_suffix(f".{name}.stem.wav")
        run_ffmpeg(
            [
                *inputs,
                "-filter_complex",
                graph,
                "-map",
                "[stem]",
                "-ar",
                "48000",
                "-c:a",
                "pcm_f32le",
                str(tmp),
            ]
        )
        stems[name] = load_audio(tmp, SAMPLE_RATE, channels=1)[:, 0]
        tmp.unlink(missing_ok=True)
    n = min(len(stems["voice"]), len(stems["music"]))
    speaking = np.zeros(n, dtype=bool)
    near = np.zeros(n, dtype=bool)
    for w in req.voice_words:
        a, b = int(w["start"] * SAMPLE_RATE), int(w["end"] * SAMPLE_RATE)
        speaking[a:b] = True
        near[max(0, a - int(0.6 * SAMPLE_RATE)) : b + int(0.6 * SAMPLE_RATE)] = True
    quiet = ~near
    out: dict = {
        "stemSeconds": round(n / SAMPLE_RATE, 2),
        "quietSeconds": round(float(quiet.sum()) / SAMPLE_RATE, 2),
    }
    if speaking.any():
        music_speaking = dsp.rms_db(stems["music"][:n][speaking])
        out["voiceToMusicDb"] = round(dsp.rms_db(stems["voice"][:n][speaking]) - music_speaking, 2)
        if quiet.sum() > SAMPLE_RATE:
            out["musicDuckDb"] = round(dsp.rms_db(stems["music"][:n][quiet]) - music_speaking, 2)
    return out

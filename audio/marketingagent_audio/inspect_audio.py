"""Pictures and numbers for judging audio without listening: spectrogram, waveform, loudness.

An agent cannot hear a mix, but it can read these. The spectrogram shows balance and clutter,
the waveform shows dynamics and clipping, and the loudness curve shows whether the voice sits
on top of the music at every moment.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np

from . import dsp
from .constants import SAMPLE_RATE
from .wavio import AudioError, load_audio


def _ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-nostdin", *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise AudioError(
            f"FFmpeg could not draw the picture: {proc.stderr.strip()[-300:]}", "ffmpeg-failed"
        )


def picture(
    audio_path: str | Path, out_png: str | Path, width: int = 1600, label: str | None = None
) -> Path:
    """One image: a log-frequency spectrogram above a stereo waveform."""
    out = Path(out_png)
    out.parent.mkdir(parents=True, exist_ok=True)
    src = str(audio_path)
    spec_png, wave_png = out.with_suffix(".spec.png"), out.with_suffix(".wave.png")
    _ffmpeg(
        [
            "-i",
            src,
            "-lavfi",
            f"aformat=channel_layouts=stereo,showspectrumpic=s={width}x460:legend=1:scale=log:fscale=log:color=intensity:drange=90:limit=0:stop=16000",
            "-frames:v",
            "1",
            str(spec_png),
        ]
    )
    size = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=width",
            "-of",
            "csv=p=0",
            str(spec_png),
        ],
        capture_output=True,
        text=True,
        check=False,
    ).stdout.strip()
    total_width = int(size.splitlines()[0]) if size else width
    _ffmpeg(
        [
            "-i",
            src,
            "-lavfi",
            f"aformat=channel_layouts=stereo,showwavespic=s={total_width}x220:split_channels=1:colors=0x5b8def|0xef8d5b",
            "-frames:v",
            "1",
            str(wave_png),
        ]
    )
    _ffmpeg(
        [
            "-i",
            str(spec_png),
            "-i",
            str(wave_png),
            "-filter_complex",
            "[0:v][1:v]vstack",
            "-frames:v",
            "1",
            str(out),
        ]
    )
    spec_png.unlink(missing_ok=True)
    wave_png.unlink(missing_ok=True)
    return out


def stats(audio_path: str | Path, sr: int = SAMPLE_RATE) -> dict[str, object]:
    x = load_audio(audio_path, sr)
    mono = x.mean(axis=1)
    peak = float(np.abs(x).max())
    clipped = int((np.abs(x) >= 0.9999).sum())
    _times, short = dsp.short_term_lufs(x, sr, hop=1.0)
    # spectral balance in five broad bands, as the share of energy
    spec = np.abs(np.fft.rfft(mono[: sr * 120] * np.hanning(min(mono.size, sr * 120)))) ** 2
    freqs = np.fft.rfftfreq(min(mono.size, sr * 120), 1 / sr)
    bands = {
        "sub(<60)": (20, 60),
        "low(60-250)": (60, 250),
        "mid(250-2k)": (250, 2000),
        "presence(2k-6k)": (2000, 6000),
        "air(6k-16k)": (6000, 16000),
    }
    total = float(spec[(freqs >= 20) & (freqs < 16000)].sum()) + 1e-12
    balance = {
        k: round(float(spec[(freqs >= lo) & (freqs < hi)].sum() / total), 4)
        for k, (lo, hi) in bands.items()
    }
    silent = float((np.abs(mono) < 10 ** (-60 / 20)).mean())
    return {
        "seconds": round(x.shape[0] / sr, 3),
        "integratedLufs": round(dsp.integrated_lufs(x, sr), 2),
        "truePeakDb": round(dsp.true_peak_db(x, sr), 2),
        "samplePeak": round(peak, 5),
        "clippedSamples": clipped,
        "silentFraction": round(silent, 4),
        "loudnessRangeDb": round(float(np.percentile(short, 95) - np.percentile(short, 10)), 2),
        "momentaryLufsPerSecond": [round(float(v), 1) for v in short[:: max(1, len(short) // 60)]],
        "spectralBalance": balance,
        "dcOffset": round(float(mono.mean()), 6),
    }

"""Reading and writing audio. WAV is written by hand, anything else is decoded by FFmpeg."""

from __future__ import annotations

import subprocess
import wave
from pathlib import Path

import numpy as np

from .constants import SAMPLE_RATE


class AudioError(Exception):
    """An audio problem with a message meant for the person running the command."""

    def __init__(self, message: str, code: str = "audio-error", fix: str | None = None):
        super().__init__(message)
        self.code = code
        self.fix = fix


def write_wav(path: str | Path, audio: np.ndarray, sr: int = SAMPLE_RATE, bits: int = 24) -> Path:
    """Write float audio in [-1, 1] as PCM. Shape is (n,) for mono or (n, channels)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.asarray(audio, dtype=np.float64)
    if data.ndim == 1:
        data = data[:, None]
    if not np.isfinite(data).all():
        raise AudioError("Audio contains NaN or infinite samples.", "bad-samples")
    data = np.clip(data, -1.0, 1.0)
    channels = data.shape[1]
    if bits == 16:
        pcm = np.round(data * 32767.0).astype("<i2").tobytes()
    elif bits == 24:
        ints = np.round(data * 8388607.0).astype("<i4")
        raw = ints.view(np.uint8).reshape(-1, 4)[:, :3]
        pcm = raw.tobytes()
    else:
        raise AudioError(f"Unsupported bit depth {bits}.", "bad-bits")
    tmp = path.with_suffix(path.suffix + ".part")
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(bits // 8)
        w.setframerate(sr)
        w.writeframes(pcm)
    tmp.replace(path)
    return path


def _read_pcm_wav(path: Path) -> tuple[np.ndarray, int] | None:
    try:
        with wave.open(str(path), "rb") as w:
            channels, width, sr, frames = (
                w.getnchannels(),
                w.getsampwidth(),
                w.getframerate(),
                w.getnframes(),
            )
            raw = w.readframes(frames)
    except (wave.Error, EOFError):
        return None
    if width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    elif width == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        ints = (b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8)) | (
            b[:, 2].astype(np.int8).astype(np.int32) << 16
        )
        data = ints.astype(np.float64) / 8388608.0
    elif width == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float64) / 2147483648.0
    else:
        return None
    return data.reshape(-1, channels).astype(np.float32), sr


def decode_with_ffmpeg(path: Path, sr: int, channels: int | None) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-f", "f32le", "-ar", str(sr)]
    if channels:
        cmd += ["-ac", str(channels)]
    cmd += ["-"]
    try:
        proc = subprocess.run(cmd, capture_output=True, check=False)
    except FileNotFoundError as err:
        raise AudioError(
            "FFmpeg is not installed, so this file cannot be decoded.",
            "ffmpeg-missing",
            "Install FFmpeg, then run marketingagent doctor.",
        ) from err
    if proc.returncode != 0 or not proc.stdout:
        detail = proc.stderr.decode("utf8", "replace").strip().splitlines()[-1:] or ["no output"]
        raise AudioError(f"Could not decode {path}: {detail[0]}", "decode-failed")
    n_ch = channels or 2
    out = np.frombuffer(proc.stdout, dtype="<f4")
    if not channels:
        # FFmpeg keeps the source channel count when -ac is absent, so probe it.
        n_ch = probe_channels(path)
    return out.reshape(-1, n_ch).astype(np.float32)


def probe_channels(path: Path) -> int:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=channels",
            "-of",
            "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    try:
        return int(proc.stdout.strip().splitlines()[0])
    except (ValueError, IndexError) as err:
        raise AudioError(f"{path} has no audio stream.", "no-audio") from err


def load_audio(path: str | Path, sr: int = SAMPLE_RATE, channels: int | None = None) -> np.ndarray:
    """Load any audio file as float32 at `sr`. Returns (n, channels); channels=1 mixes down."""
    p = Path(path)
    if not p.exists():
        raise AudioError(f"Audio file not found: {p}", "missing-file")
    if p.suffix.lower() == ".wav":
        fast = _read_pcm_wav(p)
        if fast is not None:
            data, file_sr = fast
            if file_sr == sr:
                return _channels(data, channels)
    return decode_with_ffmpeg(p, sr, channels)


def _channels(data: np.ndarray, channels: int | None) -> np.ndarray:
    if channels is None or data.shape[1] == channels:
        return data
    if channels == 1:
        return data.mean(axis=1, keepdims=True).astype(np.float32)
    if data.shape[1] == 1:
        return np.repeat(data, channels, axis=1)
    return data[:, :channels]


def load_mono(path: str | Path, sr: int = SAMPLE_RATE) -> np.ndarray:
    return load_audio(path, sr, channels=1)[:, 0]


def wav_info(path: str | Path) -> dict[str, float | int]:
    with wave.open(str(path), "rb") as w:
        return {
            "sampleRate": w.getframerate(),
            "channels": w.getnchannels(),
            "bits": w.getsampwidth() * 8,
            "seconds": w.getnframes() / w.getframerate(),
        }

"""Builds the bundled CC0 instrument sample pack from two public domain libraries.

Run by maintainers only (users never need it). It reads files from local clones of
  sgossner/VCSL     (Versilian Community Sample Library, CC0 1.0)
  sgossner/VSCO-2-CE (Versilian Studios Chamber Orchestra 2 Community Edition, CC0 1.0)
trims and converts each chosen sample to mono 44.1 kHz FLAC, checks the pitch in the file name
against the audio, and writes marketingagent_audio/samples/manifest.json.

    uv run python tools/build_samples.py --vcsl ~/sgossner/vcsl --vsco ~/sgossner/vsco-2-ce
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "marketingagent_audio" / "samples"
NOTE_RE = re.compile(r"(?<![A-Za-z])([A-G]#?)(-?\d)(?!\d)")
SEMITONE = {
    "C": 0,
    "C#": 1,
    "D": 2,
    "D#": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "G": 7,
    "G#": 8,
    "A": 9,
    "A#": 10,
    "B": 11,
}
LIBS = {
    "vcsl": {"repo": "https://github.com/sgossner/VCSL", "license": "CC0-1.0"},
    "vsco": {"repo": "https://github.com/sgossner/VSCO-2-CE", "license": "CC0-1.0"},
}

# name -> (library, folder, filename regex, seconds, pitched, max files per pitch)
PITCHED = {
    "piano": (
        "vcsl",
        "Chordophones/Zithers/Grand Piano, Steinway B/NoSus",
        r"NoSus_Close_([CDEFGAB]#?[2-6])_vl3_rr1",
        6.0,
    ),
    "harp": (
        "vcsl",
        "Chordophones/Composite Chordophones/Concert Harp",
        r"KSHarp_([A-G]#?\d)_mf1",
        5.0,
    ),
    "kalimba": (
        "vcsl",
        "Idiophones/Plucked Idiophones/Kalimba, Tanzania",
        r"Main_([A-G]#?\d)_k\d+(?:alt)?_50_100_rr2",
        3.0,
    ),
    "marimba": (
        "vcsl",
        "Idiophones/Struck Idiophones/Marimba",
        r"Outrigger_([A-G]#?\d)_med_01",
        2.5,
    ),
    "glockenspiel": (
        "vcsl",
        "Idiophones/Struck Idiophones/Glockenspiel",
        r"glock_medium_([A-G]#?\d)_01",
        3.0,
    ),
    "vibraphone": (
        "vcsl",
        "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets",
        r"Vibes_soft_([A-G]#?\d)_v2_rr1_Main",
        4.0,
    ),
    "chimes": (
        "vcsl",
        "Idiophones/Struck Idiophones/Tubular Bells 1",
        r"chimes_([A-G]#?\d)_(?:ff|f|fff)_rr\d",
        5.0,
    ),
    "cello": ("vsco", "Strings/Cello Section/susvib", r"susvib_([A-G]#?\d)_v1_1", 6.5),
    "viola": ("vsco", "Strings/Viola Section/susvib", r"ViolaEns_susvib_([A-G]#?\d)_v1_1", 6.5),
    "violin": ("vsco", "Strings/Violin Section/susVib", r"([A-G]#?\d)_v1", 6.5),
    "bass-pizz": ("vsco", "Strings/Solo Contrabass/Pizz", r"Pizz_([A-G]#?\d)_v1_rr1", 2.0),
    "cello-pizz": ("vsco", "Strings/Cello Section/pizzT", r"pizzT_([A-G]#?\d)_v2_RR1", 1.5),
    "violin-pizz": ("vsco", "Strings/Violin Section/Pizz", r"Pizz_([A-G]#?\d)_v2_rr1", 1.2),
}
SHIFT_OVERRIDE = {"chimes": 1}
ONE_SHOTS = {
    "clap": ("vcsl", "Idiophones/Struck Idiophones/Claps", r"^Clap_rr\d", 0.9),
    "shaker": (
        "vcsl",
        "Idiophones/Struck Idiophones/Shaker, Small",
        r"Mid_ShakerDouble_(?:Up|Down)_rr1|Mid_Shaker_Slap_rr1",
        0.5,
    ),
    "cajon": ("vcsl", "Idiophones/Struck Idiophones/Cajon", r"hit[123]_(?:mp|f)_rr1", 0.9),
    "tambourine": ("vcsl", "Idiophones/Struck Idiophones/Tambourine 2", r"Hit_v\d_rr\d", 0.9),
    "cymbal": (
        "vcsl",
        "Idiophones/Struck Idiophones/Suspended Cymbal 1",
        r"susCymb1_hit_(?:f1|mp1|stick_mp1)",
        4.0,
    ),
    "cymbal-swell": (
        "vcsl",
        "Idiophones/Struck Idiophones/Suspended Cymbal 1",
        r"cresc_(?:4s|7\.5s)",
        8.0,
    ),
}


def midi_of(name: str) -> int:
    m = NOTE_RE.search(name)
    if not m:
        raise ValueError(name)
    return SEMITONE[m.group(1)] + 12 * (int(m.group(2)) + 1)


def estimate_midi(samples: np.ndarray, sr: int) -> float | None:
    seg = samples[int(0.05 * sr) : int(0.65 * sr)]
    if seg.size < 4096:
        return None
    seg = seg * np.hanning(seg.size)
    spec = np.abs(np.fft.rfft(seg, 1 << 17))
    freqs = np.fft.rfftfreq(1 << 17, 1 / sr)
    band = (freqs > 25) & (freqs < 4200)
    if not band.any():
        return None
    # harmonic product spectrum, which is robust for piano and strings
    hps = spec.copy()
    for k in (2, 3):
        hps[: len(hps) // k] *= spec[::k][: len(hps) // k]
    hps[~band] = 0
    f0 = freqs[int(np.argmax(hps))]
    return 69 + 12 * np.log2(f0 / 440.0) if f0 > 0 else None


def convert(src: Path, dst: Path, seconds: float, fade: float) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-i",
        str(src),
        "-t",
        f"{seconds}",
        "-ac",
        "1",
        "-ar",
        "44100",
        "-af",
        f"afade=t=out:st={max(seconds - fade, 0.01)}:d={fade}",
        "-c:a",
        "flac",
        "-compression_level",
        "12",
        "-sample_fmt",
        "s16",
        str(dst),
    ]
    subprocess.run(cmd, check=True)


def load_flac(path: Path) -> np.ndarray:
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", "44100", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(out, dtype="<f4")


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-c", "gc.auto=0", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vcsl", required=True, type=Path)
    ap.add_argument("--vsco", required=True, type=Path)
    args = ap.parse_args()
    repos = {"vcsl": args.vcsl, "vsco": args.vsco}
    commits = {k: git(p, "rev-parse", "HEAD").strip() for k, p in repos.items()}
    listings = {
        k: git(p, "ls-tree", "-r", "--name-only", "HEAD").splitlines() for k, p in repos.items()
    }
    manifest: dict[str, object] = {
        "libraries": {k: {**LIBS[k], "commit": commits[k]} for k in LIBS},
        "instruments": {},
    }
    todo: list[tuple[str, str, str, float, str, bool]] = []
    for name, (lib, folder, rx, seconds) in {**PITCHED, **ONE_SHOTS}.items():
        pat = re.compile(rx)
        files = [
            f
            for f in listings[lib]
            if f.startswith(folder + "/") and f.endswith(".wav") and pat.search(Path(f).stem)
        ]
        if not files:
            print(f"!! no files for {name}", file=sys.stderr)
            continue
        by_pitch: dict[object, str] = {}
        for f in sorted(files):
            key: object = midi_of(Path(f).stem) if name in PITCHED else Path(f).stem
            by_pitch.setdefault(key, f)
        for f in by_pitch.values():
            todo.append((name, lib, f, seconds, folder, name in PITCHED))
    # fetch every needed blob in one batch per library
    for lib, repo in repos.items():
        paths = [item[2] for item in todo if item[1] == lib]
        if paths:
            git(repo, "restore", "--source=HEAD", "--worktree", "--", *paths)
    total = 0
    for name, lib, f, seconds, _folder, pitched in todo:
        src = repos[lib] / f
        stem = re.sub(r"[^A-Za-z0-9#._-]+", "_", Path(f).stem)
        sha = hashlib.sha256(src.read_bytes()).hexdigest()
        dst = OUT / name / f"{stem}.flac"
        fade = min(0.35, seconds / 4)
        convert(src, dst, seconds, fade)
        entry: dict[str, object] = {
            "file": f"{name}/{dst.name}",
            "source": f,
            "library": lib,
            "sourceSha256": sha,
            "bytes": dst.stat().st_size,
        }
        if pitched:
            named = midi_of(Path(f).stem)
            est = estimate_midi(load_flac(dst), 44100)
            entry["named"] = named
            entry["estimated"] = None if est is None else round(float(est), 2)
        manifest["instruments"].setdefault(name, []).append(entry)  # type: ignore[union-attr]
        total += dst.stat().st_size
    for name, items in manifest["instruments"].items():  # type: ignore[union-attr]
        if name in PITCHED:
            # Libraries disagree about which octave is "C4". The shift is the same for a whole
            # instrument, so take the most common measured shift and apply it to every sample.
            shifts = [
                round((e["estimated"] - e["named"]) / 12)
                for e in items
                if e["estimated"] is not None
            ]
            shift = max(set(shifts), key=shifts.count)
            # Tubular bells are inharmonic, so a measured pitch is meaningless. Their strike tone
            # sounds an octave above the file name, as on a real set of chimes.
            shift = SHIFT_OVERRIDE.get(name, shift)
            for e in items:
                e["root"] = e["named"] + 12 * shift
                off = (e["estimated"] - e["root"]) if e["estimated"] is not None else 0.0
                e["cents"] = round(float(off) * 100.0, 1)
                if abs(off) > 0.6:
                    print(
                        f"check: {e['file']} measured {e['estimated']} vs root {e['root']}",
                        file=sys.stderr,
                    )
                del e["named"], e["estimated"]
        items.sort(key=lambda e: (e.get("root", 0), e["file"]))
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", "utf8")
    print(
        f"wrote {sum(len(v) for v in manifest['instruments'].values())} samples, {total / 1e6:.1f} MB"
    )  # type: ignore[union-attr]
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

import subprocess

import numpy as np
from conftest import needs_ffmpeg

from marketingagent_audio import mix as mix_mod
from marketingagent_audio.constants import SAMPLE_RATE as SR
from marketingagent_audio.wavio import load_audio, write_wav
from test_sfx_mix import bursts


def _len(path):
    return round(load_audio(path, SR, channels=1).shape[0] / SR, 3)


@needs_ffmpeg
def test_zz_diag(tmp_path):
    out = []
    out.append(
        subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout.splitlines()[
            0
        ]
    )
    spots = [(0.5, 3.0), (4.0, 7.0), (9.0, 11.5)]
    voice = write_wav(tmp_path / "voice.wav", bursts(14, spots, 200, 0.3), SR)
    rng = np.random.default_rng(1)
    bed = (
        0.2 * np.sin(2 * np.pi * 110 * np.arange(14 * SR) / SR)
        + 0.05 * rng.standard_normal(14 * SR)
    ).astype(np.float32)
    music = write_wav(tmp_path / "music.wav", np.stack([bed, bed], axis=1), SR)
    req = mix_mod.MixRequest(
        out=tmp_path / "mix.wav",
        voice=voice,
        music=music,
        duration=14.0,
        voice_words=[{"start": a, "end": b} for a, b in spots],
    )
    for only in ("voice", "music"):
        inputs, graph = mix_mod.build_graph(req, 0.0, 0.0, 0.0, 14.0, only=only)
        out.append(f"[{only}] graph={graph}")
        variants = {
            "plain": [],
            "threads1": ["-filter_complex_threads", "1"],
            "t14": ["-t", "14"],
            "vsync": ["-fflags", "+genpts"],
        }
        for name, extra in variants.items():
            tmp = tmp_path / f"{only}-{name}.wav"
            pre = (
                [e for e in extra if e in ("-filter_complex_threads", "1")]
                if name == "threads1"
                else []
            )
            post = ["-t", "14"] if name == "t14" else []
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-hide_banner",
                    "-y",
                    *pre,
                    *inputs,
                    "-filter_complex",
                    graph,
                    "-map",
                    "[stem]",
                    *post,
                    "-ar",
                    "48000",
                    "-c:a",
                    "pcm_f32le",
                    str(tmp),
                ],
                capture_output=True,
                text=True,
            )
            out.append(
                f"[{only}/{name}] rc={proc.returncode} len={_len(tmp) if tmp.exists() else None} stderr={proc.stderr.strip()[-300:]!r}"
            )
    # same graph but every unused branch goes to a real output instead of anullsink
    raise AssertionError("\n".join(out))

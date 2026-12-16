import subprocess

import numpy as np
from conftest import needs_ffmpeg

from marketingagent_audio import mix as mix_mod
from marketingagent_audio.constants import SAMPLE_RATE as SR
from marketingagent_audio.wavio import load_audio, write_wav
from test_sfx_mix import bursts

FMT = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"
PAD = "apad=whole_dur=14.0000,atrim=0:14.0000"
SC = "sidechaincompress=threshold=0.02:ratio=9:attack=150:release=400:makeup=1:level_sc=1:mix=1"


def _len(path):
    return round(load_audio(path, SR, channels=1).shape[0] / SR, 2)


def graphs(voice_chain):
    v = f"[0:a]{FMT},{voice_chain},{PAD}"
    m = f"[1:a]{FMT},volume=0dB,equalizer=f=2800:t=q:w=0.9:g=-1.5,{PAD}"
    return {
        "v0-current": f"{v}[s];{m}[r];[r][s]{SC}[stem]",
        "v1-nsamples": f"{v},asetnsamples=n=1024:p=1[s];{m},asetnsamples=n=1024:p=1[r];[r][s]{SC}[stem]",
        "v2-pad-after": f"{v}[s];{m}[r];[r][s]{SC},{PAD}[stem]",
        "v3-sc-first-input-swapped-pad": f"{v}[s];{m}[r];[r][s]{SC},apad=whole_dur=14,atrim=0:14[stem]",
        "v4-aresample": f"{v},aresample=async=1[s];{m},aresample=async=1[r];[r][s]{SC}[stem]",
        "v5-no-voice-fx": f"[0:a]{FMT},{PAD}[s];{m}[r];[r][s]{SC}[stem]",
        "v6-music-only-sc-const": f"aevalsrc=0.1:d=14:s=48000:c=stereo[s];{m}[r];[r][s]{SC}[stem]",
        "v7-compand-free": f"{v}[s];{m}[r];[r][s]{SC.replace(':mix=1', '')}[stem]",
    }


@needs_ffmpeg
def test_zz_diag(tmp_path):
    out = [subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout.splitlines()[0]]
    spots = [(0.5, 3.0), (4.0, 7.0), (9.0, 11.5)]
    voice = write_wav(tmp_path / "voice.wav", bursts(14, spots, 200, 0.3), SR)
    rng = np.random.default_rng(1)
    bed = (0.2 * np.sin(2 * np.pi * 110 * np.arange(14 * SR) / SR) + 0.05 * rng.standard_normal(14 * SR)).astype(np.float32)
    music = write_wav(tmp_path / "music.wav", np.stack([bed, bed], axis=1), SR)
    for name, graph in graphs(mix_mod._voice_chain()).items():
        lens = []
        for i in range(5):
            tmp = tmp_path / f"{name}-{i}.wav"
            proc = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-y", "-i", str(voice), "-i", str(music),
                                   "-filter_complex", graph, "-map", "[stem]", "-ar", "48000", "-c:a", "pcm_f32le", str(tmp)],
                                  capture_output=True, text=True)
            lens.append(_len(tmp) if tmp.exists() else f"rc{proc.returncode}:{proc.stderr.strip()[-120:]}")
        out.append(f"RESULT {name}: {lens}")
    raise AssertionError("\n".join(out))

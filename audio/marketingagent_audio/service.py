"""The commands behind the CLI. Each takes a plain dict (a request) and returns a plain dict."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from . import analysis, inspect_audio, models, verify
from . import captions as captions_mod
from . import mix as mix_mod
from .constants import SAMPLE_RATE
from .music import beats as beat_tools
from .music import samples as sample_tools
from .music.compose import MusicRequest
from .music.moods import MOODS
from .music.provider import ProceduralProvider, get_provider
from .sfx import auto as sfx_auto
from .sfx import place as sfx_place
from .sfx import synth as sfx_synth
from .speech import transcript
from .speech.whisper import SR as WHISPER_RATE
from .speech.whisper import Whisper
from .voice.base import VoiceProvider
from .voice.catalog import CATALOG, DEFAULT_VOICE
from .voice.g2p import load_lexicon
from .voice.synth import VoiceLineSpec, build_voice_track
from .wavio import AudioError, load_mono, write_wav


def _need(req: dict, key: str):
    if key not in req:
        raise AudioError(f'The request needs "{key}".', "bad-request")
    return req[key]


def voice_provider(name: str) -> VoiceProvider:
    if name == "kokoro":
        from .voice.kokoro import KokoroProvider

        models.require(models.KOKORO_MODEL)
        models.require(models.KOKORO_VOICES)
        return KokoroProvider()
    if name == "chatterbox":
        from .voice.chatterbox import ChatterboxProvider

        return ChatterboxProvider()
    if name == "mock":
        from .voice.mock import MockProvider

        return MockProvider()
    raise AudioError(
        f'Unknown voice provider "{name}".',
        "unknown-provider",
        "Use kokoro, chatterbox, recorded or mock.",
    )


def recorded_provider(lines: list[VoiceLineSpec], directory: Path) -> VoiceProvider:
    from .voice.recorded import RecordedProvider, find_recording
    from .voice.synth import split_directives

    files: dict[str, Path] = {}
    missing: list[str] = []
    for spec in lines:
        found = find_recording(directory, spec.id)
        if found is None:
            missing.append(spec.id)
        else:
            files[split_directives(spec.text)[0]] = found
    if missing:
        raise AudioError(
            f"No recording for: {', '.join(missing)}.",
            "missing-recording",
            f"Put one audio file per line in {directory}, named after the line id "
            "(for example montage.mp3).",
        )
    return RecordedProvider(files)


def run_voice(req: dict) -> dict:
    if req.get("list"):
        return {
            "default": DEFAULT_VOICE,
            "voices": [
                {
                    "id": v.id,
                    "name": v.name,
                    "accent": v.accent,
                    "gender": v.gender,
                    "character": v.character,
                    "grade": v.grade,
                    "goodFor": list(v.good_for),
                    "provider": v.provider,
                }
                for v in CATALOG
            ],
        }
    provider_name = req.get("provider", "kokoro")
    lines = [
        VoiceLineSpec(
            id=str(_need(item, "id")),
            text=str(_need(item, "text")),
            voice=item.get("voice"),
            speed=item.get("speed"),
            pause_after=item.get("pauseAfter"),
            at=item.get("at"),
            emotion=item.get("emotion"),
        )
        for item in _need(req, "lines")
    ]
    out_dir = Path(req.get("outDir", "audio"))
    if provider_name == "recorded":
        provider = recorded_provider(lines, Path(req.get("recordedDir", out_dir / "recorded")))
    else:
        provider = voice_provider(provider_name)
    build = build_voice_track(
        provider,
        lines,
        out_dir,
        Path(req.get("cacheDir", out_dir / ".cache" / "voice")),
        default_voice=req.get("voice", DEFAULT_VOICE),
        default_speed=float(req.get("speed", 1.0)),
        gap=float(req.get("gap", 0.35)),
        lead_in=float(req.get("leadIn", 0.3)),
        lexicon=load_lexicon(req.get("lexicon")),
    )
    words_path = out_dir / "voice.words.json"
    words_path.write_text(
        json.dumps(
            {
                "version": 2,
                "words": build.words,
                "lines": build.lines,
                "phonemes": build.phonemes,
            },
            indent=1,
            ensure_ascii=False,
        )
        + "\n",
        "utf8",
    )
    return {
        "provider": provider.name,
        "wav": str(out_dir / "voice.wav"),
        "words": str(words_path),
        "wordCount": len(build.words),
        "duration": round(build.duration, 3),
        "lines": build.lines,
        "unknownWords": build.unknown,
        "skippedSymbols": build.skipped,
    }


def run_lexicon(req: dict) -> dict:
    """List, add or check pronunciations. `check` explains every word of the script lines."""
    path = Path(req.get("lexicon", "audio/lexicon.json"))
    entries: dict = json.loads(path.read_text("utf8")) if path.exists() else {}
    action = req.get("action", "list")
    if action == "add":
        word = str(_need(req, "word"))
        if req.get("ipa"):
            entries[word] = {"ipa": str(req["ipa"])}
        elif req.get("say"):
            entries[word] = {"say": str(req["say"])}
        else:
            raise AudioError('Give --say "respelling" or --ipa "phonemes".', "bad-request")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + "\n", "utf8")
        # validate by loading it the way the voice step will
        load_lexicon(path)
    if action == "remove":
        entries.pop(str(_need(req, "word")), None)
        path.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + "\n", "utf8")
    result: dict = {"lexicon": str(path), "entries": entries}
    if action == "check" or req.get("lines"):
        from .voice.g2p import Phonemizer

        pz = Phonemizer(load_lexicon(path if path.exists() else None))
        seen: set[str] = set()
        words = []
        for line in req.get("lines", []):
            for raw in str(line).replace("*", "").split():
                key = raw.strip('.,;:!?"()').lower()
                if key and key not in seen and any(ch.isalpha() for ch in key):
                    seen.add(key)
                    words.append(pz.explain(key))
        result["words"] = words
        result["needCheck"] = [
            w["word"]
            for w in words
            if w["source"] in ("letter rules",) or w["source"].startswith("built")
        ]
    return result


def run_captions(req: dict) -> dict:
    source = _need(req, "words")
    items = (
        json.loads(Path(source).read_text("utf8"))["words"] if isinstance(source, str) else source
    )
    words = captions_mod.words_from_json(items)
    out_dir = Path(req.get("outDir", "audio/captions"))
    result = {}
    for aspect in req.get("aspects", ["16:9", "9:16"]):
        data = captions_mod.make_captions(words, aspect)
        stem = "captions" if aspect == "16:9" else f"captions.{aspect.replace(':', 'x')}"
        files = captions_mod.write_all(data, out_dir, stem)
        result[aspect] = {"files": files, "cues": len(data["cues"]), "warnings": data["warnings"]}
    return {"aspects": result}


def run_music(req: dict) -> dict:
    if req.get("list"):
        return {
            "moods": [
                {
                    "id": m.name,
                    "label": m.label,
                    "bpm": list(m.bpm),
                    "keys": list(m.keys),
                    "description": m.description,
                }
                for m in MOODS.values()
            ],
            "instruments": sample_tools.instruments(),
        }
    request = MusicRequest(
        mood=str(_need(req, "mood")),
        duration=float(_need(req, "duration")),
        bpm=req.get("bpm"),
        key=req.get("key"),
        energy=req.get("energy"),
        hits={k: float(v) for k, v in (req.get("hits") or {}).items()},
        seed=int(req.get("seed", 1)),
        beats_per_bar=int(req.get("beatsPerBar", 4)),
        stems=bool(req.get("stems", False)),
        cues=list(req.get("cues") or []),
        cuts=[float(c) for c in req.get("cuts") or []],
        speech_words=[float(w) for w in req.get("speechWords") or []],
        arrange=bool(req.get("arrange", True)),
        legacy=bool(req.get("legacy", False)),
        fps=float(req.get("fps", 30.0)),
    )
    name = req.get("provider", "auto")
    provider = get_provider(name)
    used, fallback = provider.name, None
    try:
        result = provider.generate(request)
    except AudioError as err:
        if name == "acestep" or provider.name == "procedural":
            raise
        fallback = str(err)
        result = ProceduralProvider().generate(request)
        used = "procedural"
    out = Path(req.get("out", "audio/music.wav"))
    write_wav(out, result.audio, SAMPLE_RATE, 24)
    grid_path = out.with_suffix(".grid.json")
    grid_path.write_text(json.dumps(result.grid, indent=1) + "\n", "utf8")
    stems = {}
    if result.stems:
        for k, v in result.stems.items():
            stems[k] = str(write_wav(out.with_suffix(f".{k}.wav"), v, SAMPLE_RATE, 24))
    return {
        "provider": used,
        "fallbackReason": fallback,
        "wav": str(out),
        "grid": str(grid_path),
        "bpm": result.grid["bpm"],
        "key": result.grid["key"],
        "bars": len(result.grid.get("bars", [])),
        "sections": result.grid.get("sections", []),
        "hits": result.grid.get("hits", []),
        "cues": result.grid.get("cues", []),
        "stems": stems,
        "seconds": round(result.audio.shape[0] / SAMPLE_RATE, 3),
    }


def run_beats(req: dict) -> dict:
    return beat_tools.detect(
        _need(req, "file"), SAMPLE_RATE, int(req.get("beatsPerBar", 4)), req.get("bpmHint")
    )


def run_sfx(req: dict) -> dict:
    if req.get("list"):
        return {"sounds": sorted(sfx_synth.CATALOG)}
    if "sound" in req:
        audio = sfx_synth.make(
            str(req["sound"]), int(req.get("seed", 1)), **(req.get("params") or {})
        )
        out = Path(req.get("out", f"audio/sfx-{req['sound']}.wav"))
        write_wav(out, audio, SAMPLE_RATE, 24)
        return {"wav": str(out), "seconds": round(audio.shape[0] / SAMPLE_RATE, 3)}
    duration = float(_need(req, "duration"))
    windows = [(float(a), float(b)) for a, b in req.get("voiceWindows", [])]
    out = Path(req.get("out", "audio/sfx.wav"))
    if req.get("mode") == "auto":
        return _run_sfx_auto(req, duration, windows, out)
    events = sfx_place.parse_events(_need(req, "events"))
    placements, dropped = sfx_place.plan_placements(
        events,
        duration,
        windows,
        req.get("density", "normal"),
        int(req.get("seed", 1)),
        req.get("palette", "clean"),
    )
    audio = sfx_place.render_placements(placements, duration)
    write_wav(out, audio, SAMPLE_RATE, 24)
    return {
        "wav": str(out),
        "placed": [
            {"t": round(p.t, 3), "sound": p.sound, "gainDb": p.gain_db, "ref": p.ref}
            for p in placements
        ],
        "dropped": dropped,
        "events": len(events),
        "soundsPerSecond": round(len(placements) / duration, 3),
    }


def _run_sfx_auto(
    req: dict, duration: float, windows: list[tuple[float, float]], out: Path
) -> dict:
    spots = sfx_auto.parse_spots(_need(req, "events"))
    material = str(req.get("material", "glass"))
    placements, dropped = sfx_auto.plan_auto(
        spots,
        duration,
        windows,
        req.get("density", "normal"),
        int(req.get("seed", 1)),
        material,
        req.get("overrides"),
        req.get("extra"),
    )
    dry, wet = sfx_auto.render(
        placements,
        duration,
        str(req.get("key", "C major")),
        room=req.get("room"),
        room_send=req.get("roomSend"),
    )
    audio = dry + wet
    write_wav(out, audio, SAMPLE_RATE, 24)
    write_wav(out.with_suffix(".dry.wav"), dry, SAMPLE_RATE, 24)
    plan = {
        "version": 1,
        "material": material,
        "duration": duration,
        "placed": [
            {
                "ref": p.ref,
                "kind": p.kind,
                "sound": p.sound,
                "role": p.role,
                "eventT": round(p.event_t, 4),
                "t": round(p.t, 4),
                "peakT": round(p.peak_t, 4),
                "syncMs": p.sync_ms,
                "gainDb": p.gain_db,
                "pan": p.pan,
                "send": p.send,
                "clipSeconds": round(p.clip_seconds, 3),
            }
            for p in sorted(placements, key=lambda q: q.event_t)
        ],
        "dropped": dropped,
    }
    plan_path = out.with_suffix(".plan.json")
    plan_path.write_text(json.dumps(plan, indent=1) + "\n", "utf8")
    worst = max((abs(p.sync_ms) for p in placements), default=0.0)
    return {
        "wav": str(out),
        "plan": str(plan_path),
        "placed": [
            {"t": round(p.event_t, 3), "sound": p.sound, "gainDb": p.gain_db, "ref": p.ref}
            for p in sorted(placements, key=lambda q: q.event_t)
        ],
        "dropped": dropped,
        "events": len(spots),
        "soundsPerSecond": round(len(placements) / duration, 3),
        "worstSyncMs": round(worst, 3),
        "material": material,
    }


def run_mix(req: dict) -> dict:
    words = req.get("voiceWords")
    if isinstance(words, str):
        words = json.loads(Path(words).read_text("utf8"))["words"]
    mix_req = mix_mod.MixRequest(
        out=Path(_need(req, "out")),
        voice=Path(req["voice"]) if req.get("voice") else None,
        music=Path(req["music"]) if req.get("music") else None,
        sfx=Path(req["sfx"]) if req.get("sfx") else None,
        duration=req.get("duration"),
        target=req.get("target", "social"),
        lufs=req.get("lufs"),
        true_peak=req.get("truePeak"),
        music_level_db=float(req.get("musicLevelDb", -3.0)),
        duck_db=float(req.get("duckDb", 10.0)),
        sfx_level_db=float(req.get("sfxLevelDb", 0.0)),
        voice_words=words,
        music_stems={k: Path(v) for k, v in (req.get("musicStems") or {}).items()} or None,
        keep_loud=[float(t) for t in req.get("keepLoud", [])],
    )
    return mix_mod.mix(mix_req)


def run_verify(req: dict) -> dict:
    words = _need(req, "words")
    if isinstance(words, str):
        words = json.loads(Path(words).read_text("utf8"))["words"]
    return verify.verify_sync(_need(req, "mix"), words, req.get("stem"), req.get("lexicon"))


def run_analyze(req: dict) -> dict:
    return analysis.analyze(req)


def run_inspect(req: dict) -> dict:
    file = _need(req, "file")
    out = Path(req.get("out", Path(file).with_suffix(".inspect.png")))
    inspect_audio.picture(file, out)
    return {"image": str(out), **inspect_audio.stats(file)}


def run_transcribe(req: dict) -> dict:
    """What a recording says and when, written as a transcript the editor reads."""
    source = Path(_need(req, "file"))
    fix = "marketingagent doctor --install-models --speech"
    paths = [models.require(m, fix) for m in models.REQUIRED_FOR_SPEECH]
    model = Whisper(*paths)

    def progress(done: int, total: int) -> None:
        sys.stderr.write(
            json.dumps({"type": "progress", "stage": "transcribe", "done": done, "total": total})
            + "\n"
        )
        sys.stderr.flush()

    audio = load_mono(source, WHISPER_RATE)
    lexicon = load_lexicon(req.get("lexicon"))
    result = transcript.build(audio, model.transcribe, lexicon, progress)
    result["source"] = str(source.resolve())
    result["model"] = "whisper base.en"
    out = req.get("out")
    if out:
        target = Path(out)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n", "utf8")
        result["out"] = str(target)
    return result


def run_doctor(req: dict) -> dict:
    installed = None
    if req.get("installModels"):
        installed = models.install()
        if req.get("speech"):
            installed += models.install_archive(models.WHISPER_ARCHIVE)
    status = models.status(verify=bool(req.get("verify")))
    speech = models.status(bool(req.get("verify")), models.REQUIRED_FOR_SPEECH)
    ace_ok, ace_why = get_provider("acestep").available()
    try:
        from .voice.chatterbox import gpu_device

        gpu = gpu_device()
    except Exception:
        gpu = None
    voice_ready = all(m["installed"] for m in status)
    return {
        "models": status,
        "speechModels": speech,
        "installed": installed,
        "capabilities": {
            "voice": voice_ready,
            "transcribe": all(m["installed"] for m in speech),
            "captions": True,
            "musicProcedural": True,
            "musicAceStep": ace_ok,
            "sfx": True,
            "mix": True,
            "aligner": _has("pocketsphinx"),
        },
        "gpu": gpu,
        "aceStep": {"available": ace_ok, "reason": ace_why},
        "samples": {"instruments": len(sample_tools.instruments())},
        "modelsDir": str(models.models_dir()),
        "mockAudio": bool(os.environ.get("MARKETINGAGENT_MOCK_AUDIO")),
    }


def _has(module: str) -> bool:
    import importlib.util

    return importlib.util.find_spec(module) is not None


COMMANDS = {
    "voice": run_voice,
    "transcribe": run_transcribe,
    "captions": run_captions,
    "lexicon": run_lexicon,
    "music": run_music,
    "beats": run_beats,
    "sfx": run_sfx,
    "mix": run_mix,
    "verify": run_verify,
    "inspect": run_inspect,
    "analyze": run_analyze,
    "doctor": run_doctor,
}

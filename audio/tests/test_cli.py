import json

import pytest

from marketingagent_audio import __version__, models
from marketingagent_audio.cli import build_parser, main
from marketingagent_audio.wavio import AudioError


def run(capsys, *argv):
    code = main(list(argv))
    out = capsys.readouterr()
    return code, out.out, out.err


def test_doctor_json_envelope(capsys):
    code, out, _ = run(capsys, "doctor", "--json")
    payload = json.loads(out)
    assert code == 0 and payload["ok"] is True and payload["command"] == "doctor"
    assert payload["version"] == __version__
    caps = payload["data"]["capabilities"]
    assert caps["captions"] and caps["musicProcedural"] and caps["sfx"] and caps["mix"]
    assert payload["data"]["samples"]["instruments"] >= 15


def test_lists(capsys):
    _, out, _ = run(capsys, "voice", "--list", "--json")
    voices = json.loads(out)["data"]
    assert voices["default"] == "af_heart" and len(voices["voices"]) >= 20
    _, out, _ = run(capsys, "music", "--list", "--json")
    assert {m["id"] for m in json.loads(out)["data"]["moods"]} >= {
        "lo-fi",
        "synthwave",
        "emotional-piano",
    }
    _, out, _ = run(capsys, "sfx", "--list", "--json")
    assert len(json.loads(out)["data"]["sounds"]) == 15


def test_requests_run_through_files_and_errors_use_the_same_envelope(tmp_path, capsys):
    request = tmp_path / "voice.json"
    request.write_text(
        json.dumps(
            {
                "provider": "mock",
                "voice": "mock_voice",
                "lines": [{"id": "a", "text": "Hello there."}],
                "outDir": str(tmp_path / "audio"),
            }
        )
    )
    code, out, _ = run(capsys, "voice", "--request", str(request), "--json")
    data = json.loads(out)["data"]
    assert code == 0 and (tmp_path / "audio" / "voice.wav").exists()
    assert data["wordCount"] == 2 and data["provider"] == "mock"

    request.write_text(json.dumps({"provider": "mock", "lines": []}))
    code, out, _ = run(capsys, "captions", "--request", str(request), "--json")
    bad = json.loads(out)
    assert code == 1 and bad["ok"] is False and bad["error"]["code"] == "bad-request"

    request.write_text("{nope")
    code, out, _ = run(capsys, "voice", "--request", str(request), "--json")
    assert code == 1 and json.loads(out)["error"]["code"] == "bad-request"


def test_plain_output_and_usage(capsys):
    code, out, _ = run(capsys, "sfx", "--list")
    assert code == 0 and "whoosh" in out
    with pytest.raises(SystemExit) as exit_info:
        build_parser().parse_args(["nonsense"])
    assert exit_info.value.code == 2
    with pytest.raises(SystemExit):
        build_parser().parse_args(["--version"])


def test_missing_models_give_a_fix(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MARKETINGAGENT_MODELS", str(tmp_path / "none"))
    request = tmp_path / "v.json"
    request.write_text(json.dumps({"lines": [{"id": "a", "text": "Hi."}]}))
    code, out, _ = run(capsys, "voice", "--request", str(request), "--json")
    error = json.loads(out)["error"]
    assert (
        code == 1 and error["code"] == "model-missing" and "doctor --install-models" in error["fix"]
    )


def test_model_registry(tmp_path, monkeypatch):
    monkeypatch.setenv("MARKETINGAGENT_MODELS", str(tmp_path))
    assert [m["installed"] for m in models.status()] == [False, False]
    for m in models.REQUIRED_FOR_VOICE:
        assert len(m.sha256) == 64 and m.url.startswith("https://") and "Apache" in m.license
    with pytest.raises(AudioError) as err:
        models.require(models.KOKORO_MODEL)
    assert err.value.code == "model-missing"


def test_download_verifies_the_checksum(tmp_path, monkeypatch):
    monkeypatch.setenv("MARKETINGAGENT_MODELS", str(tmp_path / "models"))
    source = tmp_path / "src.bin"
    source.write_bytes(b"hello model")
    import hashlib

    good = models.ModelFile(
        "m.bin",
        source.as_uri(),
        hashlib.sha256(b"hello model").hexdigest(),
        11,
        "Apache-2.0",
        "test",
    )
    path = models.download(good)
    assert path.read_bytes() == b"hello model" and models.is_installed(good, verify=True)
    path.unlink()
    bad = models.ModelFile("m.bin", source.as_uri(), "0" * 64, 11, "Apache-2.0", "test")
    with pytest.raises(AudioError) as err:
        models.download(bad)
    assert err.value.code == "checksum-mismatch"
    assert not (tmp_path / "models" / "m.bin").exists() and not list(
        (tmp_path / "models").glob("*.part")
    )

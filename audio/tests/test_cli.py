import json

import pytest

from marketingagent_audio import __version__
from marketingagent_audio.cli import build_parser, doctor, main


def test_doctor_reports_python_version():
    report = doctor()
    assert report["ok"] is True
    assert report["python"].count(".") == 2


def test_doctor_json_envelope(capsys):
    assert main(["doctor", "--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["ok"] is True
    assert payload["command"] == "doctor"
    assert payload["version"] == __version__
    assert payload["data"]["capabilities"]["voice"] is False


def test_doctor_text_output(capsys):
    assert main(["doctor"]) == 0
    assert "[ok] Python" in capsys.readouterr().out


def test_version_flag(capsys):
    with pytest.raises(SystemExit) as exit_info:
        build_parser().parse_args(["--version"])
    assert exit_info.value.code == 0
    assert __version__ in capsys.readouterr().out


def test_a_command_is_required():
    with pytest.raises(SystemExit) as exit_info:
        build_parser().parse_args([])
    assert exit_info.value.code == 2

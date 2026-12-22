"""Command line entry point: `python -m marketingagent_audio <command>`.

Every command is non-interactive and speaks JSON. The Node CLI is the product surface; it writes a
request file and calls this. Run by hand it works the same way:

    python -m marketingagent_audio voice --request request.json --json
    python -m marketingagent_audio doctor --install-models --json

Exit codes: 0 success, 1 the command ran and reported a problem, 2 bad usage.
"""

from __future__ import annotations

import argparse
import json
import sys
import traceback
from collections.abc import Sequence

from . import __version__
from .wavio import AudioError

MIN_PYTHON = (3, 12)


def build_parser() -> argparse.ArgumentParser:
    from .service import COMMANDS

    parser = argparse.ArgumentParser(
        prog="marketingagent-audio",
        description="Local voice, captions, music, sound effects and mixing.",
    )
    parser.add_argument("--version", action="version", version=__version__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in COMMANDS:
        p = sub.add_parser(
            name, help=f"{name} (see docs: skills/marketingagent/references/audio.md)"
        )
        p.add_argument("--request", help="JSON request file, or - for standard input")
        p.add_argument("--json", action="store_true", help="print one JSON document")
        p.add_argument(
            "--list", action="store_true", help="list what is available (voices, moods, sounds)"
        )
        if name == "doctor":
            p.add_argument(
                "--install-models", action="store_true", help="download the voice model once"
            )
            p.add_argument("--speech", action="store_true", help="also the speech recognizer")
            p.add_argument("--verify", action="store_true", help="check model checksums")
    return parser


def _load_request(path: str | None) -> dict:
    if not path:
        return {}
    text = sys.stdin.read() if path == "-" else open(path, encoding="utf8").read()  # noqa: SIM115
    try:
        data = json.loads(text)
    except json.JSONDecodeError as err:
        raise AudioError(f"The request is not valid JSON: {err}", "bad-request") from err
    if not isinstance(data, dict):
        raise AudioError("The request must be a JSON object.", "bad-request")
    return data


def main(argv: Sequence[str] | None = None) -> int:
    from .service import COMMANDS

    args = build_parser().parse_args(list(argv) if argv is not None else None)
    envelope: dict[str, object] = {"command": args.command, "version": __version__}
    try:
        request = _load_request(args.request)
        if args.list:
            request["list"] = True
        if args.command == "doctor":
            request["installModels"] = request.get("installModels") or args.install_models
            request["verify"] = request.get("verify") or args.verify
            request["speech"] = request.get("speech") or args.speech
        data = COMMANDS[args.command](request)
        envelope = {"ok": True, **envelope, "data": data}
        code = 0
    except AudioError as err:
        envelope = {
            "ok": False,
            **envelope,
            "error": {"code": err.code, "message": str(err), "fix": err.fix},
        }
        code = 1
    except Exception as err:
        detail = traceback.format_exc(limit=6)
        envelope = {
            "ok": False,
            **envelope,
            "error": {
                "code": "internal-error",
                "message": f"{type(err).__name__}: {err}",
                "fix": None,
                "detail": detail,
            },
        }
        code = 1
    if args.json:
        sys.stdout.write(json.dumps(envelope, ensure_ascii=False) + "\n")
    elif envelope["ok"]:
        sys.stdout.write(json.dumps(envelope["data"], indent=2, ensure_ascii=False) + "\n")
    else:
        error = envelope["error"]
        sys.stderr.write(f"Error: {error['message']}\n")  # type: ignore[index]
        if error.get("fix"):  # type: ignore[union-attr]
            sys.stderr.write(f"Fix: {error['fix']}\n")  # type: ignore[index]
    return code


if __name__ == "__main__":
    raise SystemExit(main())

"""Command line entry point: `python -m marketingagent_audio`.

Every command is non-interactive and supports --json, like the main CLI.
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
from collections.abc import Sequence

from . import __version__

MIN_PYTHON = (3, 11)


def doctor() -> dict[str, object]:
    """Report what this Python environment can do. Models are added in a later milestone."""
    version = sys.version_info[:3]
    return {
        "ok": version >= MIN_PYTHON,
        "python": ".".join(str(part) for part in version),
        "minPython": ".".join(str(part) for part in MIN_PYTHON),
        "platform": platform.platform(),
        "capabilities": {"voice": False, "music": False, "sfx": False, "loudness": False},
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="marketingagent-audio",
        description="Local audio tools for MarketingAgent.",
    )
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("doctor", help="Check this Python environment.")
    check.add_argument("--json", action="store_true", help="Print one JSON document.")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "doctor":
        report = doctor()
        if args.json:
            envelope = {
                "ok": report["ok"],
                "command": "doctor",
                "version": __version__,
                "data": report,
            }
            print(json.dumps(envelope, indent=2))
        else:
            status = "ok" if report["ok"] else "fail"
            print(f"[{status}] Python {report['python']} (needs {report['minPython']} or newer)")
            print("No audio models are installed yet. Voice and music arrive in milestone M3.")
        return 0 if report["ok"] else 1
    return 2

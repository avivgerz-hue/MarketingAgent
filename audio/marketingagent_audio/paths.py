"""Where models and caches live. Everything can be redirected with environment variables."""

from __future__ import annotations

import os
from pathlib import Path


def models_dir() -> Path:
    override = os.environ.get("MARKETINGAGENT_MODELS")
    if override:
        return Path(override).expanduser()
    base = os.environ.get("XDG_CACHE_HOME")
    root = Path(base) if base else Path.home() / ".cache"
    return root / "marketingagent" / "models"


def package_data(*parts: str) -> Path:
    return Path(__file__).resolve().parent.joinpath("data", *parts)

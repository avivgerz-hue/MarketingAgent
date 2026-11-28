"""Model registry: what is downloaded once, from where, and how to verify it.

Everything is downloaded by `marketingagent doctor --install-models` and never at render time.
The only files fetched are the ones listed here, each pinned by SHA-256.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from .paths import models_dir
from .wavio import AudioError


@dataclass(frozen=True)
class ModelFile:
    name: str
    url: str
    sha256: str
    size: int
    license: str
    purpose: str


KOKORO_MODEL = ModelFile(
    name="kokoro-v1.0.onnx",
    url="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx",
    sha256="7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    size=325_532_387,
    license="Apache-2.0 (Kokoro-82M by hexgrad, ONNX export by thewh1teagle)",
    purpose="Default voice, runs on CPU",
)
KOKORO_VOICES = ModelFile(
    name="voices-v1.0.bin",
    url="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
    sha256="bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
    size=28_214_398,
    license="Apache-2.0 (Kokoro-82M voicepacks)",
    purpose="The 54 Kokoro voice style tables",
)
REQUIRED_FOR_VOICE = (KOKORO_MODEL, KOKORO_VOICES)

# Optional GPU providers are installed by the user with their own package manager. They are
# imported lazily, so nothing here needs them.
OPTIONAL_PROVIDERS = {
    "chatterbox": {
        "package": "chatterbox-tts",
        "license": "MIT",
        "needs": "A CUDA or Apple MPS GPU",
        "install": "uv pip install chatterbox-tts",
    },
    "acestep": {
        "package": "ace-step",
        "license": "Apache-2.0",
        "needs": "A CUDA or Apple MPS GPU with 8 GB or more of memory",
        "install": "uv pip install ace-step",
    },
}


def path_of(model: ModelFile) -> Path:
    return models_dir() / model.name


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def is_installed(model: ModelFile, verify: bool = False) -> bool:
    path = path_of(model)
    if not path.exists() or path.stat().st_size != model.size:
        return False
    return sha256_of(path) == model.sha256 if verify else True


def status(verify: bool = False) -> list[dict[str, object]]:
    return [
        {
            "name": m.name,
            "installed": is_installed(m, verify),
            "path": str(path_of(m)),
            "bytes": m.size,
            "license": m.license,
            "purpose": m.purpose,
        }
        for m in REQUIRED_FOR_VOICE
    ]


def _log(event: dict[str, object]) -> None:
    sys.stderr.write(json.dumps(event) + "\n")
    sys.stderr.flush()


def download(model: ModelFile) -> Path:
    target = path_of(model)
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(model.url, headers={"User-Agent": "marketingagent-doctor"})
    try:
        with urllib.request.urlopen(request, timeout=60) as response, part.open("wb") as out:
            done, last = 0, 0
            while chunk := response.read(1 << 20):
                out.write(chunk)
                done += len(chunk)
                if done - last >= 20 << 20:
                    last = done
                    _log(
                        {"type": "progress", "stage": model.name, "done": done, "total": model.size}
                    )
    except OSError as err:
        part.unlink(missing_ok=True)
        raise AudioError(
            f"Could not download {model.name}: {err}",
            "download-failed",
            f"Check the network, or download {model.url} yourself and put it in {target.parent}.",
        ) from err
    if part.stat().st_size != model.size or sha256_of(part) != model.sha256:
        part.unlink(missing_ok=True)
        raise AudioError(
            f"{model.name} downloaded but did not match its checksum.",
            "checksum-mismatch",
            "Run the command again. If it keeps failing the pinned file may have moved.",
        )
    os.replace(part, target)
    return target


def install(models: tuple[ModelFile, ...] = REQUIRED_FOR_VOICE) -> list[dict[str, object]]:
    results = []
    for model in models:
        if is_installed(model, verify=True):
            results.append({"name": model.name, "action": "already installed"})
            continue
        download(model)
        results.append({"name": model.name, "action": "downloaded"})
    return results


def require(model: ModelFile) -> Path:
    if not is_installed(model):
        raise AudioError(
            f"The voice model {model.name} is not installed.",
            "model-missing",
            "Run: marketingagent doctor --install-models",
        )
    return path_of(model)

import os
import shutil

import pytest

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
REQUIRE = os.environ.get("MARKETINGAGENT_REQUIRE_TOOLS") == "1"


def needs_ffmpeg(fn):
    """Skip when FFmpeg is missing, unless CI says tools are required (then it fails loudly)."""
    if REQUIRE:
        return fn
    return pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg is not installed")(fn)

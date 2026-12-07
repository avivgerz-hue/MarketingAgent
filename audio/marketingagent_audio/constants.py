"""Shared constants. Everything inside the package runs at one sample rate."""

from __future__ import annotations

SAMPLE_RATE = 48_000
"""Working sample rate for every stem and the mix. Video friendly, and what AAC wants."""

KOKORO_RATE = 24_000
LOUDNESS_TARGETS = {
    "social": {"lufs": -14.0, "true_peak": -1.0, "lra": 11.0},
    "streaming": {"lufs": -14.0, "true_peak": -1.0, "lra": 11.0},
    "broadcast": {"lufs": -23.0, "true_peak": -1.0, "lra": 15.0},
    "podcast": {"lufs": -16.0, "true_peak": -1.0, "lra": 11.0},
}

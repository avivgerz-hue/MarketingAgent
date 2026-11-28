"""The Kokoro voice catalog: names, accents and what each is good for.

Grades are the community's rating of each voice by training data quality (from the Kokoro model
card). They are a guide to how clean a voice is, not a measure of taste. Try two or three.
"""

from __future__ import annotations

from .base import VoiceInfo

DEFAULT_VOICE = "af_heart"
DEFAULT_MALE_VOICE = "am_michael"

K = "kokoro"
CATALOG: list[VoiceInfo] = [
    VoiceInfo(
        "af_heart",
        "Heart",
        "American",
        "female",
        "warm, expressive, the safe default for almost anything",
        "A",
        ("launch", "story", "explainer", "ad"),
        K,
    ),
    VoiceInfo(
        "af_bella",
        "Bella",
        "American",
        "female",
        "bright and confident, a good ad read",
        "A-",
        ("launch", "ad", "social"),
        K,
    ),
    VoiceInfo(
        "af_nicole",
        "Nicole",
        "American",
        "female",
        "soft and close, intimate",
        "B-",
        ("story", "calm", "product"),
        K,
    ),
    VoiceInfo(
        "af_aoede",
        "Aoede",
        "American",
        "female",
        "light and melodic",
        "C+",
        ("story", "explainer"),
        K,
    ),
    VoiceInfo(
        "af_kore",
        "Kore",
        "American",
        "female",
        "even and clear",
        "C+",
        ("explainer", "tutorial"),
        K,
    ),
    VoiceInfo(
        "af_sarah",
        "Sarah",
        "American",
        "female",
        "friendly and conversational",
        "C+",
        ("explainer", "social"),
        K,
    ),
    VoiceInfo(
        "af_alloy", "Alloy", "American", "female", "neutral and level", "C", ("explainer",), K
    ),
    VoiceInfo(
        "af_nova", "Nova", "American", "female", "crisp and modern", "C", ("launch", "tech"), K
    ),
    VoiceInfo("af_sky", "Sky", "American", "female", "airy and young", "C-", ("social",), K),
    VoiceInfo("af_jessica", "Jessica", "American", "female", "casual", "D", ("social",), K),
    VoiceInfo("af_river", "River", "American", "female", "calm", "D", ("calm",), K),
    VoiceInfo(
        "am_michael",
        "Michael",
        "American",
        "male",
        "grounded and trustworthy, a good narrator",
        "C+",
        ("launch", "explainer", "story"),
        K,
    ),
    VoiceInfo(
        "am_fenrir",
        "Fenrir",
        "American",
        "male",
        "deeper and weighty",
        "C+",
        ("trailer", "launch"),
        K,
    ),
    VoiceInfo(
        "am_puck", "Puck", "American", "male", "lively and playful", "C+", ("social", "playful"), K
    ),
    VoiceInfo("am_echo", "Echo", "American", "male", "steady", "D", ("explainer",), K),
    VoiceInfo("am_eric", "Eric", "American", "male", "plain and direct", "D", ("tutorial",), K),
    VoiceInfo("am_liam", "Liam", "American", "male", "youthful", "D", ("social",), K),
    VoiceInfo("am_onyx", "Onyx", "American", "male", "low and smooth", "D", ("trailer",), K),
    VoiceInfo("am_adam", "Adam", "American", "male", "plain", "F+", (), K),
    VoiceInfo(
        "am_santa", "Santa", "American", "male", "jolly, a novelty voice", "", ("playful",), K
    ),
    VoiceInfo(
        "bf_emma",
        "Emma",
        "British",
        "female",
        "polished and clear, a good narrator",
        "B-",
        ("story", "explainer", "luxury"),
        K,
    ),
    VoiceInfo(
        "bf_isabella",
        "Isabella",
        "British",
        "female",
        "warm and measured",
        "C",
        ("story", "luxury"),
        K,
    ),
    VoiceInfo("bf_alice", "Alice", "British", "female", "light", "D", ("story",), K),
    VoiceInfo("bf_lily", "Lily", "British", "female", "gentle", "D", ("calm",), K),
    VoiceInfo(
        "bm_george",
        "George",
        "British",
        "male",
        "authoritative, a documentary read",
        "C",
        ("trailer", "documentary"),
        K,
    ),
    VoiceInfo("bm_fable", "Fable", "British", "male", "storyteller", "C", ("story",), K),
    VoiceInfo("bm_lewis", "Lewis", "British", "male", "even", "D+", ("explainer",), K),
    VoiceInfo("bm_daniel", "Daniel", "British", "male", "plain", "D", ("explainer",), K),
]
BY_ID = {v.id: v for v in CATALOG}

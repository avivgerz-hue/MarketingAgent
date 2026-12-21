/**
 * The closed vocabularies of video.json. Everything an author may type is listed here, so the
 * JSON Schema can enumerate it and error messages can suggest the valid choices.
 *
 * The easing names must match `eases` in packages/motion (a test checks this), and the
 * animation presets must match the presets implemented in packages/motion.
 */

export const ASPECTS = ["16:9", "9:16", "1:1"] as const;
export type Aspect = (typeof ASPECTS)[number];

export const COLOR_TOKENS = [
  "ground",
  "groundLift",
  "surface",
  "line",
  "ink",
  "muted",
  "accent",
  "accent2",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

export const ROLES = ["display", "headline", "subhead", "body", "label", "caption"] as const;
export type Role = (typeof ROLES)[number];

export const COMPONENTS = [
  "text",
  "title",
  "list",
  "shape",
  "icon",
  "image",
  "clip",
  "background",
  "device",
  "demo",
  "chart",
  "code",
  "math",
  "diagram",
  "logo",
  "callout",
  "illustration",
  "card",
  "scene3d",
  "character",
  "hand",
  "party",
  "social",
] as const;
export type ComponentName = (typeof COMPONENTS)[number];

/** The original base characters. Every style pack restyles them through its own colors. */
export const CHARACTER_IDS = ["mo", "juno", "pip", "otto", "ada", "bix"] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const CHARACTER_POSES = [
  "idle",
  "relaxed",
  "tall",
  "arms-crossed",
  "hands-on-hips",
  "point-out",
  "point-up",
  "wave-a",
  "wave-b",
  "shrug-up",
  "shrug-down",
  "facepalm",
  "thumbs-up",
  "think-chin",
  "think-scratch",
  "surprised",
  "cheer",
  "recoil",
  "lean-in",
  "talk-open",
  "talk-count",
  "offer",
  "shy",
  "slump",
  "walk-contact",
  "walk-passing",
] as const;

export const CHARACTER_GESTURES = [
  "point",
  "wave",
  "shrug",
  "facepalm",
  "thumbs-up",
  "think",
  "cheer",
  "recoil",
] as const;

export const CHARACTER_EXPRESSIONS = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "surprised",
  "smug",
  "worried",
  "thinking",
] as const;

export const EASE_NAMES = [
  "standard",
  "out",
  "outSoft",
  "outExpo",
  "outQuart",
  "outCubic",
  "in",
  "inExpo",
  "inOut",
  "inOutQuart",
  "backOut",
  "spring",
  "springSoft",
  "springBouncy",
  "drift",
  "stepped",
] as const;
export type EaseName = (typeof EASE_NAMES)[number];

/**
 * Every transition. `cut` is no transition, `auto` takes the next one from the style pack's own
 * list (see motion.json), cycling in scene order. The rest are implemented in packages/motion.
 */
export const TRANSITION_TYPES = [
  "cut",
  "auto",
  "push",
  "wipe",
  "cover",
  "reveal",
  "dissolve",
  "match-cut",
  "mask-wipe",
  "zoom-through",
  "shape-morph",
  "whip-pan",
  "ink-reveal",
  "paper-reveal",
  "light-sweep",
  "glitch",
  "iris",
  "split-open",
  "luma-dissolve",
  "blinds",
  "flip",
  "dip",
  "flash",
  "magic-move",
  "zoom-into",
  "carry",
] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

/** The transitions a style pack can list: everything except cut and auto. */
export const PACK_TRANSITIONS = TRANSITION_TYPES.filter((t) => t !== "cut" && t !== "auto");

/** How long a transition lasts when neither the transition nor the scene overlap says. */
export const DEFAULT_TRANSITION_SEC: Record<TransitionType, number> = {
  cut: 0,
  auto: 0.6,
  push: 0.6,
  wipe: 0.55,
  cover: 0.6,
  reveal: 0.6,
  dissolve: 0.5,
  "match-cut": 0.4,
  "mask-wipe": 0.7,
  "zoom-through": 0.7,
  "shape-morph": 0.75,
  "whip-pan": 0.45,
  "ink-reveal": 0.9,
  "paper-reveal": 0.8,
  "light-sweep": 0.7,
  glitch: 0.45,
  iris: 0.7,
  "split-open": 0.65,
  "luma-dissolve": 0.8,
  blinds: 0.7,
  flip: 0.75,
  dip: 0.7,
  flash: 0.4,
  "magic-move": 0.8,
  "zoom-into": 0.8,
  carry: 0.7,
};

export const DIRECTIONS = ["left", "right", "up", "down"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/**
 * Animation presets. Each one is a pair of states, hidden and shown. In `in` it plays hidden to
 * shown, in `out` it plays shown to hidden, so one name serves both. `during` presets play once
 * at the time given and are for ambient and emphasis motion.
 */
export const ENTRANCE_PRESETS = [
  "auto",
  "rise",
  "slide",
  "pop",
  "wipe",
  "drop",
  "grow",
  "draw",
  "count",
  "reveal",
  "punch",
  "blur",
  "type",
  "swap",
  "assemble",
  "glitch",
  "turn",
  "race",
  "track",
  "animate",
  "shape-reveal",
  "pen",
] as const;
export const AMBIENT_PRESETS = [
  "drift",
  "push-in",
  "bump",
  "tween",
  "highlight",
  "axis",
  "fade",
  "idle",
  "morph",
  "reshape",
  "liquid",
] as const;
export const ANIMATION_PRESETS = [...ENTRANCE_PRESETS, ...AMBIENT_PRESETS] as const;
export type AnimationPreset = (typeof ANIMATION_PRESETS)[number];

export const TEXT_UNITS = [
  "block",
  "lines",
  "words",
  "chars",
  "items",
  "labels",
  "notes",
  "paths",
] as const;
export type TextUnit = (typeof TEXT_UNITS)[number];

export const FRAMES = ["full", "action", "title", "social"] as const;
export type FrameName = (typeof FRAMES)[number];

/** Share of the canvas each frame covers, per side pair. Broadcast conventions. */
export const FRAME_FRACTION: Record<Exclude<FrameName, "social">, number> = {
  full: 1,
  action: 0.9,
  title: 0.8,
};

/**
 * The part of a 9:16 frame that TikTok, Instagram Reels and YouTube Shorts all leave clear of
 * their own buttons, captions and profile bars, as shares of the width and height. It is the
 * intersection of the three platforms' clear areas as encoded by the HyperFrames check
 * (0.9.104). On other aspect ratios the social frame is the title frame.
 */
export const SOCIAL_SAFE = {
  left: 80 / 720,
  right: 520 / 720,
  top: 288 / 1920,
  bottom: 1248 / 1920,
} as const;

export const GRID_COLUMNS = 12;
export const GRID_ROWS = 12;

export const FILM_ID_PATTERN = /^[a-z][a-z0-9-]*$/;

// ---- audio ------------------------------------------------------------------------------------

export const VOICE_PROVIDERS = ["kokoro", "chatterbox", "recorded"] as const;
export const MUSIC_MOODS = [
  "corporate-uplifting",
  "warm-acoustic",
  "cinematic-tension",
  "lo-fi",
  "synthwave",
  "playful",
  "minimal-tech",
  "emotional-piano",
  "cinematic-hybrid",
  "minimal-techno",
  "chiptune",
  "playful-pizzicato",
] as const;
export type MusicMood = (typeof MUSIC_MOODS)[number];
export const MUSIC_PROVIDERS = ["auto", "procedural", "acestep"] as const;
export const ENERGY_PRESETS = ["arc", "steady", "build", "peak-early", "calm"] as const;
export const LOUDNESS_TARGET_NAMES = ["social", "streaming", "broadcast", "podcast"] as const;
export const SFX_DENSITIES = ["off", "sparse", "normal", "rich"] as const;
/** The character of the sound effects. A style pack picks one, and `sfx` honors it. */
export const SFX_SETS = ["clean", "soft", "punchy", "paper", "digital", "glitch", "pen"] as const;
/** What a pack's sound effects are made of. Every effect is colored by it. */
export const SFX_MATERIALS = ["glass", "paper", "synth", "wood", "digital"] as const;
export type SfxMaterial = (typeof SFX_MATERIALS)[number];
export const CAPTION_STYLES = ["word-highlight", "static"] as const;
export const CAPTION_POSITIONS = ["lower-third", "center", "upper"] as const;

/**
 * The kinetic typography animators, for `{ "preset": "animate", "animator": "<id>" }`. The motion
 * package implements and describes each one (`TEXT_ANIMATORS`); a test keeps the two lists equal.
 */
export const TEXT_ANIMATOR_IDS = [
  "cascade",
  "typewriter",
  "scramble",
  "split-flap",
  "mask-rise",
  "blur-in",
  "tracking-expand",
  "tracking-contract",
  "weight-morph",
  "baseline-wave",
  "highlight-sweep",
  "underline-draw",
  "strike-through",
  "word-carousel",
  "counter-roll",
  "scale-punch",
  "outline-to-fill",
  "stacked-repeat",
  "letter-drop",
  "pop-in",
  "flip-in",
  "spin-in",
  "zoom-settle",
  "fade-up",
  "slide-in",
  "elastic",
  "wobble",
  "jitter",
  "rgb-split",
  "neon-flicker",
  "shimmer",
  "color-wave",
  "curtain",
  "rotate-3d",
  "unfold",
  "word-drop",
  "skew-slide",
  "gravity-fall",
  "dissolve-out",
  "random-fade",
  "wave-reveal",
  "ripple-scale",
  "orbit-in",
  "type-on-path",
] as const;
export type TextAnimatorId = (typeof TEXT_ANIMATOR_IDS)[number];

/** The twelve poses of the geometric people in the illustration kit. */
export const PERSON_POSES = [
  "stand",
  "wave",
  "point",
  "walk",
  "run",
  "sit",
  "celebrate",
  "think",
  "present",
  "carry",
  "type",
  "shrug",
] as const;
export type PersonPose = (typeof PERSON_POSES)[number];

/** The themes of the illustration kit. The objects of each are listed by `components list`. */
export const ILLUSTRATION_THEMES = [
  "tech",
  "office",
  "money",
  "health",
  "travel",
  "food",
  "education",
  "nature",
] as const;
export type IllustrationTheme = (typeof ILLUSTRATION_THEMES)[number];

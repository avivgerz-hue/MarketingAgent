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
  "background",
] as const;
export type ComponentName = (typeof COMPONENTS)[number];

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
] as const;
export type EaseName = (typeof EASE_NAMES)[number];

export const TRANSITION_TYPES = ["cut", "push", "wipe", "cover", "reveal", "dissolve"] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

/** How long a transition lasts when neither the transition nor the scene overlap says. */
export const DEFAULT_TRANSITION_SEC: Record<TransitionType, number> = {
  cut: 0,
  push: 0.6,
  wipe: 0.55,
  cover: 0.6,
  reveal: 0.6,
  dissolve: 0.5,
};

export const DIRECTIONS = ["left", "right", "up", "down"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/**
 * Animation presets. Each one is a pair of states, hidden and shown. In `in` it plays hidden to
 * shown, in `out` it plays shown to hidden, so one name serves both. `during` presets play once
 * at the time given and are for ambient and emphasis motion.
 */
export const ENTRANCE_PRESETS = [
  "rise",
  "slide",
  "pop",
  "wipe",
  "drop",
  "grow",
  "draw",
  "count",
] as const;
export const AMBIENT_PRESETS = ["drift", "push-in", "bump", "tween", "highlight"] as const;
export const ANIMATION_PRESETS = [...ENTRANCE_PRESETS, ...AMBIENT_PRESETS] as const;
export type AnimationPreset = (typeof ANIMATION_PRESETS)[number];

export const TEXT_UNITS = ["block", "lines", "words", "chars", "items"] as const;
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

export const VOICE_PROVIDERS = ["kokoro", "chatterbox"] as const;
export const MUSIC_MOODS = [
  "corporate-uplifting",
  "warm-acoustic",
  "cinematic-tension",
  "lo-fi",
  "synthwave",
  "playful",
  "minimal-tech",
  "emotional-piano",
] as const;
export type MusicMood = (typeof MUSIC_MOODS)[number];
export const MUSIC_PROVIDERS = ["auto", "procedural", "acestep"] as const;
export const ENERGY_PRESETS = ["arc", "steady", "build", "peak-early", "calm"] as const;
export const LOUDNESS_TARGET_NAMES = ["social", "streaming", "broadcast", "podcast"] as const;
export const SFX_DENSITIES = ["off", "sparse", "normal", "rich"] as const;
export const CAPTION_STYLES = ["word-highlight", "static"] as const;
export const CAPTION_POSITIONS = ["lower-third", "center", "upper"] as const;

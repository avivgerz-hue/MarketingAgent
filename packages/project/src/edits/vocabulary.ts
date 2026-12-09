import { COPY_ENTRIES } from "./entries-copy.js";
import { LOOK_ENTRIES } from "./entries-look.js";
import { PACE_ENTRIES } from "./entries-pace.js";
import { SOUND_ENTRIES } from "./entries-sound.js";
import { STYLE_ENTRIES } from "./entries-style.js";
import type { EditEntry } from "./types.js";

/**
 * Entries are tried in this order, the first whose pattern matches (and which accepts the
 * request) wins. Narrow entries come first: "faster voice" before "faster", "change the music to
 * lo-fi" before "switch to <pack>".
 */
const ORDER = [
  "replace-text",
  "cta",
  "title-text",
  "voice-faster",
  "voice-slower",
  "voice-louder",
  "voice-quieter",
  "voice-change",
  "music-tempo",
  "music-energy",
  "music-louder",
  "music-quieter",
  "music-off",
  "music-on",
  "music-mood",
  "sfx-density",
  "loudness",
  "captions-position",
  "captions-style",
  "captions-toggle",
  "pauses",
  "scene-length",
  "shorter-by",
  "longer-by",
  "remove-scene",
  "poster",
  "fps",
  "progress-bar",
  "social",
  "also-aspect",
  "letterbox",
  "vertical",
  "square",
  "horizontal",
  "reset-style",
  "mix-part",
  "accent-color",
  "switch-pack",
  "less-text",
  "bolder-type",
  "text-bigger",
  "text-smaller",
  "transitions",
  "glow",
  "grain",
  "vignette",
  "camera-steady",
  "camera-more",
  "punchier",
  "calmer",
  "playful",
  "premium",
  "serious",
  "dramatic",
  "minimal",
  "contrast-more",
  "contrast-less",
  "saturation",
  "temperature",
  "darker",
  "slower",
  "faster",
  "seed",
];

const ALL: EditEntry[] = [
  ...SOUND_ENTRIES,
  ...COPY_ENTRIES,
  ...STYLE_ENTRIES,
  ...LOOK_ENTRIES,
  ...PACE_ENTRIES,
];

const rank = (id: string): number => {
  const i = ORDER.indexOf(id);
  return i < 0 ? ORDER.length : i;
};

/** Every request the tool understands, in matching order. */
export const EDIT_ENTRIES: EditEntry[] = [...ALL].sort((a, b) => rank(a.id) - rank(b.id));

export function entryById(id: string): EditEntry | undefined {
  return EDIT_ENTRIES.find((e) => e.id === id);
}

import { z } from "zod";
import { GENRE_IDS } from "./genre.js";
import { StyleMixSchema, StyleOverridesSchema } from "./style.js";
import {
  ANIMATION_PRESETS,
  ASPECTS,
  CAPTION_POSITIONS,
  CAPTION_STYLES,
  CHARACTER_EXPRESSIONS,
  CHARACTER_GESTURES,
  CHARACTER_IDS,
  CHARACTER_POSES,
  COLOR_TOKENS,
  DIRECTIONS,
  EASE_NAMES,
  ENERGY_PRESETS,
  FILM_ID_PATTERN,
  FRAMES,
  GRID_COLUMNS,
  GRID_ROWS,
  LOUDNESS_TARGET_NAMES,
  MUSIC_MOODS,
  MUSIC_PROVIDERS,
  PERSON_POSES,
  ROLES,
  SFX_DENSITIES,
  SFX_MATERIALS,
  TEXT_ANIMATOR_IDS,
  TEXT_UNITS,
  TRANSITION_TYPES,
  VOICE_PROVIDERS,
} from "./vocab.js";

export const SCHEMA_VERSION = 1;

const id = z
  .string()
  .regex(FILM_ID_PATTERN, "Use lowercase letters, digits and dashes, starting with a letter");
const seconds = z.number().finite();
const nonNegative = z.number().finite().min(0);
const Ease = z.enum(EASE_NAMES);

// ---- time ----------------------------------------------------------------------------------

const edge = z.enum(["start", "end"]);
const offset = z
  .number()
  .finite()
  .optional()
  .describe("Seconds to add after resolving the marker.");

/** A point on the marker track. `word` indexes markers.words, `beat` and `bar` the tempo grid. */
export const MarkerRefSchema = z.union([
  z.object({ word: z.number().int().min(0), edge: edge.optional(), offset }).strict(),
  z.object({ beat: z.number().int().min(0), offset }).strict(),
  z.object({ bar: z.number().int().min(0), offset }).strict(),
  z.object({ hit: z.string().min(1), offset }).strict(),
]);
export type MarkerRef = z.infer<typeof MarkerRefSchema>;

export const SceneRefSchema = z
  .object({ scene: id, edge, offset })
  .strict()
  .describe("Another scene's start or end.");

/** Time on the film clock: seconds, a marker, or another scene's edge. */
export const FilmTimeSchema = z.union([nonNegative, MarkerRefSchema, SceneRefSchema]);
export type FilmTime = z.infer<typeof FilmTimeSchema>;

/** Time inside a scene: seconds after the scene starts, a marker, or an offset from its end. */
export const LocalTimeSchema = z.union([
  seconds,
  MarkerRefSchema,
  z.object({ fromEnd: nonNegative, offset }).strict().describe("Seconds before the scene ends."),
]);
export type LocalTime = z.infer<typeof LocalTimeSchema>;

export const DurationSchema = z.union([
  z.number().finite().positive(),
  z.object({ beats: z.number().positive() }).strict(),
  z.object({ bars: z.number().positive() }).strict(),
]);
export type Duration = z.infer<typeof DurationSchema>;

// ---- markers, audio, meta --------------------------------------------------------------------

export const MarkersSchema = z
  .object({
    words: z
      .array(z.object({ text: z.string(), start: nonNegative, end: nonNegative }).strict())
      .optional()
      .describe("Word timestamps, normally produced by alignment of the voice track."),
    beats: z.array(nonNegative).optional().describe("Explicit beat times in seconds."),
    tempo: z
      .object({
        bpm: z.number().positive(),
        offset: nonNegative.optional().describe("Time of beat 0 in seconds."),
        beatsPerBar: z.number().int().min(1).max(16).optional(),
      })
      .strict()
      .optional(),
    hits: z
      .record(z.string().min(1), nonNegative)
      .optional()
      .describe("Named hit points in seconds."),
    speech: z
      .record(z.string().min(1), z.array(z.tuple([z.string(), nonNegative, nonNegative])))
      .optional()
      .describe(
        "Phonemes per speaker as [phoneme, start, end] in film seconds, written by the voice step. Characters lip sync to them.",
      ),
  })
  .strict();
export type Markers = z.infer<typeof MarkersSchema>;

export const ColorRefSchema = z.union([
  z.enum(COLOR_TOKENS),
  z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a color token or a 6 digit hex color"),
]);
export type ColorRef = z.infer<typeof ColorRefSchema>;

export const AudioTrackSchema = z
  .object({
    id,
    kind: z.enum(["voice", "music", "sfx"]),
    src: z.string().min(1),
    start: FilmTimeSchema.optional(),
    volume: z.number().min(0).max(2).optional(),
    trimStart: nonNegative.optional(),
    fadeIn: nonNegative.optional(),
    fadeOut: nonNegative.optional(),
  })
  .strict();

export const VoiceLineSchema = z
  .object({
    id,
    text: z
      .string()
      .min(1)
      .describe("Exactly what is said and shown in captions. [pause 0.5] adds a pause."),
    voice: z.string().optional().describe("Overrides the default voice for this line."),
    speaker: id
      .optional()
      .describe("Who says it. A character layer with speaks set to this id moves its mouth to it."),
    speed: z.number().min(0.5).max(2).optional(),
    pauseAfter: nonNegative.optional().describe("Seconds of silence after this line."),
    punchline: z
      .boolean()
      .optional()
      .describe(
        "The joke lands on this line. The voice step puts the genre's beat of silence in front of it and its hold behind it, and marks the moment as a named hit so a sting lands on it.",
      ),
    at: nonNegative.optional().describe("Start this line at a fixed time in the film."),
    emotion: z
      .number()
      .min(0)
      .max(1.5)
      .optional()
      .describe("Intensity, for providers that have it."),
  })
  .strict();

export const VoiceSchema = z
  .object({
    provider: z.enum(VOICE_PROVIDERS).optional(),
    voice: z.string().optional().describe("A voice id from `voice --list`. Default: af_heart."),
    speed: z.number().min(0.5).max(2).optional(),
    gap: nonNegative.optional().describe("Silence between lines, in seconds."),
    leadIn: nonNegative.optional().describe("Silence before the first line."),
    lexicon: z
      .string()
      .optional()
      .describe("Project file of pronunciations (brand names, acronyms)."),
    lines: z.array(VoiceLineSchema).min(1),
  })
  .strict();

const EnergyPoint = z.tuple([nonNegative, z.number().min(0).max(1)]);
export const MusicSchema = z
  .object({
    mood: z.enum(MUSIC_MOODS).optional(),
    provider: z.enum(MUSIC_PROVIDERS).optional(),
    bpm: z.number().min(40).max(220).optional(),
    key: z.string().optional().describe('For example "A minor" or "Eb major".'),
    energy: z
      .union([z.enum(ENERGY_PRESETS), z.array(EnergyPoint).min(2)])
      .optional()
      .describe("A preset name, or [seconds, 0 to 1] points: how busy and loud the music is."),
    seed: z.number().int().optional(),
    arrange: z
      .boolean()
      .optional()
      .describe(
        "Arrange to the film: build into the reveal, drop on it, breakdown under dense voice. Default true.",
      ),
    cues: z
      .array(
        z
          .object({
            name: z.string().optional(),
            t: nonNegative.describe("Film seconds."),
            kind: z.enum(["drop", "sting", "breakdown"]),
            end: nonNegative.optional().describe("For a breakdown: where it ends."),
          })
          .strict(),
      )
      .optional()
      .describe("Arrangement cues of your own; the film's reveal and logo scenes add theirs."),
    src: z.string().optional().describe("Use your own music file instead of generating."),
    level: z.number().min(-30).max(10).optional().describe("Music level in dB under the voice."),
  })
  .strict();

export const SfxSchema = z
  .object({
    density: z.enum(SFX_DENSITIES).optional(),
    seed: z.number().int().optional(),
    mode: z
      .enum(["auto", "classic"])
      .optional()
      .describe(
        "auto: sounds chosen from motion (velocity, size, distance, position). Default auto.",
      ),
    material: z.enum(SFX_MATERIALS).optional().describe("Default: the style pack's material."),
    overrides: z
      .array(
        z
          .object({
            ref: z
              .string()
              .describe(
                'A hit as `sfx` lists it: "scene/layer", "from>to", "hit:name", or "scene/" for all.',
              ),
            sound: z.string().optional().describe("Another sound from `sfx --list`."),
            gainDb: z.number().min(-30).max(20).optional(),
            pan: z.number().min(-1).max(1).optional(),
            shift: z
              .number()
              .min(-0.5)
              .max(0.5)
              .optional()
              .describe("Seconds earlier (negative) or later."),
            mute: z.boolean().optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Change or silence any hit `sfx` placed."),
    extra: z
      .array(
        z
          .object({
            t: nonNegative.describe("Film seconds where the sound's peak lands."),
            sound: z.string(),
            gainDb: z.number().min(-40).max(10).optional(),
            pan: z.number().min(-1).max(1).optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Sounds of your own, placed exactly."),
  })
  .strict();

export const MasterSchema = z
  .object({
    target: z.enum(LOUDNESS_TARGET_NAMES).optional(),
    lufs: z.number().min(-30).max(-6).optional(),
    truePeak: z.number().min(-6).max(0).optional(),
    duckDb: z.number().min(0).max(24).optional().describe("How far the music dips under speech."),
  })
  .strict();

export const CaptionsSchema = z
  .object({
    enabled: z.boolean().optional().describe("Default: on when captions have been generated."),
    style: z.enum(CAPTION_STYLES).optional(),
    position: z.enum(CAPTION_POSITIONS).optional(),
    role: z
      .enum(ROLES)
      .optional()
      .describe("Type role. Default: the pack's own caption size and font."),
    color: ColorRefSchema.optional().describe("Words not yet spoken. Default: muted."),
    highlight: ColorRefSchema.optional().describe("The word being spoken. Default: accent."),
  })
  .strict();

export const ProgressSchema = z
  .object({
    enabled: z.boolean().optional().describe("Default: on when the `progress` block exists."),
    position: z
      .enum(["top", "bottom", "safe"])
      .optional()
      .describe(
        "top or bottom edge of the frame, or safe: the bottom of the social safe zone on 9:16. Default: safe.",
      ),
    color: ColorRefSchema.optional().describe("Default: accent."),
    thickness: z
      .number()
      .min(2)
      .max(40)
      .optional()
      .describe("Pixels at a 1080 pixel short side. Default 10."),
  })
  .strict()
  .describe("A thin bar that fills across the whole film, for short vertical videos.");

export const MetaSchema = z
  .object({
    id,
    title: z.string().optional(),
    fps: z.number().int().min(1).max(120).describe("Master frame rate. Draft renders use 15."),
    size: z
      .object({ width: z.number().int().positive(), height: z.number().int().positive() })
      .strict()
      .optional()
      .describe(
        "Base size of the reference canvas. Layout is relative, so this only picks the default aspect.",
      ),
    duration: z
      .number()
      .positive()
      .optional()
      .describe("Total length. Optional: it is derived from the scenes. If given it must match."),
    aspects: z.array(z.enum(ASPECTS)).min(1).describe("The shapes this video is delivered in."),
    seed: z.number().int().describe("Every random choice derives from this."),
    genre: z
      .enum(GENRE_IDS)
      .optional()
      .describe(
        "The genre playbook this film follows. `critique` uses its pacing (dead air, beat cuts) as the standard.",
      ),
    poster: seconds
      .optional()
      .describe("Time of the poster frame. Defaults to the settled end of the last scene."),
  })
  .strict();
export type Meta = z.infer<typeof MetaSchema>;

// ---- layout ----------------------------------------------------------------------------------

export const BoxSchema = z
  .object({
    col: z.number().int().min(1).max(GRID_COLUMNS).describe("First column, 1 to 12."),
    span: z.number().int().min(1).max(GRID_COLUMNS).describe("Number of columns."),
    row: z.number().int().min(1).max(GRID_ROWS).describe("First row, 1 to 12."),
    rows: z.number().int().min(1).max(GRID_ROWS).describe("Number of rows."),
  })
  .strict();
export type Box = z.infer<typeof BoxSchema>;

const align = z.enum(["start", "center", "end"]);

export const LayoutSchema = z
  .object({
    frame: z.enum(FRAMES).optional().describe("Safe area the grid lives in. Default: title (80%)."),
    box: BoxSchema.optional().describe(
      "Grid cells to occupy, on a 12 by 12 grid inside the frame. Default: the whole frame.",
    ),
    align: align.optional().describe("Horizontal anchor of the content inside the box."),
    valign: align.optional().describe("Vertical anchor of the content inside the box."),
    at: z
      .partialRecord(
        z.enum(ASPECTS),
        z
          .object({
            box: BoxSchema.partial().optional(),
            align: align.optional(),
            valign: align.optional(),
            frame: z.enum(FRAMES).optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Per aspect overrides. This is how one layer reflows to 9:16 and 1:1."),
    overlap: z.boolean().optional().describe("Allow this layer to overlap others. Off by default."),
  })
  .strict();
export type Layout = z.infer<typeof LayoutSchema>;

// ---- animation -------------------------------------------------------------------------------

export const AnimationSchema = z
  .object({
    preset: z.enum(ANIMATION_PRESETS),
    at: LocalTimeSchema.optional().describe(
      "When it starts, inside the scene. Default depends on the slot.",
    ),
    duration: z.number().positive().optional(),
    ease: Ease.optional(),
    unit: z
      .enum(TEXT_UNITS)
      .optional()
      .describe("What moves: the whole block, its lines, words or characters, or list items."),
    stagger: nonNegative.optional().describe("Seconds between units."),
    from: z.enum(["start", "end", "center"]).optional().describe("Where the stagger starts."),
    direction: z.enum(DIRECTIONS).optional(),
    distance: z
      .number()
      .min(0)
      .max(12)
      .optional()
      .describe(
        "How far it travels, as a share of the layer's own size. Up to 2 for a nudge, more for a crawl across the frame.",
      ),
    mask: z
      .boolean()
      .optional()
      .describe("Clip the movement to the layer so it travels through an invisible line."),
    overshoot: z.number().min(0).max(0.6).optional().describe("Spring overshoot for pop and drop."),
    scale: z
      .number()
      .min(0)
      .optional()
      .describe("Size multiplier for pop and punch. For fade: the opacity it starts from."),
    rotate: z.number().optional().describe("Degrees."),
    times: z
      .array(nonNegative)
      .optional()
      .describe("For highlight: when each unit lights up, in seconds inside the scene."),
    enter: z
      .boolean()
      .optional()
      .describe(
        "In a `during` list: play hidden to shown like an entrance, so one layer's parts can arrive at different times.",
      ),
    only: z
      .array(z.number().int().min(0))
      .optional()
      .describe("Move only these units, by index (0 is the first). The rest stay as they are."),
    to: z
      .object({
        x: z.number().optional(),
        y: z.number().optional(),
        scale: z.number().positive().optional(),
        rotate: z.number().optional(),
        color: z.string().optional(),
        opacity: z.number().min(0).max(1).optional(),
      })
      .strict()
      .optional()
      .describe("End state for the tween preset. x and y are shares of the layer's size."),
    blur: z
      .number()
      .min(0)
      .max(200)
      .optional()
      .describe("For blur: starting blur radius in pixels at a 1080 pixel short side."),
    animator: z
      .enum(TEXT_ANIMATOR_IDS)
      .optional()
      .describe(
        'For preset "animate": which kinetic typography animator. `marketingagent animators list` shows them all.',
      ),
    icon: z
      .string()
      .optional()
      .describe("For reshape on an icon with `morphable`: the name of the icon it turns into."),
    path: z
      .string()
      .optional()
      .describe(
        "For reshape: SVG path data in a 0 to 100 box that the shape's own path turns into.",
      ),
    shape: z
      .enum(["circle", "diamond", "ellipse", "star"])
      .optional()
      .describe("For shape-reveal: the shape the layer is revealed through."),
    anticipate: z
      .number()
      .min(0)
      .max(0.6)
      .optional()
      .describe("Pull back against the direction of travel first, as a share of the travel."),
    arc: z
      .number()
      .min(-0.5)
      .max(0.5)
      .optional()
      .describe("Swing sideways by this share of the move's length instead of a straight line."),
    squash: z
      .number()
      .min(0)
      .max(0.6)
      .optional()
      .describe("Stretch along the direction of travel."),
    drag: z.number().min(0).max(30).optional().describe("Degrees to lean back against the speed."),
    amplitude: z
      .number()
      .min(0)
      .max(80)
      .optional()
      .describe(
        "For idle and wave animators: size of the motion in pixels at a 1080 pixel short side.",
      ),
    morph: z
      .object({
        origin: z.object({ x: z.number(), y: z.number() }).strict(),
        from: z.object({ cx: z.number(), cy: z.number(), sx: z.number(), sy: z.number() }).strict(),
        to: z.object({ cx: z.number(), cy: z.number(), sx: z.number(), sy: z.number() }).strict(),
        fill: z.tuple([z.string(), z.string()]).optional(),
        color: z.tuple([z.string(), z.string()]).optional(),
        radius: z.tuple([z.number(), z.number()]).optional(),
      })
      .strict()
      .optional()
      .describe("Set by the compiler for a magic move. Do not write it by hand."),
    axes: z
      .object({
        from: z.record(z.string().regex(/^[A-Za-z]{4}$/), z.number()),
        to: z.record(z.string().regex(/^[A-Za-z]{4}$/), z.number()),
      })
      .strict()
      .optional()
      .describe(
        "For axis: variable font axis values to animate between, for example { from: { wght: 200 }, to: { wght: 800 } }. Layout is measured at the font's own settings, so start narrower than that.",
      ),
    count: z
      .object({
        from: z.number().default(0),
        to: z.number(),
        decimals: z.number().int().min(0).max(4).optional(),
        prefix: z.string().optional(),
        suffix: z.string().optional(),
        separator: z.boolean().optional().describe("Group thousands with commas."),
      })
      .strict()
      .optional()
      .describe("For the count preset."),
  })
  .strict();
export type Animation = z.infer<typeof AnimationSchema>;

// ---- components ------------------------------------------------------------------------------

const textProps = {
  text: z
    .string()
    .min(1)
    .describe("Use **double asterisks** to mark emphasis, which takes the accent color."),
  role: z.enum(ROLES).optional(),
  color: ColorRefSchema.optional(),
  emphasis: ColorRefSchema.optional().describe("Color for **emphasized** words. Default: accent."),
  weight: z.number().int().min(100).max(900).optional(),
  font: z
    .enum(["display", "text", "accent"])
    .optional()
    .describe("Which of the pack's three font slots to use. Default: the role's own."),
  case: z.enum(["none", "upper"]).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  tracking: z.number().min(-0.2).max(0.5).optional(),
  leading: z.number().min(0.8).max(2.2).optional(),
  maxLines: z.number().int().min(1).max(8).optional(),
  balance: z
    .boolean()
    .optional()
    .describe("Even out line lengths. Default: on for display and headline."),
  fit: z
    .enum(["none", "shrink", "fill"])
    .optional()
    .describe(
      "shrink lowers the size until the text fits its box and warns when it had to. fill is the same without the warning: give it a large scale and it takes the biggest size that fits.",
    ),
  scale: z.number().min(0.3).max(4).optional().describe("Multiplier on the role's size."),
  path: z
    .string()
    .optional()
    .describe(
      "SVG path data in a 0 to 100 box (M, L, Q, C only). The text is set along the path, one character at a time.",
    ),
};

const TextProps = z.object(textProps).strict();
const ListProps = z
  .object({
    items: z.array(z.string().min(1)).min(1).max(12),
    marker: z.enum(["none", "dot", "dash", "number"]).optional(),
    role: z.enum(ROLES).optional(),
    color: ColorRefSchema.optional(),
    emphasis: ColorRefSchema.optional(),
    gap: z
      .number()
      .min(0)
      .max(3)
      .optional()
      .describe("Space between items as a multiple of the line height."),
    maxLines: z.number().int().min(1).max(4).optional().describe("Per item."),
    stack: z
      .boolean()
      .optional()
      .describe(
        "Put every item in the same place, for the swap preset to cycle through them. The size shrinks until the widest item fits.",
      ),
    scale: z.number().min(0.3).max(4).optional().describe("Multiplier on the role's size."),
  })
  .strict();
const ShapeProps = z
  .object({
    kind: z.enum(["rect", "ellipse", "line", "path", "blob"]),
    seed: z.number().int().optional().describe("For blob: the same seed gives the same blob."),
    points: z.number().int().min(5).max(12).optional().describe("For blob: number of lobes."),
    irregularity: z
      .number()
      .min(0)
      .max(0.6)
      .optional()
      .describe("For blob: how far from a circle."),
    fill: ColorRefSchema.optional(),
    stroke: ColorRefSchema.optional(),
    strokeWidth: z
      .number()
      .min(0)
      .max(100)
      .optional()
      .describe("Pixels at a 1080 pixel short side."),
    radius: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Corner radius as a share of the shorter side."),
    d: z.string().optional().describe("SVG path data in a 0 to 100 box. Required for kind path."),
    opacity: z.number().min(0).max(1).optional().describe("Whole shape opacity. Default 1."),
    depth: z
      .enum(["flat", "soft", "hard", "glow"])
      .optional()
      .describe("Raised look of filled shapes. Default: the pack's shape.depth."),
  })
  .strict();
const IconProps = z
  .object({
    name: z.string().min(1).describe("A Lucide icon name from the bundled set."),
    color: ColorRefSchema.optional(),
    strokeWidth: z.number().min(0.5).max(4).optional(),
    morphable: z
      .boolean()
      .optional()
      .describe(
        "Draw the whole icon as one path, so a `reshape` animation can turn it into another icon.",
      ),
  })
  .strict();
const ImageProps = z
  .object({
    src: z.string().min(1).describe("Path inside the project, for example assets/photo.png."),
    fit: z.enum(["cover", "contain"]).optional(),
    radius: z.number().min(0).max(1).optional(),
    position: z.string().optional().describe("CSS object-position, for example 'center 30%'."),
  })
  .strict();
const ClipProps = z
  .object({
    dir: z
      .string()
      .min(1)
      .describe(
        "Folder inside the project with numbered frames: 0001.jpg, 0002.jpg, ... (see `clip`).",
      ),
    count: z.number().int().min(2).max(600).describe("How many frames the folder holds."),
    fps: z.number().min(1).max(60).describe("Frames per second the folder was sampled at."),
    fit: z.enum(["cover", "contain"]).optional(),
    radius: z.number().min(0).max(1).optional(),
    position: z.string().optional().describe("CSS object-position, for example 'center 30%'."),
    aspect: z
      .number()
      .min(0.2)
      .max(5)
      .optional()
      .describe(
        "Width divided by height of the footage. When given, the footage is fitted inside the box exactly, so zooms and the window hug it.",
      ),
    window: z
      .boolean()
      .optional()
      .describe(
        "Draw a plain app window around the footage: a title bar, rounded corners, a shadow.",
      ),
    zooms: z
      .array(
        z
          .object({
            t: z.number().min(0).describe("When the move starts, seconds into the footage."),
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            w: z.number().min(0.05).max(1),
            h: z.number().min(0.05).max(1),
            duration: z.number().positive().optional(),
          })
          .strict(),
      )
      .max(40)
      .optional()
      .describe("Camera moves inside the footage: zoom into a region (shares of the frame)."),
  })
  .strict();
const SocialProps = z
  .object({
    kind: z.enum(["chat", "notifications", "search", "comment"]),
    contact: z.string().min(1).max(30).optional().describe("chat: who you are talking to."),
    messages: z
      .array(z.object({ from: z.enum(["them", "me"]), text: z.string().min(1).max(120) }).strict())
      .min(1)
      .max(8)
      .optional()
      .describe("chat: the bubbles, oldest first. Plainly illustrative, or the user's own."),
    notifications: z
      .array(
        z
          .object({
            app: z.string().min(1).max(24),
            title: z.string().min(1).max(60),
            text: z.string().min(1).max(90).optional(),
            icon: z.string().optional().describe("An icon name from `icons`. Default bell."),
            time: z.string().min(1).max(10).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(6)
      .optional()
      .describe("notifications: the pile, top first. Never imitate a real app's name or logo."),
    query: z.string().min(1).max(60).optional().describe("search: what gets typed."),
    suggestions: z.array(z.string().min(1).max(60)).max(4).optional(),
    typeAt: z.number().min(0).max(30).optional().describe("search: seconds before typing. 0.3."),
    typeSpeed: z.number().min(4).max(60).optional().describe("search: characters a second. 18."),
    author: z
      .string()
      .min(1)
      .max(30)
      .optional()
      .describe("comment: a made up handle or 'a viewer'. Never a real person."),
    comment: z.string().min(1).max(140).optional(),
  })
  .strict();

const BackgroundProps = z
  .object({
    kind: z
      .enum(["pack", "solid", "duotone"])
      .optional()
      .describe("pack (default) draws the style pack's own ground and pattern."),
    color: ColorRefSchema.optional(),
    to: ColorRefSchema.optional().describe("Second tone for duotone. Keep it close to the first."),
    angle: z.number().optional(),
    grain: z.number().min(0).max(0.3).optional(),
    vignette: z.number().min(0).max(1).optional(),
    shader: z
      .enum(["mesh", "flow", "aurora", "halftone", "scanlines", "grain", "paper", "particles"])
      .optional()
      .describe(
        "A procedural background drawn over the ground, a pure function of the film clock and the seed. Runs on the CPU.",
      ),
    seed: z.number().int().optional().describe("For shader: the same seed draws the same picture."),
    speed: z
      .number()
      .min(0)
      .max(8)
      .optional()
      .describe("For shader: how fast time runs. Default 1."),
    quality: z
      .enum(["high", "medium", "low"])
      .optional()
      .describe(
        "For shader: the CPU fallback level. high draws 960 pixels wide, medium 480, low 240 with the cheapest version of each effect. Default medium.",
      ),
    intensity: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("For shader: how strong it is. Default 0.8."),
  })
  .strict();

const DeviceProps = z
  .object({
    kind: z.enum(["laptop", "phone", "tablet", "browser", "desktop", "terminal", "bleed"]),
    ratio: z
      .number()
      .min(0.3)
      .max(4)
      .optional()
      .describe(
        "Width over height of the whole device, to match a screenshot that is not the usual shape.",
      ),
    src: z
      .string()
      .optional()
      .describe("A screenshot inside the project. Without it a generic interface is drawn."),
    screen: z
      .enum(["dashboard", "list", "chat", "chart", "blank", "terminal"])
      .optional()
      .describe("The generic interface drawn when there is no `src`. Default: dashboard."),
    url: z.string().optional().describe("Address shown in a browser frame."),
    title: z.string().optional().describe("Title shown in a browser frame's tab."),
    fit: z.enum(["cover", "contain"]).optional(),
    position: z.string().optional().describe("CSS object-position of the screenshot."),
    tint: ColorRefSchema.optional().describe("Frame color. Default: a dark bezel."),
    toasts: z
      .array(
        z
          .object({
            t: z.number().min(0).describe("When it slides in, seconds after the track starts."),
            title: z.string().min(1),
            text: z.string().optional(),
            hold: z.number().positive().optional().describe("Seconds it stays. Default 2.2."),
          })
          .strict(),
      )
      .optional()
      .describe("Notification toasts that slide in from the top of the screen."),
    modals: z
      .array(
        z
          .object({
            t: z.number().min(0),
            title: z.string().min(1),
            text: z.string().optional(),
            button: z.string().optional(),
          })
          .strict(),
      )
      .optional()
      .describe("A modal that slides up over a dimmed screen and stays."),
    scroll: z
      .array(
        z
          .object({
            t: z.number().min(0),
            to: z
              .number()
              .min(0.05)
              .max(4)
              .describe("How far, in screen heights. The screenshot must be that much taller."),
            duration: z.number().positive().optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Scroll inside the screen: the screenshot moves up by `to` screen heights."),
    screens: z
      .array(
        z
          .object({
            t: z.number().min(0).describe("When this screenshot replaces the one before it."),
            src: z.string().min(1),
          })
          .strict(),
      )
      .optional()
      .describe("Further screenshots that replace `src` over time: the screen after a click."),
    zooms: z
      .array(
        z
          .object({
            t: z.number().min(0).describe("When the move starts, seconds after the track starts."),
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            w: z.number().min(0.05).max(1),
            h: z.number().min(0.05).max(1),
            duration: z.number().positive().optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Camera moves inside the screen: zoom into a region (shares of the screen)."),
    cursor: z
      .array(
        z
          .object({
            t: z.number().min(0).describe("When the cursor arrives."),
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            click: z.boolean().optional(),
            hold: z.number().min(0).optional().describe("Seconds it rests before moving on."),
          })
          .strict(),
      )
      .optional()
      .describe("A synthetic cursor that glides between points and ripples on a click."),
    rings: z
      .array(
        z
          .object({
            t: z.number().min(0),
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            w: z.number().min(0.01).max(1),
            h: z.number().min(0.01).max(1),
            hold: z.number().positive().optional(),
            label: z.string().optional(),
          })
          .strict(),
      )
      .optional()
      .describe("Highlight rings around regions of the screen, with an optional label."),
  })
  .strict();

const DemoRect = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0.002).max(1),
    h: z.number().min(0.002).max(1),
  })
  .strict()
  .describe("A region of the screen as shares of its width and height.");

const DemoStep = z
  .object({
    action: z.enum(["click", "tap", "hover", "type", "select", "press", "scroll", "wait", "look"]),
    screen: z
      .string()
      .optional()
      .describe("Id of the screen shown before the action. Default: where the last step ended."),
    next: z.string().optional().describe("Id of the screen that appears once the action lands."),
    target: DemoRect.optional().describe("What the action is about: the cursor goes here."),
    label: z.string().max(80).optional().describe("A short callout on the target."),
    callout: z.enum(["box", "underline", "spotlight", "pointer"]).optional(),
    zoom: z
      .union([z.number().min(1).max(4), z.literal("none")])
      .optional()
      .describe("Zoom for this step. Default: chosen from the target's size. `none` stays wide."),
    hold: z
      .number()
      .min(0)
      .max(8)
      .optional()
      .describe("Seconds the result stays. Never less than the label's reading time."),
    text: z.string().optional().describe("For type: the text. For press: use `key`."),
    key: z.string().optional(),
    typing: z
      .object({
        rect: DemoRect,
        frames: z
          .array(
            z
              .object({
                chars: z.number().int().min(0),
                src: z.string().min(1),
                caretX: z.number().min(0).max(1).nullable(),
              })
              .strict(),
          )
          .min(1),
      })
      .strict()
      .optional()
      .describe("Photographs of the field after each few characters, from `capture`."),
    scroll: z
      .object({ from: z.number().min(0), to: z.number().min(0) })
      .strict()
      .optional()
      .describe("For scroll: from and to, in screen heights from the top of the page."),
    fontPx: z
      .number()
      .positive()
      .optional()
      .describe("CSS pixel size of the text in the target, to judge readability."),
    context: DemoRect.optional().describe(
      "The panel the target sits in. The camera frames it together with the target.",
    ),
  })
  .strict();

const DemoProps = z
  .object({
    kind: z
      .enum(["browser", "laptop", "phone", "tablet", "desktop", "bleed"])
      .optional()
      .describe("The frame. `bleed` is the screen alone, with no device. Default: browser."),
    url: z.string().optional().describe("Address shown in a browser frame."),
    title: z.string().optional(),
    viewport: z
      .object({
        width: z.number().int().min(200).max(4000),
        height: z.number().int().min(200).max(4000),
      })
      .strict()
      .optional()
      .describe("The size the app was captured at, in CSS pixels. Default 1440 by 900."),
    screens: z
      .array(
        z
          .object({
            id: z.string().min(1),
            src: z.string().min(1),
            page: z
              .object({ src: z.string().min(1), height: z.number().min(1.02).max(12) })
              .strict()
              .optional()
              .describe("The whole page as one image, with its height in screen heights."),
          })
          .strict(),
      )
      .min(1),
    steps: z.array(DemoStep).min(1).max(40),
    seed: z.number().int().min(0).optional().describe("Seeds the cursor paths and typing rhythm."),
    pace: z.enum(["calm", "normal", "brisk"]).optional(),
    transition: z
      .enum(["dissolve", "slide"])
      .optional()
      .describe("How one screen replaces another: a quick dissolve, or a push from the right."),
    maxZoom: z
      .number()
      .min(1)
      .max(4)
      .optional()
      .describe("The deepest zoom. Default: the pack's limit, 1.7 to 2.6."),
    intro: z.number().min(0).max(4).optional().describe("Seconds before the first move."),
    outro: z.number().min(0).max(6).optional().describe("Seconds of rest after the last action."),
  })
  .strict();

const ChartProps = z
  .object({
    kind: z.enum(["bar", "hbar", "line", "area", "donut", "race", "map", "stacked", "ring"]),
    max: z
      .number()
      .positive()
      .optional()
      .describe("For ring: the value that fills the whole ring. Default 100."),
    data: z
      .array(z.record(z.string(), z.union([z.string(), z.number()])))
      .optional()
      .describe("Rows of data. Or use `src`."),
    src: z.string().optional().describe("A .csv or .json file in the project with the rows."),
    label: z
      .string()
      .optional()
      .describe("Field for the category or the date. Default: the first field."),
    value: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe(
        "Field or fields with the numbers. Default: the other fields. For `number`: the number itself.",
      ),
    title: z.string().optional(),
    unit: z.string().optional().describe("For example %, USD or users."),
    format: z.enum(["number", "percent", "currency", "compact"]).optional(),
    currency: z.string().optional().describe("Symbol for the currency format. Default $."),
    decimals: z.number().int().min(0).max(4).optional(),
    highlight: z
      .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))])
      .optional()
      .describe("The category (or categories) the viewer should look at. The rest are muted."),
    annotate: z
      .array(z.object({ at: z.union([z.string(), z.number()]), text: z.string() }).strict())
      .optional()
      .describe("Callouts pinned to a category or date."),
    sort: z.enum(["none", "asc", "desc"]).optional(),
    top: z.number().int().min(1).max(20).optional(),
    axis: z.boolean().optional(),
    colors: z.array(ColorRefSchema).optional(),
    duration: z.number().positive().optional().describe("For `race`: seconds the race takes."),
  })
  .strict();

const CodeProps = z
  .object({
    code: z.string().optional(),
    src: z.string().optional().describe("A file in the project with the code."),
    lang: z.string().optional().describe("A language name, for example ts, python, bash, json."),
    title: z.string().optional().describe("File name in the title bar."),
    kind: z.enum(["editor", "terminal"]).optional(),
    numbers: z.boolean().optional().describe("Line numbers. Default on for the editor."),
    theme: z.enum(["dark", "light"]).optional().describe("Default: from the pack."),
    dim: z
      .array(z.number().int().min(1))
      .optional()
      .describe("Lines (1 based) shown dimmed from the start."),
    add: z.array(z.number().int().min(1)).optional().describe("Lines marked as added."),
    remove: z.array(z.number().int().min(1)).optional().describe("Lines marked as removed."),
    size: z.number().min(0.4).max(2).optional().describe("Multiplier on the code size."),
  })
  .strict();

const MathProps = z
  .object({
    tex: z.string().min(1),
    display: z.boolean().optional(),
    color: ColorRefSchema.optional(),
    scale: z.number().min(0.3).max(4).optional(),
    align: z.enum(["left", "center", "right"]).optional(),
  })
  .strict();

const DiagramProps = z
  .object({
    kind: z.enum(["flow", "cycle", "comparison", "timeline", "stack"]),
    nodes: z
      .array(
        z
          .object({
            label: z.string().min(1),
            note: z.string().optional(),
            icon: z.string().optional(),
            tone: z.enum(["accent", "accent2", "ink", "muted"]).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(8),
    title: z.string().optional(),
    columns: z.array(z.string()).max(3).optional().describe("For comparison: the column headings."),
  })
  .strict();

const LogoProps = z
  .object({
    style: z.enum(["stroke", "assemble", "mask", "glitch", "turn", "particles", "sweep", "morph"]),
    text: z.string().optional().describe("The wordmark. Set in the pack's display face."),
    d: z
      .string()
      .optional()
      .describe("A mark as SVG path data in a 0 to 100 box (capital M, L, Q, C, Z)."),
    src: z.string().optional().describe("An .svg file in the project: its paths become the mark."),
    tagline: z.string().optional(),
    fill: ColorRefSchema.optional(),
    stroke: ColorRefSchema.optional(),
    colors: z
      .enum(["ink", "file"])
      .optional()
      .describe(
        "ink draws the mark in the pack's ink (default); file keeps the colors in the SVG.",
      ),
    out: z.boolean().optional().describe("Draw the outro: the reverse of the reveal."),
  })
  .strict();

const Pt = z
  .object({ x: z.number().min(-0.25).max(1.25), y: z.number().min(-0.25).max(1.25) })
  .strict();

const CalloutProps = z
  .object({
    kind: z
      .enum(["arrow", "box", "circle", "underline", "spotlight", "pointer", "magnifier", "bracket"])
      .describe(
        "arrow draws a curve from `from` to `to`; box, circle and underline mark a region (`at` and `size`); spotlight dims everything but a region; pointer is a label on a leader line to `to`; magnifier zooms an image `src` inside a lens; bracket spans `from` to `to` with a label.",
      ),
    from: Pt.optional().describe("Start, as shares of the layer's box."),
    to: Pt.optional().describe("Target, as shares of the layer's box."),
    at: Pt.optional().describe("Centre of the marked region, as shares of the layer's box."),
    size: z
      .object({ w: z.number().min(0.005).max(2), h: z.number().min(0.005).max(2) })
      .strict()
      .optional()
      .describe("Size of the marked region, as shares of the layer's box."),
    curve: z.number().min(-1).max(1).optional().describe("Bend of an arrow: 0 is straight."),
    label: z.string().optional(),
    side: z.enum(["above", "below", "left", "right"]).optional().describe("Where the label sits."),
    color: ColorRefSchema.optional(),
    strokeWidth: z
      .number()
      .min(1)
      .max(40)
      .optional()
      .describe("Pixels at a 1080 pixel short side."),
    src: z.string().optional().describe("For magnifier: the image inside the lens."),
    zoom: z.number().min(1.2).max(8).optional().describe("For magnifier: how much it enlarges."),
    dim: z.number().min(0).max(1).optional().describe("For spotlight: how dark the rest goes."),
  })
  .strict();

const IllustrationProps = z
  .object({
    kind: z.enum(["object", "person", "iso"]),
    name: z
      .string()
      .optional()
      .describe(
        "For object: a name from the kit, like money/coin. `components list` has them all.",
      ),
    pose: z.enum(PERSON_POSES).optional().describe("For person."),
    shirt: ColorRefSchema.optional(),
    pants: ColorRefSchema.optional(),
    skin: ColorRefSchema.optional(),
    hair: ColorRefSchema.optional(),
    tone: ColorRefSchema.optional().describe("For object: the main color. Default: the accent."),
    flip: z.boolean().optional(),
    blocks: z
      .array(
        z
          .object({
            x: z.number().int().min(0).max(20),
            y: z.number().int().min(0).max(20),
            w: z.number().int().min(1).max(12).optional(),
            d: z.number().int().min(1).max(12).optional(),
            h: z.number().min(0.1).max(12).optional(),
            z: z.number().min(0).max(12).optional(),
            color: ColorRefSchema.optional(),
          })
          .strict(),
      )
      .max(60)
      .optional()
      .describe("For iso: boxes on an isometric grid. x and y are cells, h their height."),
  })
  .strict();

const CardProps = z
  .object({
    kind: z.enum(["quote", "pricing", "features", "stats", "badge", "cta", "table", "stepper"]),
    quote: z
      .string()
      .optional()
      .describe("A real quote from a real person that the user gave you. Never invent one."),
    author: z.string().optional(),
    role: z.string().optional(),
    plan: z.string().optional(),
    price: z.string().optional(),
    period: z.string().optional(),
    features: z.array(z.string()).max(8).optional(),
    highlight: z.boolean().optional().describe("Draw the card in the accent color."),
    items: z
      .array(
        z
          .object({ title: z.string(), text: z.string().optional(), icon: z.string().optional() })
          .strict(),
      )
      .max(9)
      .optional(),
    columns: z
      .array(z.string())
      .max(5)
      .optional()
      .describe("Table headings, or feature columns count as a number via `grid`."),
    grid: z.number().int().min(1).max(4).optional().describe("Columns of a feature grid."),
    rows: z.array(z.array(z.string())).max(10).optional(),
    stats: z
      .array(z.object({ value: z.string(), label: z.string() }).strict())
      .max(5)
      .optional(),
    text: z.string().optional().describe("The words of a badge."),
    icon: z.string().optional(),
    headline: z.string().optional(),
    button: z.string().optional(),
    url: z.string().optional(),
    steps: z.array(z.string()).max(6).optional(),
    active: z
      .number()
      .int()
      .min(0)
      .max(5)
      .optional()
      .describe("For stepper: the step that is current."),
  })
  .strict();

// ---- 3D scenes -------------------------------------------------------------------------------

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

const Scene3DMove = z
  .object({
    kind: z.enum(["dolly", "orbit", "crane", "truck", "pan", "zoom", "roll"]),
    at: nonNegative.describe("Seconds from the start of the scene."),
    duration: z.number().positive(),
    ease: z.enum(["linear", "smooth", "in", "out", "inout"]).optional().describe("Default smooth."),
    distance: z
      .number()
      .optional()
      .describe(
        "dolly: units toward the target (negative backs away). truck: sideways. crane: up.",
      ),
    degrees: z.number().optional().describe("orbit, pan and roll."),
    fov: z.number().min(10).max(90).optional().describe("zoom: the field of view to reach."),
    tilt: z.number().optional().describe("crane: also move the target up by this much."),
  })
  .strict();

const Scene3DEntrance = z
  .object({
    kind: z.enum(["rise", "drop", "scale", "fade", "spin", "slide"]),
    at: nonNegative,
    duration: z.number().positive(),
    distance: z.number().optional(),
    degrees: z.number().optional(),
  })
  .strict();

const Scene3DObject = z
  .object({
    id,
    kind: z.enum([
      "text",
      "logo",
      "box",
      "slab",
      "sphere",
      "cylinder",
      "cone",
      "torus",
      "capsule",
      "phone",
      "dust",
    ]),
    text: z
      .string()
      .max(60)
      .optional()
      .describe("For text: the words. A line feed starts a new line."),
    size: z
      .number()
      .positive()
      .optional()
      .describe(
        "text: height of one line in world units (default 1). logo: its widest side (default 1.6). box, slab, phone: use `dimensions`.",
      ),
    maxWidth: z
      .number()
      .positive()
      .optional()
      .describe("For text: the widest it may be in world units. The size shrinks to fit."),
    dimensions: z
      .tuple([z.number().positive(), z.number().positive(), z.number().positive()])
      .optional()
      .describe("box, slab, phone: width, height and thickness."),
    radii: z
      .tuple([z.number().positive(), z.number().positive()])
      .optional()
      .describe(
        "sphere: radius. cylinder and cone: radius, height. torus: radius, tube. capsule: radius, length.",
      ),
    d: z.string().optional().describe("For logo: SVG path data in a 0 to 100 box (y down)."),
    font: z
      .enum(["display", "headline", "body"])
      .optional()
      .describe("For text: the pack's type role."),
    tracking: z.number().min(-0.2).max(1).optional().describe("For text: letter spacing in em."),
    depth: z.number().positive().max(3).optional().describe("Extrusion depth. Default 0.3."),
    bevel: z.number().min(0).max(0.3).optional().describe("Edge rounding. Default 0.03."),
    radius: z.number().min(0).max(1).optional().describe("slab and phone corner radius."),
    material: z
      .enum([
        "chrome",
        "gold",
        "copper",
        "brushed",
        "plastic",
        "matte",
        "glass",
        "emissive",
        "screen",
      ])
      .optional()
      .describe("Default plastic."),
    color: ColorRefSchema.optional().describe("Default: the pack's ink."),
    glow: z.number().min(0).max(8).optional().describe("emissive: how bright. Default 1.6."),
    position: Vec3Schema.optional(),
    rotation: Vec3Schema.optional().describe("Degrees."),
    scale: z.number().positive().optional(),
    spin: z.number().optional().describe("Degrees per second about the vertical axis."),
    float: z
      .object({ amount: z.number().min(0).max(2), period: z.number().min(0.5).max(20) })
      .strict()
      .optional()
      .describe("A slow bob up and down."),
    in: Scene3DEntrance.optional(),
    out: z.object({ at: nonNegative, duration: z.number().positive() }).strict().optional(),
    reflect: z.boolean().optional().describe("Show in the floor's reflection. Default true."),
    sweep: z
      .array(nonNegative)
      .max(6)
      .optional()
      .describe("Seconds at which a bar of light sweeps across the surface."),
    count: z.number().int().min(8).max(600).optional().describe("dust: how many motes."),
    spread: Vec3Schema.optional().describe("dust: the size of the box they float in."),
  })
  .strict();

const Scene3DProps = z
  .object({
    quality: z
      .enum(["low", "medium", "high"])
      .optional()
      .describe(
        "The CPU level: low draws 480 pixels wide with no shadows or reflections map, medium 960 with both, high up to 1920. Default medium; masters use high.",
      ),
    seed: z.number().int().optional().describe("The same seed makes the same dust and shake."),
    environment: z
      .enum(["studio", "noir", "neon", "sunset", "daylight"])
      .optional()
      .describe(
        "The generated reflection map and the light rig that goes with it. Default studio.",
      ),
    background: z
      .union([ColorRefSchema, z.literal("transparent")])
      .optional()
      .describe("Default transparent: the pack's ground shows behind the objects."),
    exposure: z.number().min(0.3).max(3).optional(),
    camera: z
      .object({
        fov: z.number().min(10).max(90).optional().describe("Vertical, degrees. Default 35."),
        from: Vec3Schema.optional().describe("Default [0, 0.4, 7]."),
        to: Vec3Schema.optional().describe("What it looks at. Default [0, 0, 0]."),
        moves: z.array(Scene3DMove).max(12).optional(),
        shake: z
          .number()
          .min(0)
          .max(0.2)
          .optional()
          .describe("Seeded handheld shake in world units. Default 0."),
      })
      .strict()
      .optional(),
    floor: z
      .object({
        kind: z.enum(["none", "mirror", "matte"]).optional(),
        color: ColorRefSchema.optional(),
        reflection: z.number().min(0).max(1).optional(),
        y: z.number().optional().describe("Height of the floor. Default -1."),
      })
      .strict()
      .optional(),
    fog: z
      .object({
        color: ColorRefSchema.optional(),
        near: z.number().positive(),
        far: z.number().positive(),
      })
      .strict()
      .optional(),
    objects: z.array(Scene3DObject).min(1).max(24),
  })
  .strict();
export type Scene3DLayerProps = z.infer<typeof Scene3DProps>;

const CharacterAction = z.union([
  z
    .object({
      at: nonNegative,
      pose: z.enum(CHARACTER_POSES),
      reach: z.number().positive().optional(),
    })
    .strict(),
  z.object({ at: nonNegative, gesture: z.enum(CHARACTER_GESTURES) }).strict(),
  z
    .object({
      at: nonNegative,
      expression: z.enum(CHARACTER_EXPRESSIONS),
      reach: z.number().positive().optional(),
    })
    .strict(),
  z
    .object({
      at: nonNegative,
      walk: z
        .object({ to: z.number(), seconds: z.number().positive() })
        .strict()
        .describe(
          "Walk to this x (rig units, about 150 to a character's height) over these seconds.",
        ),
    })
    .strict(),
  z
    .object({
      at: nonNegative,
      look: z.tuple([z.number().min(-1).max(1), z.number().min(-1).max(1)]),
    })
    .strict(),
]);

const CharacterProps = z
  .object({
    character: z.enum(CHARACTER_IDS).describe("One of the six original base characters."),
    expression: z.enum(CHARACTER_EXPRESSIONS).optional().describe("Where the face starts."),
    pose: z
      .enum(CHARACTER_POSES)
      .optional()
      .describe("The pose held from the start, before any action."),
    actions: z
      .array(CharacterAction)
      .max(64)
      .optional()
      .describe(
        "What it does, in seconds from the scene start: poses, gestures (point, wave, shrug, facepalm, thumbs-up, think, cheer, recoil), expressions, a walk, where it looks.",
      ),
    speaks: id
      .optional()
      .describe("The speaker id (voice line speaker). The mouth follows that speaker's phonemes."),
    flip: z.boolean().optional().describe("Mirror the character, so it faces the other way."),
    idle: z.boolean().optional().describe("Breathe and blink on its own (seeded). Default true."),
    seed: z.number().int().optional().describe("Seeds the blinks."),
  })
  .strict();
export type CharacterLayerProps = z.infer<typeof CharacterProps>;

const HandProps = z
  .object({
    follows: z
      .array(id)
      .min(1)
      .max(24)
      .describe(
        'The layers the hand draws, in order. Each must have an `in` animation with preset "pen" (text lines or strokes). The hand follows the pen tip of each at its own time.',
      ),
    tool: z.enum(["marker", "pen"]).optional().describe("Default marker."),
    color: ColorRefSchema.optional().describe("The marker's colour. Default ink."),
    skin: ColorRefSchema.optional().describe("The hand's colour. Default: a warm tone."),
    sleeve: ColorRefSchema.optional().describe("The cuff's colour. Default accent."),
    scale: z.number().min(0.4).max(2).optional().describe("Default 1.25."),
    wobble: z
      .number()
      .min(0)
      .max(12)
      .optional()
      .describe("Pixels of seeded hand shake. Default 3."),
    seed: z.number().int().optional(),
    rest: z
      .tuple([z.number(), z.number()])
      .optional()
      .describe(
        "Where the hand waits, as a share of the frame [x, y]. Default [1.05, 1.1]: off the corner.",
      ),
  })
  .strict();
export type HandLayerProps = z.infer<typeof HandProps>;

const PartyProps = z
  .object({
    kind: z.enum(["confetti", "balloons", "sparkles"]),
    count: z
      .number()
      .int()
      .min(4)
      .max(160)
      .optional()
      .describe("How many pieces. Default 60 (balloons 14, sparkles 24)."),
    colors: z
      .array(ColorRefSchema)
      .min(1)
      .max(6)
      .optional()
      .describe("The palette. Default: the pack's accents."),
    size: z.number().min(0.4).max(3).optional().describe("Size multiplier. Default 1."),
    burst: z
      .number()
      .min(0)
      .max(8)
      .optional()
      .describe("Seconds over which the pieces are released. Default 1.2."),
    seed: z.number().int().optional(),
  })
  .strict();
export type PartyLayerProps = z.infer<typeof PartyProps>;

const layerBase = {
  id,
  key: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .optional()
    .describe(
      "Names this layer for a magic move: a layer with the same key in the next scene, across a `magic-move` transition, is the same object. It morphs position, size, color and corner radius.",
    ),
  parent: id
    .optional()
    .describe(
      "The layer this one belongs to. The choreographer enters children after their parent and leaves them before it.",
    ),
  layout: LayoutSchema.optional(),
  in: AnimationSchema.optional().describe("Entrance. Plays hidden to shown."),
  out: AnimationSchema.optional().describe(
    "Exit. Plays shown to hidden. Default: it stays to the end.",
  ),
  during: z.array(AnimationSchema).optional().describe("Ambient and emphasis motion."),
  camera: z
    .boolean()
    .optional()
    .describe("Whether the scene camera moves this layer. Default: true except backgrounds."),
  depth: z
    .number()
    .min(-1)
    .max(1)
    .optional()
    .describe(
      "Distance from the focus plane: negative is far, positive is near. Layers at different depths move at different speeds when the camera moves (parallax) and blur in master renders (depth of field). Default 0.",
    ),
  hidden: z.boolean().optional(),
  focus: z
    .boolean()
    .optional()
    .describe(
      "Marks this layer as the scene's focal element, the one thing the eye should go to. Default: the biggest headline, or the largest layer.",
    ),
};

export const LayerSchema = z.discriminatedUnion("component", [
  z.object({ ...layerBase, component: z.literal("text"), props: TextProps }).strict(),
  z.object({ ...layerBase, component: z.literal("title"), props: TextProps }).strict(),
  z.object({ ...layerBase, component: z.literal("list"), props: ListProps }).strict(),
  z.object({ ...layerBase, component: z.literal("shape"), props: ShapeProps }).strict(),
  z.object({ ...layerBase, component: z.literal("icon"), props: IconProps }).strict(),
  z.object({ ...layerBase, component: z.literal("image"), props: ImageProps }).strict(),
  z.object({ ...layerBase, component: z.literal("clip"), props: ClipProps }).strict(),
  z
    .object({
      ...layerBase,
      component: z.literal("background"),
      props: BackgroundProps.default({}),
    })
    .strict(),
  z.object({ ...layerBase, component: z.literal("device"), props: DeviceProps }).strict(),
  z.object({ ...layerBase, component: z.literal("demo"), props: DemoProps }).strict(),
  z.object({ ...layerBase, component: z.literal("chart"), props: ChartProps }).strict(),
  z.object({ ...layerBase, component: z.literal("code"), props: CodeProps }).strict(),
  z.object({ ...layerBase, component: z.literal("math"), props: MathProps }).strict(),
  z.object({ ...layerBase, component: z.literal("diagram"), props: DiagramProps }).strict(),
  z.object({ ...layerBase, component: z.literal("logo"), props: LogoProps }).strict(),
  z.object({ ...layerBase, component: z.literal("callout"), props: CalloutProps }).strict(),
  z
    .object({ ...layerBase, component: z.literal("illustration"), props: IllustrationProps })
    .strict(),
  z.object({ ...layerBase, component: z.literal("card"), props: CardProps }).strict(),
  z.object({ ...layerBase, component: z.literal("scene3d"), props: Scene3DProps }).strict(),
  z.object({ ...layerBase, component: z.literal("character"), props: CharacterProps }).strict(),
  z.object({ ...layerBase, component: z.literal("hand"), props: HandProps }).strict(),
  z.object({ ...layerBase, component: z.literal("party"), props: PartyProps }).strict(),
  z.object({ ...layerBase, component: z.literal("social"), props: SocialProps }).strict(),
]);
export type Layer = z.infer<typeof LayerSchema>;

// ---- scenes ----------------------------------------------------------------------------------

export const TransitionSchema = z
  .object({
    type: z.enum(TRANSITION_TYPES),
    direction: z.enum(DIRECTIONS).optional().describe("Direction the content travels."),
    duration: z
      .number()
      .positive()
      .optional()
      .describe("Optional: it normally equals the overlap of the two scenes."),
    ease: Ease.optional(),
    key: z
      .string()
      .optional()
      .describe(
        "For zoom-into: the layer key to zoom into. For carry: the key of the shape that carries the wipe. For magic-move: limits the morph to one key.",
      ),
  })
  .strict();
export type Transition = z.infer<typeof TransitionSchema>;

export const CameraSchema = z
  .object({
    start: z
      .object({ x: z.number(), y: z.number(), zoom: z.number().positive(), rotate: z.number() })
      .partial()
      .strict()
      .optional(),
    moves: z
      .array(
        z
          .object({
            at: LocalTimeSchema,
            duration: z.number().positive(),
            to: z
              .object({
                x: z.number(),
                y: z.number(),
                zoom: z.number().positive(),
                rotate: z.number(),
              })
              .partial()
              .strict(),
            ease: Ease.optional(),
            focus: z
              .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
              .strict()
              .optional()
              .describe("Point of the frame to zoom and rotate around. Default: the centre."),
          })
          .strict(),
      )
      .default([]),
    handheld: z
      .union([z.boolean(), z.number().min(0).max(0.03)])
      .optional()
      .describe(
        "Seeded handheld shake. true uses the pack's own amount (or a small one), a number is a share of the frame width, false keeps the camera locked. The cinematic pack shakes by default.",
      ),
    whip: z
      .number()
      .min(0)
      .max(80)
      .optional()
      .describe(
        "Directional motion blur while the camera moves fast (a whip pan), the most it smears in pixels at a 1080 pixel short side.",
      ),
    focus: z
      .object({
        start: z
          .number()
          .min(-1)
          .max(1)
          .optional()
          .describe("Depth that is sharp at the start. Default 0, the focus plane."),
        maxBlur: z
          .number()
          .min(0)
          .max(60)
          .optional()
          .describe(
            "Blur in pixels (at 1080) of a layer one full depth unit from the focus. Default 14.",
          ),
        pulls: z
          .array(
            z
              .object({
                at: LocalTimeSchema,
                duration: z.number().positive(),
                depth: z.number().min(-1).max(1),
                ease: Ease.optional(),
              })
              .strict(),
          )
          .min(1),
      })
      .strict()
      .optional()
      .describe(
        "A focus pull (rack focus): layers with a `depth` away from the sharp depth blur, and the sharp depth moves on cue.",
      ),
  })
  .strict()
  .describe(
    "A 2D camera over the scene's layers. x and y are shares of the canvas width and height. Layers with a `depth` follow the camera by different amounts (parallax).",
  );
export type Camera = z.infer<typeof CameraSchema>;

export const SceneSchema = z
  .object({
    id,
    name: z.string().optional(),
    start: FilmTimeSchema.optional().describe(
      "Default: where the previous scene ends, minus the transition overlap.",
    ),
    end: FilmTimeSchema.optional(),
    duration: DurationSchema.optional().describe("Use instead of end."),
    template: z
      .string()
      .optional()
      .describe("A scene template from `marketingagent templates list`. It builds the layers."),
    params: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("What the template needs. `marketingagent templates show <id>` lists it."),
    layers: z
      .array(LayerSchema)
      .optional()
      .describe("Hand written layers. A scene has these or a `template`, not both."),
    camera: CameraSchema.optional(),
    hold: z
      .boolean()
      .optional()
      .describe(
        "A deliberate held beat: `critique` does not report dead air inside this scene. Use it for a breath on purpose.",
      ),
    choreography: z
      .object({
        order: z
          .enum(["auto", "hero-first", "build-up", "off"])
          .optional()
          .describe(
            "hero-first enters the focal layer, then its support. build-up enters support first and the hero last. off leaves every start time as written. Default: from the genre beat.",
          ),
        follow: z
          .boolean()
          .optional()
          .describe(
            "Lead and follow: when two hero elements start together, the smaller waits the pack's `techniques.follow` seconds. false keeps authored starts. Default: on.",
          ),
        breath: z
          .boolean()
          .optional()
          .describe(
            "Breath: a scene that has fully landed swells its lead text by the pack's `craft.breath`. false keeps it perfectly still. Default: on.",
          ),
        flow: z
          .enum(DIRECTIONS)
          .optional()
          .describe(
            "The way things travel across this scene's cuts. Default: from the transition.",
          ),
        exit: z
          .enum(["reverse", "together", "off"])
          .optional()
          .describe("reverse (default) leaves in reverse hierarchy order."),
      })
      .strict()
      .optional()
      .describe(
        "How this scene's layers are ordered and timed when their `in` and `out` do not say.",
      ),
    transitionIn: TransitionSchema.optional(),
    transitionOut: TransitionSchema.optional(),
  })
  .strict();
export type Scene = z.infer<typeof SceneSchema>;

// ---- the film --------------------------------------------------------------------------------

export const VideoSchema = z
  .object({
    schema: z.literal(SCHEMA_VERSION),
    meta: MetaSchema,
    style: z
      .object({
        pack: z.string().min(1),
        mix: StyleMixSchema.optional().describe(
          "Take parts of the look from other packs, for example { type: 'editorial-serif' }.",
        ),
        overrides: StyleOverridesSchema.optional(),
      })
      .strict(),
    audio: z
      .object({
        tracks: z.array(AudioTrackSchema).optional(),
        voice: VoiceSchema.optional(),
        music: MusicSchema.optional(),
        sfx: SfxSchema.optional(),
        master: MasterSchema.optional(),
        mix: z
          .string()
          .optional()
          .describe("The finished mix. Default: audio/mix.wav when it exists."),
      })
      .strict()
      .optional(),
    captions: CaptionsSchema.optional(),
    progress: ProgressSchema.optional(),
    markers: MarkersSchema.optional(),
    scenes: z.array(SceneSchema).min(1),
  })
  .strict()
  .superRefine((video, ctx) => {
    const seen = new Set<string>();
    video.scenes.forEach((scene, i) => {
      if (seen.has(scene.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["scenes", i, "id"],
          message: `Scene id "${scene.id}" is used twice.`,
        });
      }
      seen.add(scene.id);
      if (scene.template && scene.layers) {
        ctx.addIssue({
          code: "custom",
          path: ["scenes", i],
          message: `Scene "${scene.id}" has both a template and layers.`,
        });
      }
      if (!scene.template && !scene.layers) {
        ctx.addIssue({
          code: "custom",
          path: ["scenes", i],
          message: `Scene "${scene.id}" needs layers, or a template with params.`,
        });
      }
      const layerIds = new Set<string>();
      (scene.layers ?? []).forEach((layer, j) => {
        if (layerIds.has(layer.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["scenes", i, "layers", j, "id"],
            message: `Layer id "${layer.id}" is used twice in scene "${scene.id}".`,
          });
        }
        layerIds.add(layer.id);
        if (layer.component === "shape" && layer.props.kind === "path" && !layer.props.d) {
          ctx.addIssue({
            code: "custom",
            path: ["scenes", i, "layers", j, "props", "d"],
            message: 'A shape of kind "path" needs "d", the SVG path data.',
          });
        }
      });
      if (scene.end !== undefined && scene.duration !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["scenes", i],
          message: 'Give "end" or "duration", not both.',
        });
      }
    });
    video.audio?.tracks?.forEach((track, i) => {
      if (video.audio?.tracks?.findIndex((t) => t.id === track.id) !== i) {
        ctx.addIssue({
          code: "custom",
          path: ["audio", "tracks", i, "id"],
          message: `Track id "${track.id}" is used twice.`,
        });
      }
    });
  });
export type VideoJson = z.infer<typeof VideoSchema>;

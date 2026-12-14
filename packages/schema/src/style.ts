import { z } from "zod";
import {
  CAPTION_POSITIONS,
  CAPTION_STYLES,
  EASE_NAMES,
  ENERGY_PRESETS,
  MUSIC_MOODS,
  SFX_DENSITIES,
  SFX_MATERIALS,
  SFX_SETS,
} from "./vocab.js";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6 digit hex color such as #0e0d0b");

const AxisValues = z
  .record(
    z.string().regex(/^[A-Za-z]{4}$/, "Axis tags have four letters, such as wght"),
    z.number(),
  )
  .describe("Variable font axes, for example { SOFT: 50, WONK: 1 }.");

const FontSlot = z
  .object({
    family: z.string().min(1).describe("Family name, as bundled in styles/fonts."),
    weight: z.number().int().min(100).max(900),
    axes: AxisValues.optional(),
  })
  .strict();

const FONT_SLOTS = ["display", "text", "accent"] as const;

const RoleSpec = z
  .object({
    font: z.enum(FONT_SLOTS).describe("Which font slot the role uses."),
    size: z
      .number()
      .positive()
      .describe("Pixels at a 1080 pixel short side. Scales with the canvas."),
    tracking: z.number().min(-0.2).max(0.5).describe("Letter spacing in em."),
    leading: z.number().min(0.8).max(2.2).describe("Line height as a multiple of size."),
    case: z.enum(["none", "upper"]),
    axes: AxisValues.optional().describe("Variable font axes for this role, on top of the slot."),
  })
  .strict();

const Ease = z.enum(EASE_NAMES);

/** One entry per typographic role, kept explicit so the inferred types stay precise. */
const roles = <T extends z.ZodTypeAny>(shape: T) => ({
  display: shape,
  headline: shape,
  subhead: shape,
  body: shape,
  label: shape,
  caption: shape,
});

const AspectNumbers = <T extends z.ZodTypeAny>(shape: T) =>
  z.object({ "16:9": shape, "9:16": shape, "1:1": shape }).strict();

const ASPECT_KEYS = ["16:9", "9:16", "1:1"] as const;

// ---- tokens.json ------------------------------------------------------------------------------

export const ColorsSchema = z
  .object({
    ground: hex,
    groundLift: hex,
    surface: hex,
    line: hex,
    ink: hex,
    muted: hex,
    accent: hex,
    accent2: hex,
  })
  .strict();

export const GROUND_PATTERNS = [
  "none",
  "grid",
  "dots",
  "paper",
  "scanlines",
  "halftone",
  "sunburst",
  "stripes",
  "mesh",
  "blueprint",
  "horizon",
  "chrome",
  "orbs",
  "hills",
] as const;
export type GroundPattern = (typeof GROUND_PATTERNS)[number];

export const DEPTH_STYLES = ["flat", "soft", "hard", "glow"] as const;

export const TokensSchema = z
  .object({
    schema: z.literal(2),
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(1),
    description: z.string().min(1),
    mode: z.enum(["dark", "light"]),
    colors: ColorsSchema,
    fonts: z.object({ display: FontSlot, text: FontSlot, accent: FontSlot }).strict(),
    type: z.object(roles(RoleSpec)).strict(),
    typography: z
      .object({
        opticalTracking: z
          .number()
          .min(0)
          .max(0.08)
          .describe(
            "Extra tightening in em that display sizes get on top of the role's tracking. Reached at 240 px and above, scaled in from 96 px.",
          ),
        hangingPunctuation: z
          .boolean()
          .describe("Opening quotes and brackets hang in the margin so the text edge stays clean."),
      })
      .strict(),
    scale: AspectNumbers(z.number().min(0.5).max(1.5)).describe(
      "Type size multiplier per aspect ratio, on top of the canvas unit.",
    ),
    grid: AspectNumbers(
      z
        .object({
          margin: z
            .number()
            .min(0)
            .max(0.2)
            .describe("Extra inset inside a frame, as a share of the short side."),
          gutter: z.number().min(0).describe("Grid gutter in pixels at a 1080 pixel short side."),
        })
        .strict(),
    ),
    shape: z
      .object({
        radius: z.number().min(0).max(1).describe("Corner radius of rectangles, 0 square, 1 pill."),
        stroke: z.number().min(0).describe("Default stroke width in pixels at 1080."),
        depth: z.enum(DEPTH_STYLES).describe("How raised surfaces look."),
        illustration: z
          .enum(["flat", "hard", "cutout", "sketch", "outline"])
          .default("flat")
          .describe(
            "How the illustration kit is drawn: flat fills, hard ink outline with an offset shadow, paper cutouts, a hand drawn sketch, or outline only.",
          ),
      })
      .strict(),
    ground: z
      .object({
        pattern: z.enum(GROUND_PATTERNS),
        scale: z.number().positive().describe("Pattern cell size in pixels at 1080."),
        strength: z.number().min(0).max(1).describe("How visible the pattern is."),
      })
      .strict(),
    texture: z
      .object({
        grain: z.number().min(0).max(0.3),
        vignette: z.number().min(0).max(1),
      })
      .strict(),
    finish: z
      .object({
        grain: z
          .number()
          .min(0)
          .max(1)
          .describe("Film grain strength in the master finishing pass."),
        vignette: z.number().min(0).max(1),
        aberration: z.number().min(0).max(1).describe("Chromatic aberration, 0 off."),
        leaks: z.number().min(0).max(1).describe("Light leak strength, 0 off."),
        depthOfField: z
          .number()
          .min(0)
          .max(1)
          .describe("Blur of layers away from the focus plane."),
        bloom: z
          .number()
          .min(0)
          .max(1)
          .default(0)
          .describe("A soft glow around bright areas in the master finishing pass, 0 off."),
        flare: z
          .number()
          .min(0)
          .max(1)
          .default(0)
          .describe("Anamorphic flare: a blue horizontal streak from the brightest lights, 0 off."),
        weave: z
          .number()
          .min(0)
          .max(1)
          .default(0)
          .describe(
            "Gate weave: the frame drifts a pixel or two the way film does in a projector, 0 off.",
          ),
        letterbox: z
          .number()
          .min(0)
          .max(2.8)
          .default(0)
          .describe(
            "Picture ratio of a letterbox window inside the frame, for example 2.39. 0 is off. Bars are drawn in every render and the layout stays inside the window.",
          ),
        grainMax: z
          .number()
          .min(0)
          .max(1)
          .default(0.35)
          .describe("The most grain a film in this pack may ask for. A lint rule enforces it."),
        grade: z.number().min(0).max(1).describe("How much of the pack's LUT is applied."),
        look: z
          .object({
            shadows: hex.describe("Tint pushed into the shadows."),
            highlights: hex.describe("Tint pushed into the highlights."),
            split: z.number().min(0).max(1).describe("Strength of the two tints."),
            contrast: z.number().min(-0.4).max(0.6),
            saturation: z.number().min(0.4).max(1.6),
            warmth: z.number().min(-1).max(1).describe("Negative cools, positive warms."),
            fade: z.number().min(0).max(0.2).describe("Lifts the blacks for a faded print look."),
          })
          .strict()
          .describe("The recipe the pack's grade.cube is generated from."),
      })
      .strict(),
  })
  .strict();
export type Tokens = z.infer<typeof TokensSchema>;

// ---- motion.json ------------------------------------------------------------------------------

export const MotionTokensSchema = z
  .object({
    duration: z
      .object({
        fast: z.number().positive(),
        base: z.number().positive(),
        slow: z.number().positive(),
      })
      .strict(),
    ease: z.object({ enter: Ease, exit: Ease, move: Ease }).strict(),
    stagger: z
      .object({
        chars: z.number().min(0),
        words: z.number().min(0),
        lines: z.number().min(0),
        items: z.number().min(0),
      })
      .strict(),
    overshoot: z
      .number()
      .min(0)
      .max(0.6)
      .describe("Spring overshoot for pop and drop, 0 for none."),
  })
  .strict();

/** A pack's signature entrance or exit: a preset plus the settings that make it that pack's. */
export const MoveSpecSchema = z
  .object({
    preset: z.string().min(1),
    unit: z.enum(["block", "lines", "words", "chars", "items"]).optional(),
    direction: z.enum(["left", "right", "up", "down"]).optional(),
    mask: z.boolean().optional(),
    duration: z.number().positive().optional(),
    stagger: z.number().min(0).optional(),
    ease: Ease.optional(),
    scale: z.number().optional(),
    rotate: z.number().optional(),
    distance: z.number().optional(),
    blur: z.number().min(0).optional(),
  })
  .strict();
export type MoveSpec = z.infer<typeof MoveSpecSchema>;

const MOVE_KEYS = [
  "display",
  "headline",
  "subhead",
  "body",
  "label",
  "caption",
  "list",
  "shape",
  "icon",
  "image",
] as const;
const moves = () =>
  z
    .object(
      Object.fromEntries(MOVE_KEYS.map((k) => [k, MoveSpecSchema])) as Record<
        (typeof MOVE_KEYS)[number],
        typeof MoveSpecSchema
      >,
    )
    .strict();

const Unit01 = z.number().min(0).max(1);
export const MotionVectorSchema = z
  .object({
    energy: Unit01.describe("How fast and decisive. High: short durations and stiff springs."),
    bounce: Unit01.describe("How much things overshoot and settle. 0 is dead on."),
    precision: Unit01.describe(
      "How exact. High: straight lines and still holds. Low: arcs and a living hold.",
    ),
    weight: Unit01.describe("How heavy. High: long follow through and a slow camera."),
    rhythm: Unit01.describe("How spaced out cascades are. Low: nearly together."),
  })
  .strict()
  .describe(
    "The pack's motion personality. Every durational and physical default derives from it.",
  );
export type MotionVectorTokens = z.infer<typeof MotionVectorSchema>;

export const MotionPackSchema = z
  .object({
    schema: z.literal(1),
    vector: MotionVectorSchema,
    ...MotionTokensSchema.shape,
    entrance: moves().describe("What the preset auto does for each role and component."),
    exit: moves().describe("What an auto exit does."),
    transitions: z
      .array(z.string().min(1))
      .min(2)
      .describe("The transitions this pack allows, the first is its default."),
    transitionSec: z.number().min(0.2).max(1.4).describe("Default transition length."),
    camera: z
      .object({
        drift: z.number().min(0).max(0.1).describe("Share of the frame the slow drift travels."),
        pushIn: z.number().min(0).max(0.2).describe("Slow zoom over a scene, 0 for none."),
        parallax: z.number().min(0).max(1).describe("Depth separation in the 2.5D camera."),
      })
      .strict(),
    hold: z
      .object({
        beat: z.number().positive().describe("Seconds a scene holds after its text has settled."),
        wordsPerSecond: z.number().positive().max(6),
      })
      .strict(),
    shutter: z
      .number()
      .min(0)
      .max(360)
      .describe("Shutter angle in degrees for master motion blur, 0 for none."),
    techniques: z
      .object({
        follow: z
          .number()
          .min(0)
          .max(0.6)
          .describe(
            "Lead and follow: seconds the second of two hero elements waits after the first starts, so the eye can follow both. 0 turns it off.",
          ),
        accentBeat: z
          .number()
          .min(1)
          .max(1.25)
          .describe(
            "Emphasis beat: the scale the **accent** words swell to once their line has landed, 1 for none.",
          ),
        protection: z
          .number()
          .min(0)
          .max(1)
          .describe(
            "Text protection: strength of a soft contrast glow behind text, for packs whose grounds are busy. 0 for none.",
          ),
      })
      .strict()
      .default({ follow: 0, accentBeat: 1, protection: 0 })
      .describe("Professional techniques this pack applies by default (R1)."),
    craft: z
      .object({
        breath: z
          .number()
          .min(1)
          .max(1.12)
          .describe(
            "Breath: the scale a scene's lead element swells to, every couple of seconds, while the scene would otherwise hold perfectly still. 1 for none.",
          ),
        tidyExits: z
          .boolean()
          .describe("Tidy exits: an exit never starts before its entrance has finished."),
        easeCamera: z
          .boolean()
          .describe(
            "Eased camera: a camera move never runs at constant speed, a linear move is eased in and out.",
          ),
      })
      .strict()
      .default({ breath: 1, tidyExits: false, easeCamera: false })
      .describe("Three more techniques a pack applies by default (R2)."),
    lint: z
      .object({
        maxConcurrent: z
          .number()
          .int()
          .min(2)
          .max(12)
          .describe(
            "The most layers that may move at the same moment before `critique` says too busy.",
          ),
      })
      .strict()
      .default({ maxConcurrent: 4 })
      .describe("How much motion this pack's feel can carry at once."),
  })
  .strict();
export type MotionPack = z.infer<typeof MotionPackSchema>;

// ---- audio.json -------------------------------------------------------------------------------

export const AudioPackSchema = z
  .object({
    schema: z.literal(1),
    voice: z.string().min(1).describe("A voice id from `marketingagent voice --list`."),
    voiceSpeed: z.number().min(0.7).max(1.3),
    mood: z.enum(MUSIC_MOODS),
    bpm: z.number().min(60).max(160),
    energy: z.enum(ENERGY_PRESETS),
    sfx: z
      .object({
        density: z.enum(SFX_DENSITIES),
        set: z.enum(SFX_SETS).describe("The character of the sound effects."),
        material: z
          .enum(SFX_MATERIALS)
          .describe("What the effects are made of: glass, paper, synth, wood or digital."),
      })
      .strict(),
  })
  .strict();
export type AudioPack = z.infer<typeof AudioPackSchema>;

// ---- caption.json -----------------------------------------------------------------------------

export const CaptionPackSchema = z
  .object({
    schema: z.literal(1),
    style: z.enum(CAPTION_STYLES),
    position: z.enum(CAPTION_POSITIONS),
    font: z.enum(FONT_SLOTS),
    weight: z.number().int().min(100).max(900).optional(),
    size: z.number().positive().describe("Pixels at 1080."),
    case: z.enum(["none", "upper"]),
    tracking: z.number().min(-0.1).max(0.3),
    color: z.enum(["ink", "muted", "accent", "accent2"]),
    highlight: z.enum(["ink", "accent", "accent2"]),
    plate: z
      .object({
        fill: z.enum(["none", "ground", "surface", "accent"]),
        opacity: z.number().min(0).max(1),
        radius: z.number().min(0).max(1),
      })
      .strict(),
  })
  .strict();
export type CaptionPack = z.infer<typeof CaptionPackSchema>;

// ---- the whole pack ---------------------------------------------------------------------------

export const StylePackSchema = z
  .object({
    schema: z.literal(2),
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(1),
    description: z.string().min(1),
    mode: z.enum(["dark", "light"]),
    colors: ColorsSchema,
    fonts: TokensSchema.shape.fonts,
    type: TokensSchema.shape.type,
    typography: TokensSchema.shape.typography,
    scale: TokensSchema.shape.scale,
    grid: TokensSchema.shape.grid,
    shape: TokensSchema.shape.shape,
    ground: TokensSchema.shape.ground,
    texture: TokensSchema.shape.texture,
    finish: TokensSchema.shape.finish,
    motion: MotionPackSchema,
    audio: AudioPackSchema,
    caption: CaptionPackSchema,
  })
  .strict();
export type StylePack = z.infer<typeof StylePackSchema>;
export { ASPECT_KEYS, FONT_SLOTS, MOVE_KEYS };

/** What video.json may change about a pack. Every field is optional. */
const partialRole = RoleSpec.partial();
export const StyleOverridesSchema = z
  .object({
    colors: ColorsSchema.partial().optional(),
    fonts: z
      .object({
        display: FontSlot.partial().optional(),
        text: FontSlot.partial().optional(),
        accent: FontSlot.partial().optional(),
      })
      .strict()
      .optional(),
    type: z.object(roles(partialRole.optional())).strict().optional(),
    grid: z
      .object({
        "16:9": TokensSchema.shape.grid.shape["16:9"].partial().optional(),
        "9:16": TokensSchema.shape.grid.shape["9:16"].partial().optional(),
        "1:1": TokensSchema.shape.grid.shape["1:1"].partial().optional(),
      })
      .strict()
      .optional(),
    shape: TokensSchema.shape.shape.partial().optional(),
    ground: TokensSchema.shape.ground.partial().optional(),
    motion: z
      .object({
        duration: MotionTokensSchema.shape.duration.partial().optional(),
        ease: MotionTokensSchema.shape.ease.partial().optional(),
        stagger: MotionTokensSchema.shape.stagger.partial().optional(),
        overshoot: z.number().min(0).max(0.6).optional(),
        shutter: z.number().min(0).max(360).optional(),
      })
      .strict()
      .optional(),
    texture: TokensSchema.shape.texture.partial().optional(),
    finish: TokensSchema.shape.finish.partial().optional(),
  })
  .strict();
export type StyleOverrides = z.infer<typeof StyleOverridesSchema>;

/** The parts of a pack that can come from different packs. */
export const MIX_PARTS = [
  "type",
  "color",
  "motion",
  "shape",
  "finish",
  "audio",
  "caption",
] as const;
export type MixPart = (typeof MIX_PARTS)[number];

/** Take some parts of the look from other packs: the type of one, the colors of another. */
export const StyleMixSchema = z
  .object({
    type: z.string().optional().describe("Fonts, type scale, tracking and hanging punctuation."),
    color: z.string().optional().describe("Palette, ground pattern, texture and the color grade."),
    motion: z.string().optional().describe("Easing, durations, entrances, transitions, camera."),
    shape: z.string().optional().describe("Corner radius, strokes, depth and the grid."),
    finish: z.string().optional().describe("Grain, vignette, lens effects and depth of field."),
    audio: z.string().optional().describe("Voice, music mood and sound effect set."),
    caption: z.string().optional().describe("The caption style."),
  })
  .strict();
export type StyleMix = z.infer<typeof StyleMixSchema>;

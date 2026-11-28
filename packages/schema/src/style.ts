import { z } from "zod";
import { EASE_NAMES } from "./vocab.js";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6 digit hex color such as #0e0d0b");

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

const FontSlot = z
  .object({
    family: z.string().min(1).describe("Family name, as bundled in styles/fonts."),
    weight: z.number().int().min(100).max(900),
  })
  .strict();

const RoleSpec = z
  .object({
    font: z.enum(["display", "text"]).describe("Which font slot the role uses."),
    size: z
      .number()
      .positive()
      .describe("Pixels at a 1080 pixel short side. Scales with the canvas."),
    tracking: z.number().min(-0.2).max(0.5).describe("Letter spacing in em."),
    leading: z.number().min(0.8).max(2.2).describe("Line height as a multiple of size."),
    case: z.enum(["none", "upper"]),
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

export const TextureTokensSchema = z
  .object({
    grain: z.number().min(0).max(0.3),
    vignette: z.number().min(0).max(1),
  })
  .strict();

export const StylePackSchema = z
  .object({
    schema: z.literal(1),
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(1),
    description: z.string().optional(),
    mode: z.enum(["dark", "light"]),
    colors: ColorsSchema,
    fonts: z.object({ display: FontSlot, text: FontSlot }).strict(),
    type: z.object(roles(RoleSpec)).strict(),
    space: z
      .object({
        margin: z
          .number()
          .min(0)
          .max(0.2)
          .describe("Extra inset inside a frame, as a share of the short side."),
        gutter: z.number().min(0).describe("Grid gutter in pixels at a 1080 pixel short side."),
      })
      .strict(),
    motion: MotionTokensSchema,
    texture: TextureTokensSchema,
  })
  .strict();
export type StylePack = z.infer<typeof StylePackSchema>;

/** What video.json may change about a pack. Every field is optional. */
export const StyleOverridesSchema = z
  .object({
    colors: ColorsSchema.partial().optional(),
    fonts: z
      .object({ display: FontSlot.partial().optional(), text: FontSlot.partial().optional() })
      .strict()
      .optional(),
    type: z.object(roles(RoleSpec.partial().optional())).strict().optional(),
    space: z
      .object({ margin: z.number().min(0).max(0.2), gutter: z.number().min(0) })
      .partial()
      .strict()
      .optional(),
    motion: z
      .object({
        duration: z
          .object({
            fast: z.number().positive(),
            base: z.number().positive(),
            slow: z.number().positive(),
          })
          .partial()
          .strict()
          .optional(),
        ease: z.object({ enter: Ease, exit: Ease, move: Ease }).partial().strict().optional(),
        stagger: z
          .object({
            chars: z.number().min(0),
            words: z.number().min(0),
            lines: z.number().min(0),
            items: z.number().min(0),
          })
          .partial()
          .strict()
          .optional(),
        overshoot: z.number().min(0).max(0.6).optional(),
      })
      .strict()
      .optional(),
    texture: TextureTokensSchema.partial().optional(),
  })
  .strict();
export type StyleOverrides = z.infer<typeof StyleOverridesSchema>;

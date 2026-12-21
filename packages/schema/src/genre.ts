import { z } from "zod";
import { MUSIC_MOODS, SFX_DENSITIES } from "./vocab.js";

export const GENRE_IDS = [
  "product-launch",
  "app-demo",
  "explainer",
  "kinetic-type",
  "vertical-short",
  "data-story",
  "logo-sting",
  "code-walkthrough",
  "trailer",
  "comedy",
  "invitation",
] as const;
export type GenreId = (typeof GENRE_IDS)[number];

const seconds = z.number().positive();
const range = z
  .tuple([seconds, seconds])
  .refine(
    ([lo, hi]) => lo <= hi,
    "The first number of a range must not be larger than the second.",
  );

const Beat = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(2),
    purpose: z.string().min(10).describe("What this beat has to do for the viewer."),
    templates: z
      .array(z.string().min(1))
      .min(1)
      .describe("Scene templates that suit the beat, best first."),
    share: range.describe(
      "Share of the film's length this beat takes, as [min, max] fractions, for example [0.1, 0.2].",
    ),
    seconds: range.describe("How long the beat's scene runs, in seconds."),
    optional: z.boolean().optional(),
    hold: z
      .boolean()
      .optional()
      .describe(
        "The scene is meant to carry time (a logo holding on screen, a trailer title): the planner may stretch it to the end of its range even when the content is thin.",
      ),
    maxScenes: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "The most scenes this beat may take. 1 for a beat that says one thing (a hook, a call to action): a longer film gives it more time, never a second copy.",
      ),
    copy: z.string().optional().describe("How to write the words for this beat."),
  })
  .strict()
  .refine((b) => b.share.every((s) => s > 0 && s <= 1), "A share is a fraction between 0 and 1.");

const Hook = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string(),
    example: z.string(),
    why: z.string(),
  })
  .strict();

const ShotType = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    templates: z.array(z.string()).min(1),
    when: z.string(),
  })
  .strict();

export const GenrePlaybookSchema = z
  .object({
    schema: z.literal(1),
    id: z.enum(GENRE_IDS),
    title: z.string().min(3),
    summary: z.string().min(20),
    durations: z
      .object({
        default: seconds,
        allowed: z
          .array(seconds)
          .min(1)
          .describe("Lengths that work for this genre, shortest first."),
        note: z.string().optional(),
      })
      .strict()
      .refine(
        (d) => d.allowed.includes(d.default),
        "The default length must be one of the allowed lengths.",
      ),
    pacing: z
      .object({
        averageShotSeconds: range.describe("The average scene length that feels right."),
        minHoldSeconds: seconds.describe("The least any piece of text should hold still."),
        maxSceneSeconds: seconds,
        wordsPerSecond: z
          .number()
          .positive()
          .describe("How fast narration or on screen reading runs."),
        cutsOnBeat: z
          .boolean()
          .describe("Whether scene cuts should land on the music's beats (within 40 ms)."),
        deadAirSeconds: seconds.describe(
          "The longest stretch in which nothing moves and nothing new appears, before it reads as dead air.",
        ),
        freshSeconds: seconds
          .optional()
          .describe(
            "Feed genres: the longest stretch with no new element, word or cut before viewers swipe.",
          ),
        transitions: z
          .array(z.string())
          .describe("Transitions that suit the genre, most common first."),
        notes: z.string().optional(),
      })
      .strict(),
    timing: z
      .object({
        silenceBeforeHit: z
          .number()
          .min(0)
          .optional()
          .describe(
            "Seconds of silence (no music or effect above the floor) the film needs before a slam cut or a hit. A lint rule checks the finished mix.",
          ),
        breathBeforeReveal: range
          .optional()
          .describe("Seconds of near silence right before the title or the reveal."),
        holdAfterPunchline: range
          .optional()
          .describe("Seconds the picture holds after a punchline lands, so the laugh has room."),
        beatBeforePunchline: seconds
          .optional()
          .describe("Seconds of pause just before a punchline."),
        stingOnPunchline: z
          .boolean()
          .optional()
          .describe("Whether a short sound effect lands on the punchline."),
      })
      .strict()
      .optional()
      .describe(
        "Hard timing rules of the genre, in data. The lint checks them on the finished film.",
      ),
    beats: z.array(Beat).min(3),
    shotTypes: z.array(ShotType).min(2),
    hooks: z
      .array(Hook)
      .min(2)
      .describe("Ways to open. For short vertical films the first 1.5 seconds."),
    hookWindowSeconds: seconds.describe("How long the hook has to land."),
    voiceover: z
      .object({
        use: z.enum(["always", "usually", "optional", "never"]),
        why: z.string(),
        voice: z.string().optional().describe("A voice id from `voice --list`."),
        speed: z.number().min(0.7).max(1.4).optional(),
      })
      .strict(),
    music: z
      .object({
        mood: z.enum(MUSIC_MOODS),
        energy: z
          .string()
          .describe("The shape of the energy: a preset name or a plain description."),
        bpm: range,
        level: z.number().optional().describe("dB under the voice."),
      })
      .strict(),
    sfx: z.enum(SFX_DENSITIES),
    captions: z
      .object({
        default: z.enum(["on", "off", "optional"]),
        style: z.string().optional(),
        position: z.string().optional(),
      })
      .strict(),
    styles: z
      .object({
        recommended: z.array(z.string()).min(2),
        avoid: z.array(z.string()).optional(),
        why: z.string(),
      })
      .strict(),
    aspects: z
      .object({
        primary: z.enum(["16:9", "9:16", "1:1"]),
        also: z.array(z.enum(["16:9", "9:16", "1:1"])),
      })
      .strict(),
    assets: z
      .object({
        required: z.array(z.string()),
        optional: z.array(z.string()),
      })
      .strict(),
    script: z
      .object({
        formula: z
          .string()
          .describe("The named structure of the words, for example Problem, Agitate, Solve."),
        steps: z.array(z.string()).min(3),
        wordsPerScene: range,
      })
      .strict(),
    mistakes: z.array(z.string()).min(3),
    checklist: z
      .array(z.string())
      .min(3)
      .describe("What to look at in the sheet before calling it done."),
  })
  .strict();
export type GenrePlaybook = z.infer<typeof GenrePlaybookSchema>;

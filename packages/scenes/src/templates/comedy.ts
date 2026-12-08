import type { Layer } from "@marketingagent/schema";
import { CHARACTER_EXPRESSIONS, CHARACTER_GESTURES, CHARACTER_IDS } from "@marketingagent/schema";
import { z } from "zod";
import { anim, background, box, L, layer, title, Words } from "./kit.js";
import { defineTemplate } from "./types.js";

/**
 * The comedic short: two original characters who talk. Every template draws the same room (a wall
 * and a floor band), so shots cut together, and the characters stand where the captions are not.
 * Shot and reverse shot is two `comedy-single` scenes with the speaker on opposite sides: the
 * character on the right is mirrored, so both look toward the middle of the frame.
 */

const CharacterParam = z
  .object({
    character: z.enum(CHARACTER_IDS).describe("One of the six base characters."),
    speaker: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .optional()
      .describe("The speaker id on the voice lines this character says. Its mouth follows them."),
    expression: z.enum(CHARACTER_EXPRESSIONS).optional(),
    gesture: z
      .object({
        name: z.enum(CHARACTER_GESTURES),
        at: z.number().min(0).max(40).describe("Seconds from the start of the scene."),
      })
      .strict()
      .optional()
      .describe("One gesture, such as a shrug or a point."),
    seed: z.number().int().optional(),
  })
  .strict();
type CharacterSpec = z.infer<typeof CharacterParam>;

const Backdrop = z
  .enum(["lift", "ground", "accent", "accent2"])
  .optional()
  .describe("The wall colour. Use the same in every shot of a scene. Default lift.");

function room(tone: "lift" | "ground" | "accent" | "accent2" | undefined): Layer[] {
  return [
    background(tone ?? "lift"),
    layer(
      "floor",
      "shape",
      { kind: "rect", fill: "surface", opacity: 0.9, depth: "flat" },
      {
        layout: L(box(1, 12, 10, 3), box(1, 12, 10, 3), undefined, {
          overlap: true,
          frame: "full",
        }),
      },
    ),
  ];
}

function who(
  id: string,
  spec: CharacterSpec,
  at: ReturnType<typeof box>,
  tall: ReturnType<typeof box>,
  flip: boolean,
  delay: number,
): Layer {
  return layer(
    id,
    "character",
    {
      character: spec.character,
      ...(spec.speaker ? { speaks: spec.speaker } : {}),
      expression: spec.expression ?? "neutral",
      flip,
      seed: spec.seed ?? 1,
      actions: [
        { at: 0, look: [0.55, 0] },
        ...(spec.gesture ? [{ at: spec.gesture.at, gesture: spec.gesture.name }] : []),
      ],
    },
    {
      in: anim("fade", delay, { duration: 0.2 }),
      layout: L(at, tall, undefined, { valign: "end", overlap: true, frame: "full" }),
    },
  );
}

// ---- two shot ----------------------------------------------------------------------------------

const TwoShotParams = z
  .object({
    left: CharacterParam,
    right: CharacterParam,
    backdrop: Backdrop,
    duration: z.number().min(1).max(30).optional().describe("Seconds. Default 5."),
  })
  .strict();

export const comedyTwoShot = defineTemplate({
  id: "comedy-two-shot",
  genre: "comedy",
  title: "Two shot",
  description: "Both characters in the room, facing each other, each with their own voice.",
  use: "Opens a scene and sets up who is talking to whom. Cut to singles for the jokes.",
  params: TwoShotParams,
  example: {
    left: { character: "mo", speaker: "mo", expression: "happy" },
    right: { character: "bix", speaker: "bix", gesture: { name: "shrug", at: 2.5 } },
  },
  expand(p) {
    const duration = p.duration ?? 5;
    return {
      layers: [
        ...room(p.backdrop),
        who("left", p.left, box(2, 5, 1, 10), box(1, 12, 3, 5), false, 0),
        who(
          "right",
          { ...p.right, seed: p.right.seed ?? 2 },
          box(7, 5, 1, 10),
          box(1, 12, 3, 5),
          true,
          0,
        ),
      ],
      duration,
      camera: {
        moves: [{ at: 0, duration, to: { zoom: 1.03 }, ease: "drift" }],
      },
    };
  },
});

// ---- single ------------------------------------------------------------------------------------

const SingleParams = z
  .object({
    character: CharacterParam,
    side: z
      .enum(["left", "right"])
      .optional()
      .describe("Which side of the frame it stands on. Alternate sides for shot and reverse shot."),
    backdrop: Backdrop,
    duration: z.number().min(0.6).max(30).optional().describe("Seconds. Default 4."),
  })
  .strict();

export const comedySingle = defineTemplate({
  id: "comedy-single",
  genre: "comedy",
  title: "Single",
  description: "One character, large, speaking or listening, with a slow push in.",
  use: "The shot of whoever is talking. For shot and reverse shot, put the next speaker on the other side.",
  params: SingleParams,
  example: {
    character: { character: "juno", speaker: "juno", expression: "worried" },
    side: "left",
  },
  expand(p) {
    const duration = p.duration ?? 4;
    const right = p.side === "right";
    const at = right ? box(5, 6, 1, 10) : box(2, 6, 1, 10);
    return {
      layers: [...room(p.backdrop), who("speaker", p.character, at, box(1, 12, 2, 6), right, 0)],
      duration,
      camera: {
        moves: [{ at: 0, duration, to: { zoom: 1.05 }, ease: "drift" }],
      },
    };
  },
});

// ---- reaction ----------------------------------------------------------------------------------

const ReactionParams = z
  .object({
    character: CharacterParam,
    side: z.enum(["left", "right"]).optional(),
    backdrop: Backdrop,
    duration: z.number().min(0.5).max(12).optional().describe("Seconds. Default 1.6."),
  })
  .strict();

export const comedyReaction = defineTemplate({
  id: "comedy-reaction",
  genre: "comedy",
  title: "Reaction",
  description: "The listener takes it in: a look, a held expression and perhaps a small gesture.",
  use: "The beat before a punchline, and the hold after it. A look is often funnier than a line.",
  params: ReactionParams,
  example: {
    character: { character: "pip", expression: "surprised", gesture: { name: "recoil", at: 0.3 } },
    side: "right",
    duration: 1.8,
  },
  expand(p) {
    const duration = p.duration ?? 1.6;
    const right = p.side === "right";
    const at = right ? box(5, 6, 1, 10) : box(2, 6, 1, 10);
    return {
      layers: [...room(p.backdrop), who("listener", p.character, at, box(1, 12, 2, 6), right, 0)],
      duration,
      camera: {
        moves: [{ at: 0, duration, to: { zoom: 1.07 }, ease: "inOut" }],
      },
    };
  },
});

// ---- title -------------------------------------------------------------------------------------

const TitleParams = z
  .object({
    title: Words("The name of the short, or the tag line at the end.", 60),
    character: CharacterParam.optional(),
    backdrop: Backdrop,
    duration: z.number().min(1.5).max(10).optional().describe("Seconds. Default 3."),
  })
  .strict();

export const comedyTitle = defineTemplate({
  id: "comedy-title",
  genre: "comedy",
  title: "Title or tag card",
  description: "A title in big type, with one character beside it who reacts to it.",
  use: "The first shot, or the last: the title, the tag line, the sign off.",
  params: TitleParams,
  example: { title: "Please insert coffee", character: { character: "bix", expression: "happy" } },
  expand(p) {
    const duration = p.duration ?? 3;
    const layers: Layer[] = [
      ...room(p.backdrop),
      title("words", p.title, {
        color: "ink",
        align: p.character ? "left" : "center",
        balance: true,
        scale: 0.8,
        fit: "shrink" as const,
        in: anim("pop", 0.1, { duration: 0.4, ease: "backOut" }),
        layout: L(p.character ? box(1, 7, 2, 6) : box(1, 12, 3, 5), box(1, 12, 2, 4), undefined, {
          valign: "center",
        }),
      }),
    ];
    if (p.character) {
      layers.push(who("mascot", p.character, box(8, 5, 1, 10), box(1, 12, 6, 4), true, 0.3));
    }
    return { layers, duration };
  },
});

export const COMEDY_TEMPLATES = [comedyTwoShot, comedySingle, comedyReaction, comedyTitle];

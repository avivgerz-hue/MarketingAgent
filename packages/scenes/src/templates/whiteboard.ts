import type { Layer } from "@marketingagent/schema";
import { z } from "zod";
import { anim, background, box, L, layer, text, title, Words } from "./kit.js";
import { defineTemplate } from "./types.js";

/**
 * The whiteboard: a heading and a few points written by a hand with a marker. Nothing fades in.
 * Every word is written at a steady speed and every shape is drawn stroke by stroke, and the hand
 * follows the pen tip. Timing comes from the amount of ink: long words take longer than short ones.
 */

const MARKS = {
  check: "M 8 55 L 36 84 L 92 14",
  circle: "M 50 6 C 82 4 96 30 92 56 C 88 84 58 96 34 90 C 8 82 2 52 12 30 C 22 10 40 6 50 6",
  arrow: "M 4 50 L 94 50 M 68 24 L 96 50 L 68 76",
  underline: "M 2 62 C 30 50 70 70 98 48",
} as const;

const Point = z
  .object({
    text: Words("One short line, written by hand.", 60),
    mark: z
      .enum(["check", "circle", "arrow", "underline"])
      .optional()
      .describe("What is drawn beside it. Default check."),
  })
  .strict();

const Params = z
  .object({
    title: Words("The heading, written first.", 48),
    points: z.array(Point).min(1).max(4),
    hand: z.boolean().optional().describe("Show the hand that draws. Default true."),
    color: z
      .enum(["ink", "accent", "accent2"])
      .optional()
      .describe("The marker for the points. Default accent."),
    seed: z.number().int().optional(),
  })
  .strict();

/** Seconds to write a line: about 14 letters a second, never less than a short word needs. */
export function writeSeconds(text: string): number {
  return Math.round(Math.max(0.7, text.length * 0.072) * 100) / 100;
}

export const whiteboardBoard = defineTemplate({
  id: "whiteboard-board",
  genre: "explainer",
  title: "Whiteboard, written by hand",
  description:
    "A heading and up to four points written with a marker by a hand that follows the pen, each with a check, circle, arrow or underline drawn beside it.",
  use: "Explaining a few ideas the way a teacher does at a board. Works in every style pack; in whiteboard-sketch it is at home. Keep each point under eight words.",
  params: Params,
  example: {
    title: "How it works",
    points: [
      { text: "You write the idea", mark: "check" },
      { text: "The agent draws it", mark: "arrow" },
      { text: "You share the video", mark: "circle" },
    ],
  },
  expand(p) {
    const color = p.color ?? "accent";
    const layers: Layer[] = [background("ground")];
    const follows: string[] = [];
    let t = 0.5;
    const headSeconds = writeSeconds(p.title);
    layers.push(
      title("heading", p.title, {
        color: "ink",
        align: "left",
        fit: "shrink" as const,
        scale: 0.55,
        in: anim("pen", t, { duration: headSeconds, ease: "drift" }),
        layout: L(box(2, 10, 1, 2), box(1, 12, 2, 2), undefined, { valign: "center" }),
      }),
    );
    follows.push("heading");
    t += headSeconds + 0.5;
    const rows = p.points.length;
    const top = 4;
    const span = Math.max(2, Math.floor(8 / rows));
    p.points.forEach((point, i) => {
      const row = top + i * span;
      const mark = point.mark ?? "check";
      const markSeconds = mark === "arrow" ? 0.6 : 0.5;
      layers.push(
        layer(
          `mark${i}`,
          "shape",
          { kind: "path", d: MARKS[mark], stroke: color, strokeWidth: 9 },
          {
            in: anim("pen", t, { duration: markSeconds, ease: "drift" }),
            layout: L(box(2, 1, row, 2), box(1, 2, row, 2), undefined, { valign: "center" }),
          },
        ),
      );
      follows.push(`mark${i}`);
      t += markSeconds + 0.2;
      const seconds = writeSeconds(point.text);
      layers.push(
        text(`point${i}`, point.text, {
          role: "subhead",
          color: "ink",
          align: "left",
          fit: "shrink" as const,
          in: anim("pen", t, { duration: seconds, ease: "drift" }),
          layout: L(box(4, 8, row, 2), box(3, 9, row, 2), undefined, { valign: "center" }),
        }),
      );
      follows.push(`point${i}`);
      t += seconds + 0.45;
    });
    if (p.hand ?? true) {
      layers.push(layer("hand", "hand", { follows, color, seed: p.seed ?? 5 }, {}));
    }
    return { layers, duration: Math.round((t + 2.2) * 10) / 10 };
  },
});

export const WHITEBOARD_TEMPLATES = [whiteboardBoard];

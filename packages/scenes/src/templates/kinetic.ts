import { z } from "zod";
import {
  anim,
  background,
  box,
  enter,
  holdBeats,
  inkOn,
  L,
  type LocalTime,
  layer,
  localTime,
  paceGap,
  shift,
  ToneParam,
  text,
  timeOf,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

/** Stacked type: each line fills the width, one after another. */
const kineticStack = defineTemplate({
  id: "kinetic-stack",
  genre: "kinetic-type",
  title: "Kinetic stack",
  description: "Two to six lines stacked and set to fill the width, each landing on its own beat.",
  use: "The classic kinetic type scene. Give each line an `at` from the voice markers. Make one line the accent. Short lines of one to three words fill best.",
  params: z
    .object({
      lines: z
        .array(
          z
            .object({
              text: Words("One to three words.", 40),
              at: localTime.optional(),
              accent: z.boolean().optional().describe("Set this line in the accent color."),
              weight: z
                .number()
                .int()
                .min(100)
                .max(900)
                .optional()
                .describe("Bolder or lighter than the pack's own."),
            })
            .strict(),
        )
        .min(2)
        .max(6),
      align: z.enum(["left", "center"]).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: { lines: [{ text: "Make" }, { text: "motion", accent: true }, { text: "matter" }] },
  expand(p) {
    const ink = inkOn(p.tone);
    const n = p.lines.length;
    // Rows go to the lines in proportion to their length, so a long word and a short one both
    // come out as wide as the frame allows. Every line gets at least two rows.
    const weights = p.lines.map((l) => Math.max(3, l.text.replace(/\*\*/g, "").length));
    const total = weights.reduce((a, b) => a + b, 0);
    const spare = 12 - 2 * n;
    const raw = weights.map((w) => (w / total) * Math.max(0, spare));
    const rowsOf = raw.map((r) => 2 + Math.floor(r));
    let left = 12 - rowsOf.reduce((a, b) => a + b, 0);
    [...raw.keys()]
      .sort((a, b) => ((raw[b] ?? 0) % 1) - ((raw[a] ?? 0) % 1))
      .forEach((i) => {
        if (left > 0) {
          rowsOf[i] = (rowsOf[i] ?? 0) + 1;
          left -= 1;
        }
      });
    const starts = rowsOf.map((_, i) => 1 + rowsOf.slice(0, i).reduce((a, b) => a + b, 0));
    const align = p.align ?? "left";
    const layers = [background(p.tone)];
    p.lines.forEach((line, i) => {
      layers.push(
        title(`line-${i + 1}`, line.text, {
          role: "display",
          scale: 3,
          color: line.accent ? (p.tone === "accent" ? "ink" : "accent") : ink.color,
          align,
          fit: "fill",
          maxLines: 1,
          ...(line.weight ? { weight: line.weight } : {}),
          layout: L(
            box(1, 12, starts[i] ?? 1, rowsOf[i] ?? 2),
            box(1, 12, starts[i] ?? 1, rowsOf[i] ?? 2),
            undefined,
            { valign: "center", overlap: true },
          ),
          in: enter(timeOf(line.at, i, 0.15, 0.55)),
        }),
      );
    });
    return { layers };
  },
});

/** One word at a time, each punched in and gone when the next arrives. */
const scalePunch = defineTemplate({
  id: "scale-punch",
  genre: "kinetic-type",
  title: "Scale punch",
  description: "One huge word at a time, punched in on its beat and replaced by the next.",
  use: "Rapid emphasis: a sentence delivered one word per beat. Time each word to the voice. Two to ten words.",
  params: z
    .object({
      words: z
        .array(
          z
            .object({
              text: Words("One word, or two short ones.", 24),
              at: localTime.optional(),
              accent: z.boolean().optional(),
            })
            .strict(),
        )
        .min(2)
        .max(10),
      alternate: z
        .boolean()
        .optional()
        .describe("Alternate ink and accent. Default: only words marked accent are accent."),
      gap: z
        .number()
        .min(0.15)
        .max(2)
        .optional()
        .describe("Seconds per word when `at` is not given. Default 0.5."),
      tone: ToneParam,
    })
    .strict(),
  example: { words: [{ text: "Fast" }, { text: "Simple" }, { text: "Yours", accent: true }] },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    // Without a gap of its own, the words spread over the scene (up to a second a word, so each is
    // read) instead of finishing in the first second and leaving the rest of the scene still.
    // A word needs a beat to land and then its reading time (about 0.6 s a word, twice over). The
    // scene's length is shared out by those needs; a gap of the template's own wins when given.
    const need = p.words.map((w) => 0.45 + 0.6 * w.text.trim().split(/\s+/).length);
    const lead = need.slice(0, -1);
    const fits =
      scene.seconds === undefined || lead.length === 0
        ? 1
        : Math.min(1.35, Math.max(0.5, (scene.seconds - 1.2) / lead.reduce((a, b) => a + b, 0)));
    let clock = 0.1;
    const times = p.words.map((w, i) => {
      const at = Math.round(clock * 1000) / 1000;
      clock += (need[i] ?? 1) * fits;
      return p.gap !== undefined ? timeOf(w.at, i, 0.1, p.gap) : timeOf(w.at, i, at, 0);
    });
    const layers = [background(p.tone)];
    p.words.forEach((word, i) => {
      const last = i === p.words.length - 1;
      const accent = word.accent ?? (p.alternate ? i % 2 === 1 : false);
      layers.push(
        title(`word-${i + 1}`, word.text, {
          role: "display",
          scale: 4,
          color: accent ? (p.tone === "accent" ? "ink" : "accent") : ink.color,
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 12), box(1, 12, 1, 12), undefined, {
            valign: "center",
            overlap: true,
          }),
          in: anim("punch", times[i] as LocalTime, { unit: "block", duration: 0.35, scale: 1.5 }),
          ...(last
            ? {
                // The last word stays on screen to the end of the scene: it beats again while it waits.
                ...(typeof times[i] === "number" &&
                holdBeats(scene.seconds, times[i] + 1.4).length > 0
                  ? {
                      during: holdBeats(scene.seconds, (times[i] as number) + 1.4).map((at) =>
                        anim("bump", at, { duration: 0.5, scale: 1.08 }),
                      ),
                    }
                  : {}),
              }
            : {
                out: anim("fade", shift(times[i + 1] as LocalTime, -0.04), {
                  duration: 0.04,
                  unit: "block",
                }),
              }),
        }),
      );
    });
    return { layers };
  },
});

/** Word swap: a fixed lead-in and a word that keeps changing. */
const wordSwap = defineTemplate({
  id: "word-swap",
  genre: "kinetic-type",
  title: "Word swap",
  description: "A fixed phrase and one word that swaps through a list, rising through a mask.",
  use: "For lists said fast: 'We make it fast / simple / yours'. Three to six words, an interval of 0.6 to 1.2 seconds.",
  params: z
    .object({
      lead: Words("The fixed words above the swapping one.", 50),
      words: z.array(Words("A word to swap in.", 24)).min(2).max(7),
      interval: z
        .number()
        .min(0.3)
        .max(3)
        .optional()
        .describe("Seconds each word stays. Default 0.8."),
      tail: Words("A fixed line below.", 60).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    lead: "Software that feels",
    words: ["fast", "calm", "yours"],
    tail: "That is the whole idea.",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const interval = p.interval ?? 0.8;
    const layers = [
      background(p.tone),
      title("lead", p.lead, {
        role: "headline",
        scale: 1.1,
        color: ink.color,
        align: "center",
        fit: "fill",
        maxLines: 2,
        layout: L(box(1, 12, 3, 3), box(1, 12, 4, 2), undefined, { valign: "end" }),
        in: enter(0),
      }),
      layer(
        "swap",
        "list",
        {
          items: p.words,
          stack: true,
          marker: "none",
          role: "display",
          scale: 1.5,
          color: p.tone === "accent" ? "ink" : "accent",
        },
        {
          layout: L(box(1, 12, 6, 3), box(1, 12, 6, 3), undefined, {
            align: "center",
            valign: "center",
          }),
          in: anim("swap", 0.4, { unit: "items", stagger: interval, duration: 0.45, mask: true }),
        },
      ),
    ];
    if (p.tail) {
      layers.push(
        text("tail", p.tail, {
          role: "subhead",
          color: ink.muted,
          align: "center",
          maxLines: 2,
          layout: L(box(1, 12, 10, 2), box(1, 12, 10, 2), undefined, { valign: "start" }),
          in: enter(0.4 + interval * p.words.length),
        }),
      );
    }
    return { layers };
  },
});

/** Split screen: two halves in two colors, a statement in each. */
const splitScreen = defineTemplate({
  id: "split-screen",
  genre: "kinetic-type",
  title: "Split screen",
  description: "The frame splits in two colored halves (stacked in 9:16) with a statement on each.",
  use: "Contrast: before and after, this and that, old and new. Few words per half. The halves wipe in from opposite sides.",
  params: z
    .object({
      left: z
        .object({
          text: Words("The left statement.", 40),
          tone: z.enum(["accent", "accent2", "ink", "surface"]).optional(),
        })
        .strict(),
      right: z
        .object({
          text: Words("The right statement.", 40),
          tone: z.enum(["accent", "accent2", "ink", "surface"]).optional(),
        })
        .strict(),
      versus: Words("A small word on the seam, for example vs.", 8).optional(),
    })
    .strict(),
  example: {
    left: { text: "Slow", tone: "ink" },
    right: { text: "**Fast**", tone: "accent" },
    versus: "vs",
  },
  expand(p, scene) {
    const fillOf = (t: string | undefined, fallback: "accent" | "ink") => t ?? fallback;
    const onTone = (t: string) => (t === "surface" ? "ink" : "ground");
    const lt = fillOf(p.left.tone, "ink");
    const rt = fillOf(p.right.tone, "accent");
    const layers = [
      background("ground"),
      layer(
        "left-panel",
        "shape",
        { kind: "rect", fill: lt, radius: 0 },
        {
          layout: L(box(1, 6, 1, 12), box(1, 12, 1, 6), undefined, {
            frame: "full",
            overlap: true,
          }),
          in: anim("grow", 0, { duration: 0.6, direction: "right", ease: "outExpo" }),
        },
      ),
      layer(
        "right-panel",
        "shape",
        { kind: "rect", fill: rt, radius: 0 },
        {
          layout: L(box(7, 6, 1, 12), box(1, 12, 7, 6), undefined, {
            frame: "full",
            overlap: true,
          }),
          in: anim("grow", 0.15, { duration: 0.6, direction: "left", ease: "outExpo" }),
        },
      ),
      title("left-text", p.left.text, {
        role: "display",
        scale: 1.6,
        color: onTone(lt),
        emphasis: lt === "ink" ? "accent" : "ground",
        align: "center",
        fit: "fill",
        maxLines: 3,
        layout: L(box(1, 4, 3, 8), box(1, 12, 2, 4), undefined, {
          frame: "title",
          valign: "center",
          overlap: true,
        }),
        in: enter(0.5),
        during: holdBeats(scene.seconds, 2.2).map((at) =>
          anim("bump", at, { duration: 0.6, scale: 1.04 }),
        ),
      }),
      title("right-text", p.right.text, {
        role: "display",
        scale: 1.6,
        color: onTone(rt),
        emphasis: rt === "ink" ? "accent" : "ground",
        align: "center",
        fit: "fill",
        maxLines: 3,
        layout: L(box(9, 4, 3, 8), box(1, 12, 8, 4), undefined, {
          frame: "title",
          valign: "center",
          overlap: true,
        }),
        in: enter(0.8),
        during: holdBeats(scene.seconds, 3.1).map((at) =>
          anim("bump", at, { duration: 0.6, scale: 1.04 }),
        ),
      }),
    ];
    if (p.versus) {
      layers.push(
        layer(
          "seam",
          "shape",
          { kind: "ellipse", fill: "ground" },
          {
            layout: L(box(6, 2, 6, 1), box(5, 4, 6, 1), undefined, {
              frame: "full",
              align: "center",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 1.1, { duration: 0.5 }),
          },
        ),
        text("versus", p.versus, {
          role: "subhead",
          color: "ink",
          align: "center",
          fit: "fill",
          maxLines: 1,
          layout: L(box(6, 2, 6, 1), box(5, 4, 6, 1), undefined, {
            frame: "full",
            align: "center",
            valign: "center",
            overlap: true,
          }),
          in: enter(1.2),
        }),
      );
    }
    return { layers };
  },
});

const PATHS = {
  arc: "M 10 78 Q 50 10 90 78",
  wave: "M 8 52 C 22 16 36 16 50 52 C 64 88 78 88 92 52",
  diagonal: "M 10 86 C 32 78 60 32 90 14",
  loop: "M 10 70 C 30 94 60 94 70 60 C 78 28 40 18 32 46 C 28 62 55 72 90 42",
} as const;

/** Along a path: text set on a curve while the curve draws itself. */
const alongPath = defineTemplate({
  id: "along-path",
  genre: "kinetic-type",
  title: "Text along a path",
  description:
    "Text set along an arc, wave, diagonal or loop, with the curve drawing itself beneath it.",
  use: "A flourish for one short phrase, a transition between ideas or a title with energy. Keep it to eight words.",
  params: z
    .object({
      text: Words("The phrase. Short enough to fit along the curve.", 60),
      shape: z.enum(["arc", "wave", "diagonal", "loop"]).optional(),
      showPath: z.boolean().optional().describe("Draw the curve itself. Default: yes."),
      tone: ToneParam,
    })
    .strict(),
  example: { text: "everything in motion", shape: "wave" },
  expand(p) {
    const ink = inkOn(p.tone);
    const d = PATHS[p.shape ?? "wave"];
    const layers = [background(p.tone)];
    const area = L(box(1, 12, 2, 10), box(1, 12, 3, 8), undefined, { overlap: true });
    if (p.showPath !== false) {
      layers.push(
        layer(
          "curve",
          "shape",
          { kind: "path", d, stroke: "accent", strokeWidth: 8, fill: undefined },
          {
            layout: area,
            in: anim("draw", 0, { duration: 1.1, ease: "inOut" }),
          },
        ),
      );
    }
    layers.push(
      title("phrase", p.text, {
        role: "headline",
        scale: 1.3,
        color: ink.color,
        emphasis: ink.emphasis,
        path: d,
        fit: "fill",
        layout: area,
        in: anim("rise", 0.3, { unit: "chars", stagger: 0.035, duration: 0.5 }),
      }),
    );
    return { layers };
  },
});

/** Statement reveal: one sentence, word by word, with the key words lit. */
const statementReveal = defineTemplate({
  id: "statement-reveal",
  genre: "kinetic-type",
  title: "Statement reveal",
  description: "A sentence that arrives word by word with its key words in the accent color.",
  use: "A line of narration shown as type. Mark the key words with **double asterisks**. Slow the stagger for a thoughtful line, speed it up for a punchy one.",
  params: z
    .object({
      text: Words("The sentence. **Mark** the key words.", 140),
      stagger: z
        .number()
        .min(0.03)
        .max(0.6)
        .optional()
        .describe("Seconds between words. Default 0.12."),
      at: localTime.optional(),
      align: z.enum(["left", "center"]).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: { text: "Every **frame** is a pure function of **time**.", stagger: 0.14 },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    const align = p.align ?? "left";
    // A statement that has landed and is held for a long time swells once or twice, so the beat
    // does not go still while the music goes on.
    const start = typeof p.at === "number" ? p.at : 0.2;
    const landed = start + (p.stagger ?? 0.12) * p.text.split(/\s+/).length + 0.5;
    const beats = holdBeats(scene.seconds, landed + 1.2, 2.4).filter(
      () => (scene.seconds ?? 0) > 4.8,
    );
    return {
      layers: [
        background(p.tone),
        title("statement", p.text, {
          role: "display",
          scale: 3.2,
          color: ink.color,
          emphasis: ink.emphasis,
          align,
          fit: "fill",
          maxLines: 6,
          layout: L(box(1, 11, 2, 10), box(1, 12, 2, 10), undefined, { valign: "center" }),
          in: anim("rise", p.at ?? 0.2, {
            unit: "words",
            stagger: p.stagger ?? 0.12,
            duration: 0.5,
          }),
          ...(beats.length > 0
            ? { during: beats.map((at) => anim("bump", at, { duration: 0.35, scale: 1.03 })) }
            : {}),
        }),
      ],
    };
  },
});

export const KINETIC_TEMPLATES = [
  kineticStack,
  scalePunch,
  wordSwap,
  splitScreen,
  alongPath,
  statementReveal,
];

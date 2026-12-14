import { z } from "zod";
import {
  anim,
  background,
  box,
  enter,
  inkOn,
  L,
  layer,
  ToneParam,
  text,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

/**
 * Vertical scenes keep their content in the social frame (clear of the platform's buttons and
 * profile bar) and out of the bottom rows, where captions sit.
 */

/** Hook card: the first second and a half decide everything. */
const hookCard = defineTemplate({
  id: "hook-card",
  genre: "vertical-short",
  title: "Hook card",
  description:
    "The opening card of a short: a bold claim, question or POV in huge type, on screen from the first frame.",
  use: "Always scene one. Three hook patterns work: a surprising claim ('You are charging too little'), a question the viewer answers in their head, or a 'POV:' that puts them inside a situation. Eight words at most. Nothing fades in slowly.",
  params: z
    .object({
      hook: Words("The hook. **Mark** the sting.", 80),
      tag: Words("A small label above: POV, Wait, Stop, 3 mistakes.", 24).optional(),
      pattern: z
        .enum(["claim", "question", "pov"])
        .optional()
        .describe("Only changes the default tag and the energy."),
      tone: ToneParam,
    })
    .strict(),
  example: {
    pattern: "claim",
    tag: "Stop scrolling",
    hook: "Your videos are **too slow**",
    tone: "accent",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const solid = p.tone === "accent" || p.tone === "accent2" || p.tone === "ink";
    const tag = p.tag ?? (p.pattern === "pov" ? "POV" : undefined);
    const layers = [background(p.tone ?? "ground")];
    if (tag) {
      layers.push(
        layer(
          "tag-pill",
          "shape",
          { kind: "rect", fill: solid ? "ground" : "accent", radius: 0.5 },
          {
            layout: L(box(1, 4, 2, 1), box(1, 6, 1, 1), undefined, {
              social: true,
              align: "start",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 0, { duration: 0.25 }),
          },
        ),
        text("tag", tag, {
          role: "label",
          scale: 1.1,
          color: solid
            ? p.tone === "ink"
              ? "ink"
              : p.tone === "accent2"
                ? "accent2"
                : "accent"
            : "ground",
          align: "center",
          fit: "fill",
          maxLines: 1,
          layout: L(box(1, 4, 2, 1), box(1, 6, 1, 1), undefined, {
            social: true,
            align: "start",
            valign: "center",
            overlap: true,
          }),
          in: enter(0.05, { duration: 0.2 }),
        }),
      );
    }
    layers.push(
      title("hook", p.hook, {
        role: "display",
        scale: 2.4,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 5,
        layout: L(box(1, 11, 3, 8), box(1, 12, 2, 6), undefined, {
          social: true,
          valign: "center",
        }),
        in: anim("punch", 0, { unit: "words", stagger: 0.07, duration: 0.3, scale: 1.4 }),
      }),
    );
    return { layers };
  },
});

/** Beat card: one point of the short, numbered. */
const beatCard = defineTemplate({
  id: "beat-card",
  genre: "vertical-short",
  title: "Beat card",
  description:
    "One punchy point: an optional number or icon, a few big words and a small line of support.",
  use: "The body of a short, one card per point, two to three seconds each. Keep the headline under seven words and the support line at four or fewer (a three second card holds about four words twice). A number badge makes a countdown or a list feel finished.",
  params: z
    .object({
      number: z.number().int().min(1).max(99).optional().describe("A badge: 1, 2, 3."),
      icon: z.string().optional().describe("An icon instead of a number."),
      headline: Words("The point.", 70),
      support: Words(
        "One small line of support: four words at most in a three second card, because a viewer reads it twice at about 0.6 s a word.",
        100,
      ).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    number: 1,
    headline: "Cut the **first three seconds**",
    support: "Start on the answer, not the setup.",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const solid = p.tone === "accent" || p.tone === "accent2" || p.tone === "ink";
    const layers = [background(p.tone ?? "ground")];
    if (p.number !== undefined || p.icon) {
      layers.push(
        layer(
          "badge",
          "shape",
          { kind: "ellipse", fill: solid ? "ground" : "accent" },
          {
            layout: L(box(1, 2, 3, 2), box(1, 3, 1, 2), undefined, {
              social: true,
              align: "start",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 0, { duration: 0.35 }),
          },
        ),
      );
      if (p.icon) {
        layers.push(
          layer(
            "badge-icon",
            "icon",
            { name: p.icon, color: solid ? "accent" : "ground", strokeWidth: 2.2 },
            {
              layout: L(box(1, 2, 3, 2), box(1, 3, 1, 2), undefined, {
                social: true,
                align: "center",
                valign: "center",
                overlap: true,
              }),
              in: anim("pop", 0.1, { duration: 0.35 }),
            },
          ),
        );
      } else {
        layers.push(
          title("badge-number", String(p.number), {
            role: "headline",
            color: solid
              ? p.tone === "ink"
                ? "ink"
                : p.tone === "accent2"
                  ? "accent2"
                  : "accent"
              : "ground",
            align: "center",
            fit: "fill",
            maxLines: 1,
            layout: L(box(1, 2, 3, 2), box(1, 3, 1, 2), undefined, {
              social: true,
              align: "center",
              valign: "center",
              overlap: true,
            }),
            in: enter(0.05, { duration: 0.3 }),
          }),
        );
      }
    }
    const hasBadge = p.number !== undefined || Boolean(p.icon);
    // Lead and follow (R1): the badge lands, then the words. Two big moves at once split the eye.
    const wordsAt = hasBadge ? 0.4 : 0.1;
    layers.push(
      title("headline", p.headline, {
        role: "display",
        scale: 2,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 5,
        layout: L(
          box(hasBadge ? 4 : 1, hasBadge ? 9 : 12, 3, p.support ? 5 : 7),
          box(1, 12, hasBadge ? 3 : 1, p.support ? 3 : 5),
          undefined,
          { social: true, valign: "center" },
        ),
        in: anim("punch", wordsAt, { unit: "words", stagger: 0.06, duration: 0.3, scale: 1.3 }),
      }),
    );
    if (p.support) {
      layers.push(
        text("support", p.support, {
          role: "subhead",
          scale: 0.8,
          color: ink.muted,
          fit: "fill",
          maxLines: 3,
          layout: L(box(hasBadge ? 4 : 1, hasBadge ? 9 : 12, 8, 2), box(1, 12, 6, 2), undefined, {
            social: true,
            valign: "start",
          }),
          in: enter(wordsAt + 0.8),
        }),
      );
    }
    return { layers };
  },
});

/** Loop card: ends on the hook again, so the short replays seamlessly. */
const loopCard = defineTemplate({
  id: "loop-card",
  genre: "vertical-short",
  title: "Loop card",
  description:
    "The last card: it sets the hook up again as a question or a half sentence, so the replay flows into the first frame.",
  use: "End a short that should loop. Write the last line so it leads into the hook ('...and that is why' into 'Your videos are too slow'). Do not add a call to action; the replay is the call.",
  params: z
    .object({
      text: Words("The closing line, written to flow into the hook.", 80),
      hook: Words(
        "The hook text again, shown dimmed beneath, so the loop reads as one piece.",
        80,
      ).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    text: "And that is exactly why...",
    hook: "Your videos are **too slow**",
    tone: "accent",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const layers = [
      background(p.tone ?? "ground"),
      title("closing", p.text, {
        role: "display",
        scale: 2,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 4,
        layout: L(box(1, 11, 3, p.hook ? 4 : 7), box(1, 12, 1, p.hook ? 4 : 6), undefined, {
          social: true,
          valign: "center",
        }),
        in: anim("punch", 0, { unit: "words", stagger: 0.07, duration: 0.3, scale: 1.3 }),
      }),
    ];
    if (p.hook) {
      layers.push(
        title("echo", p.hook, {
          role: "headline",
          color: ink.muted,
          emphasis: ink.muted,
          fit: "fill",
          maxLines: 3,
          layout: L(box(1, 11, 8, 3), box(1, 12, 6, 2), undefined, {
            social: true,
            valign: "start",
          }),
          in: enter(0.5),
        }),
      );
    }
    return { layers };
  },
});

/** Follow card: the end card of a short that does not loop. */
const followCard = defineTemplate({
  id: "follow-card",
  genre: "vertical-short",
  title: "Follow card",
  description: "A closing card: one line, the handle, and a pill that says what to do.",
  use: "End a short that teaches something and has a series. One action. Keep the handle readable at arm's length.",
  params: z
    .object({
      line: Words("The closing line.", 60),
      handle: Words("The handle or name.", 32),
      action: Words("What to do, for example Follow for part 2.", 32).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    line: "That was **part one**.",
    handle: "@orbit.app",
    action: "Follow for part 2",
    tone: "accent",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const solid = p.tone === "accent" || p.tone === "accent2" || p.tone === "ink";
    const layers = [
      background(p.tone ?? "ground"),
      title("line", p.line, {
        role: "display",
        scale: 1.8,
        color: ink.color,
        emphasis: ink.emphasis,
        align: "center",
        fit: "fill",
        maxLines: 3,
        layout: L(box(1, 12, 3, 4), box(1, 12, 1, 4), undefined, { social: true, valign: "end" }),
        in: anim("punch", 0, { unit: "words", stagger: 0.07, duration: 0.3, scale: 1.3 }),
      }),
      text("handle", p.handle, {
        role: "headline",
        scale: 0.85,
        color: solid ? "ground" : "accent",
        align: "center",
        fit: "fill",
        maxLines: 1,
        layout: L(box(1, 12, 8, 1), box(1, 12, 6, 1), undefined, {
          social: true,
          valign: "center",
        }),
        in: enter(0.5),
      }),
    ];
    if (p.action) {
      layers.push(
        layer(
          "pill",
          "shape",
          { kind: "rect", fill: solid ? "ground" : "accent", radius: 0.5 },
          {
            layout: L(box(4, 6, 10, 2), box(2, 10, 7, 1), undefined, {
              social: true,
              align: "center",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 0.8, { duration: 0.45 }),
          },
        ),
        text("action", p.action, {
          role: "label",
          scale: 1.15,
          color: solid
            ? p.tone === "ink"
              ? "ink"
              : p.tone === "accent2"
                ? "accent2"
                : "accent"
            : "ground",
          align: "center",
          fit: "fill",
          maxLines: 1,
          layout: L(box(4, 6, 10, 2), box(2, 10, 7, 1), undefined, {
            social: true,
            align: "center",
            valign: "center",
            overlap: true,
          }),
          in: enter(0.95),
        }),
      );
    }
    return { layers };
  },
});

export const VERTICAL_TEMPLATES = [hookCard, beatCard, loopCard, followCard];

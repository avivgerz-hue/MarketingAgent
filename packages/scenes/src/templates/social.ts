import type { Layer } from "@marketingagent/schema";
import { CHARACTER_EXPRESSIONS, CHARACTER_GESTURES, CHARACTER_IDS } from "@marketingagent/schema";
import { z } from "zod";
import {
  anim,
  background,
  box,
  L,
  layer,
  place,
  reveal,
  ToneParam,
  text,
  title,
  Words,
} from "./kit.js";
import { defineTemplate, type TemplateScene } from "./types.js";

/**
 * Story scenes built from formats people already stop for: a chat, a pile of notifications, a search
 * being typed, a reply to a comment, a line struck out and replaced, a character reacting. Pieces
 * arrive one at a time, at reading speed, so the picture keeps changing and the viewer keeps up.
 * Vertical layouts sit in the social frame, above the caption rows.
 */

const words = (s: string | undefined) => (s ? s.split(/\s+/).filter(Boolean).length : 0);
const ms = (t: number) => Math.round(t * 1000) / 1000;

/** When each piece lands: the next comes once the one before has had time to be read. */
export function arrivals(
  texts: (string | undefined)[],
  start = 0.15,
  seconds?: number,
): { at: number[]; end: number } {
  const at: number[] = [];
  let t = start;
  for (const value of texts) {
    at.push(ms(t));
    t += Math.min(1.9, Math.max(0.55, 0.28 + words(value) * 0.21));
  }
  const last = texts[texts.length - 1];
  const end = ms(t + Math.min(1.4, words(last) * 0.12) + 0.5);
  // A scene that states its length spreads the pieces over the first two thirds of it.
  if (seconds !== undefined && at.length > 1) {
    const span = Math.max(0.1, seconds * 0.66 - start);
    const scale = span / ((at[at.length - 1] as number) - start);
    return { at: at.map((v) => ms(start + (v - start) * scale)), end: seconds };
  }
  return { at, end };
}

const pop = (times: number[]) =>
  times.map((t, i) => reveal("items", i, t, "pop", { duration: 0.28 }));

/**
 * The big line that turns the pile: the pieces clear the frame and it lands alone, so each gets the
 * whole screen and the cut between them is the interruption that keeps a viewer watching.
 */
function turnLine(value: string, at: number, scene: TemplateScene): Layer {
  return title("headline", value, {
    role: "display",
    color: "ink",
    emphasis: "accent",
    fit: "fill",
    align: "center",
    maxLines: 3,
    layout: place(scene, box(2, 10, 2, 9), box(1, 12, 2, 7), [3, 7], {
      valign: "center",
      overlap: true,
    }),
    in: anim("punch", at, { unit: "words", stagger: 0.07, duration: 0.32, scale: 1.45 }),
  });
}

/** How long a punched in line needs: its entrance, then long enough to read it twice. */
const reading = (value: string) => ms(0.75 + words(value) * 0.62);

/** The seconds the pieces have when a line still has to be read after them. */
const room = (seconds: number | undefined, line: string | undefined) =>
  seconds === undefined || !line ? seconds : ms(Math.max(1.2, seconds - reading(line)));

/** The pile leaves once its last piece has landed and there was time to read it all. */
const turnAt = (at: number[], said: string, limit?: number) => {
  const wanted = Math.max(
    (at[at.length - 1] as number) + 1.3,
    Math.ceil(words(said) / 2) * 0.62 + 0.8,
  );
  return ms(limit === undefined ? wanted : Math.min(wanted, limit));
};

/** Where a stack goes: all of the frame above the caption rows. */
const stackLayout = (scene: TemplateScene) =>
  place(scene, box(2, 10, 1, 12), box(1, 12, 1, 9), [3, 7], {
    align: "center",
    valign: "center",
    overlap: true,
  });

/** The stack leaves just before the line that turns it. */
const clear = (turn: number) => anim("fade", ms(Math.max(0, turn - 0.2)), { duration: 0.16 });

const HeadlineParam = Words(
  "One big line that takes over after the pieces. **Mark** the sting.",
  60,
);

// ---- chat --------------------------------------------------------------------------------------

const chatStory = defineTemplate({
  id: "chat-story",
  genre: "vertical-short",
  title: "Chat story",
  description: "A short chat that arrives bubble by bubble, with an optional big line after it.",
  use: "A hook or a problem told as a conversation: the ask, the painful reply, the turn. Two to four messages, a few words each. Written by you as an illustration or taken from the user's own words, never put in a real person's or company's mouth.",
  params: z
    .object({
      contact: z.string().min(1).max(30).optional().describe("Who the chat is with."),
      messages: z
        .array(z.object({ from: z.enum(["them", "me"]), text: Words("One bubble.", 120) }).strict())
        .min(2)
        .max(5),
      headline: HeadlineParam.optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    contact: "Video agency",
    messages: [
      { from: "me", text: "Can we get a launch video?" },
      { from: "them", text: "Sure. Three weeks." },
      { from: "me", text: "We launch Friday." },
    ],
    headline: "Or **just ask**",
  },
  expand(p, scene) {
    const t = arrivals(
      p.messages.map((m) => m.text),
      0.1,
      room(scene.seconds, p.headline),
    );
    const said = p.messages.map((m) => m.text).join(" ");
    const turn = p.headline ? turnAt(t.at, said, room(scene.seconds, p.headline)) : 0;
    const duration =
      scene.seconds ?? ms(Math.max(t.end, p.headline ? turn + reading(p.headline) : 0));
    const layers = [
      background(p.tone ?? "ground"),
      layer(
        "chat",
        "social",
        { kind: "chat", ...(p.contact ? { contact: p.contact } : {}), messages: p.messages },
        {
          layout: stackLayout(scene),
          during: pop(t.at),
          ...(p.headline ? { out: clear(turn) } : {}),
        },
      ),
    ];
    if (p.headline) layers.push(turnLine(p.headline, turn, scene));
    return { layers, duration };
  },
});

// ---- notifications -----------------------------------------------------------------------------

const notificationPile = defineTemplate({
  id: "notification-pile",
  genre: "product-launch",
  title: "Notification pile",
  description: "Notifications pile up one by one, then one big line says what it feels like.",
  use: "The problem beat, shown not told: the deadline, the bill, the failed export. Two to four notifications. Invent the apps ('Calendar', 'Mail'); never imitate a real product's name or logo.",
  params: z
    .object({
      notifications: z
        .array(
          z
            .object({
              app: Words("The app, invented or generic.", 24),
              title: Words("What it says.", 60),
              text: Words("A second line.", 90).optional(),
              icon: z.string().optional().describe("An icon name. Default bell."),
              time: z.string().min(1).max(10).optional(),
            })
            .strict(),
        )
        .min(2)
        .max(4),
      headline: HeadlineParam.optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    notifications: [
      { app: "Calendar", title: "Launch in 3 days", icon: "calendar", time: "now" },
      { app: "Mail", title: "Video quote: $3,000", icon: "mail", time: "2m" },
      { app: "Editor", title: "Export failed", icon: "film", time: "5m" },
    ],
    headline: "Every **single** launch",
  },
  expand(p, scene) {
    const t = arrivals(
      p.notifications.map((n) => `${n.title} ${n.text ?? ""}`),
      0.05,
      scene.seconds,
    );
    const said = p.notifications.map((n) => `${n.title} ${n.text ?? ""}`).join(" ");
    const turn = p.headline ? turnAt(t.at, said, room(scene.seconds, p.headline)) : 0;
    const duration =
      scene.seconds ?? ms(Math.max(t.end, p.headline ? turn + reading(p.headline) : 0));
    const layers = [
      background(p.tone ?? "ground"),
      layer(
        "pile",
        "social",
        { kind: "notifications", notifications: p.notifications },
        {
          layout: stackLayout(scene),
          during: pop(t.at),
          ...(p.headline ? { out: clear(turn) } : {}),
        },
      ),
    ];
    if (p.headline) layers.push(turnLine(p.headline, turn, scene));
    return { layers, duration };
  },
});

// ---- search ------------------------------------------------------------------------------------

const searchHook = defineTemplate({
  id: "search-hook",
  genre: "vertical-short",
  title: "Search hook",
  description: "A search bar types the viewer's own question, then suggestions drop in.",
  use: "An opening that names what the viewer is looking for in their words. A query of 3 to 8 words and up to three suggestions, the last one the answer.",
  params: z
    .object({
      query: Words("What gets typed, the way a person would type it.", 60),
      suggestions: z.array(Words("A suggestion.", 60)).max(3).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    query: "how to make a video for free",
    suggestions: ["without editing skills", "without a camera", "by asking your AI agent"],
  },
  expand(p, scene) {
    const speed = 20;
    const typeAt = 0.15;
    const typed = typeAt + p.query.length / speed;
    const t = arrivals(p.suggestions ?? [], ms(typed + 0.2));
    const duration = scene.seconds ?? ms(Math.max(t.end, typed + 1.6));
    return {
      layers: [
        background(p.tone ?? "ground"),
        layer(
          "search",
          "social",
          {
            kind: "search",
            query: p.query,
            typeAt,
            typeSpeed: speed,
            ...(p.suggestions ? { suggestions: p.suggestions } : {}),
          },
          {
            layout: place(scene, box(2, 10, 1, 12), box(1, 12, 1, 9), [3, 7], {
              align: "center",
              valign: "center",
            }),
            during: pop(t.at.slice(0, p.suggestions?.length ?? 0)),
          },
        ),
      ],
      duration,
    };
  },
});

// ---- comment -----------------------------------------------------------------------------------

const commentReply = defineTemplate({
  id: "comment-reply",
  genre: "vertical-short",
  title: "Comment reply",
  description: "A doubtful comment pops in, then the answer lands in huge type.",
  use: "Opens on an objection, so the viewer wants to see it answered. Write the comment as an illustration from 'a viewer' or a made up handle, or use a real one the user gave you with permission.",
  params: z
    .object({
      comment: Words("The comment, as people write them.", 100),
      author: z.string().min(1).max(30).optional(),
      answer: Words("The reply, big. **Mark** the sting.", 50),
      tone: ToneParam,
    })
    .strict(),
  example: { comment: "no way one prompt made this", answer: "**Watch** this" },
  expand(p, scene) {
    const answerAt = ms(Math.min(2.2, 0.5 + words(p.comment) * 0.2));
    const duration =
      scene.seconds ?? ms(Math.max(answerAt + reading(p.answer), words(p.comment) * 0.65 + 0.4));
    return {
      layers: [
        background(p.tone ?? "ground"),
        layer(
          "comment",
          "social",
          { kind: "comment", comment: p.comment, ...(p.author ? { author: p.author } : {}) },
          {
            layout: place(scene, box(1, 6, 1, 12), box(1, 12, 1, 5), [3, 3], {
              align: "center",
              valign: "center",
            }),
            during: pop([0.05]),
          },
        ),
        title("headline", p.answer, {
          role: "display",
          color: "accent",
          emphasis: "ink",
          fit: "fill",
          align: "center",
          maxLines: 3,
          layout: place(scene, box(7, 6, 3, 8), box(1, 12, 6, 5), [6, 4], {
            valign: "center",
          }),
          in: anim("punch", answerAt, {
            unit: "words",
            stagger: 0.07,
            duration: 0.32,
            scale: 1.45,
          }),
        }),
      ],
      duration,
    };
  },
});

// ---- strike and replace ------------------------------------------------------------------------

const strikeSwap = defineTemplate({
  id: "strike-swap",
  genre: "kinetic-type",
  title: "Strike and replace",
  description: "The old way appears, gets struck through, and the new way slams in under it.",
  use: "A pattern interrupt for the turn: 'Three weeks' becomes 'Three minutes'. Keep both lines short and parallel so the swap reads at a glance.",
  params: z
    .object({
      old: Words("What gets crossed out.", 28),
      now: Words("What replaces it.", 28),
      tone: ToneParam,
    })
    .strict(),
  example: { old: "Three weeks", now: "**Three minutes**" },
  expand(p, scene) {
    const nowAt = Math.min(0.8, (scene.seconds ?? 3) * 0.3) + 0.35;
    const duration = scene.seconds ?? ms(nowAt + Math.max(1.4, reading(p.now)));
    const strikeAt = Math.min(0.8, duration * 0.3);
    const oldBox = place(scene, box(2, 10, 3, 3), box(1, 12, 2, 3), [4, 2], {
      valign: "center",
      overlap: true,
    });
    return {
      layers: [
        background(p.tone ?? "ground"),
        text("old", p.old, {
          role: "display",
          color: "muted",
          fit: "fill",
          align: "center",
          maxLines: 1,
          layout: oldBox,
          in: anim("punch", 0, { duration: 0.25, scale: 1.25 }),
        }),
        layer(
          "strike",
          "shape",
          { kind: "line", stroke: "accent", strokeWidth: 16 },
          { layout: oldBox, in: anim("draw", ms(strikeAt), { duration: 0.3 }) },
        ),
        title("now", p.now, {
          role: "display",
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          align: "center",
          maxLines: 2,
          layout: place(scene, box(1, 12, 7, 4), box(1, 12, 5, 6), [6, 4], {
            valign: "center",
          }),
          in: anim("punch", ms(strikeAt + 0.35), { duration: 0.3, scale: 1.6 }),
        }),
      ],
      duration,
    };
  },
});

// ---- reaction ----------------------------------------------------------------------------------

const reactionShot = defineTemplate({
  id: "reaction-shot",
  genre: "comedy",
  title: "Reaction shot",
  description: "A character takes in a pile of notifications and reacts.",
  use: "The problem with a face on it. The character starts neutral and changes expression as the pile grows; one gesture at the end (facepalm, recoil) is the punchline.",
  params: z
    .object({
      character: z.enum(CHARACTER_IDS),
      notifications: z
        .array(
          z
            .object({
              app: Words("The app, invented or generic.", 24),
              title: Words("What it says.", 60),
              icon: z.string().optional(),
            })
            .strict(),
        )
        .min(2)
        .max(3),
      expression: z
        .enum(CHARACTER_EXPRESSIONS)
        .optional()
        .describe("The reaction. Default worried."),
      gesture: z.enum(CHARACTER_GESTURES).optional().describe("The punchline. Default facepalm."),
      tone: ToneParam,
    })
    .strict(),
  example: {
    character: "mo",
    notifications: [
      { app: "Calendar", title: "Launch is tomorrow", icon: "calendar" },
      { app: "Boss", title: "Where is the video?", icon: "message-circle" },
    ],
  },
  expand(p, scene) {
    const t = arrivals(
      p.notifications.map((n) => n.title),
      0.2,
    );
    const react = ms((t.at[t.at.length - 1] as number) + 0.35);
    const duration = scene.seconds ?? ms(react + 2);
    return {
      layers: [
        background(p.tone ?? "lift"),
        layer(
          "pile",
          "social",
          { kind: "notifications", notifications: p.notifications },
          {
            layout: place(scene, box(1, 7, 1, 12), box(1, 12, 1, 5), [2, 5], {
              align: "center",
              valign: "center",
            }),
            during: pop(t.at),
          },
        ),
        layer(
          "character",
          "character",
          {
            character: p.character,
            expression: "neutral",
            flip: true,
            seed: 3,
            actions: [
              { at: 0, look: [0.6, -0.3] },
              { at: react, expression: p.expression ?? "worried" },
              { at: react, gesture: p.gesture ?? "facepalm" },
            ],
          },
          {
            in: anim("fade", 0, { duration: 0.2 }),
            layout: L(box(8, 5, 2, 11), box(3, 8, scene.captions === false ? 7 : 6, 7), undefined, {
              valign: "end",
              overlap: true,
              frame: "full",
            }),
          },
        ),
      ],
      duration,
    };
  },
});

export const SOCIAL_TEMPLATES = [
  chatStory,
  notificationPile,
  searchHook,
  commentReply,
  strikeSwap,
  reactionShot,
];

import type { Layer } from "@marketingagent/schema";
import { z } from "zod";
import { anim, background, box, L, layer, text, title, Words } from "./kit.js";
import { defineTemplate } from "./types.js";

/**
 * Invitations and greetings, vertical first. Three shots tell it: who and what (the title, with the
 * celebration), the details (date, time, place) and the reply (RSVP and a sign off). The format
 * sets the words and the decoration, never the look: the style pack sets that.
 */

export const FORMATS = ["birthday", "wedding", "holiday", "team"] as const;
type Format = (typeof FORMATS)[number];

const KICKER: Record<Format, string> = {
  birthday: "You are invited",
  wedding: "Together with their families",
  holiday: "Join us for the holidays",
  team: "Team event",
};

const DECOR: Record<Format, { kind: "confetti" | "balloons" | "sparkles"; count: number }[]> = {
  birthday: [
    { kind: "confetti", count: 48 },
    { kind: "balloons", count: 8 },
  ],
  wedding: [{ kind: "sparkles", count: 36 }],
  holiday: [
    { kind: "sparkles", count: 28 },
    { kind: "confetti", count: 24 },
  ],
  team: [{ kind: "confetti", count: 56 }],
};

const words = (value: string) => value.split(/\s+/).filter(Boolean).length;

/** When a card that appears at `at` has been on screen long enough to read twice (0.6 s a word). */
const readBy = (value: string, at: number) =>
  Math.round((at + 0.6 + words(value) * 0.62 + 0.3) * 10) / 10;

const FormatParam = z
  .enum(FORMATS)
  .optional()
  .describe(
    "birthday, wedding, holiday or team. Sets the words and the decoration. Default birthday.",
  );

function party(format: Format, seed: number, burst: number): Layer[] {
  return DECOR[format].map((d, i) =>
    layer(
      `party-${d.kind}`,
      "party",
      { kind: d.kind, count: d.count, seed: seed + i * 7, burst },
      {
        layout: L(box(1, 12, 1, 12), box(1, 12, 1, 12), undefined, {
          overlap: true,
          frame: "full",
        }),
      },
    ),
  );
}

// ---- who and what ------------------------------------------------------------------------------

const OpenParams = z
  .object({
    format: FormatParam,
    title: Words("The event: Mia turns thirty, The wedding of Sam and Lee.", 48),
    kicker: Words("The small line above it. Default: from the format.", 48).optional(),
    host: Words("Who is hosting, or the line below the title (optional).", 48).optional(),
    seed: z.number().int().optional(),
    duration: z.number().min(2.5).max(10).optional().describe("Seconds. Default 4.5."),
  })
  .strict();

export const invitationOpen = defineTemplate({
  id: "invitation-open",
  genre: "invitation",
  title: "Invitation: who and what",
  description:
    "The event's name large, a small line above it, the host below, and the celebration around it.",
  use: "The first shot of an invitation. The name of the event is the whole shot.",
  params: OpenParams,
  example: { format: "birthday", title: "Mia turns thirty", host: "Hosted by the whole family" },
  expand(p) {
    const format = p.format ?? "birthday";
    const duration =
      p.duration ?? Math.max(4.5, p.host ? readBy(p.host, 1.6) : 0, readBy(p.title, 0.7));
    const layers: Layer[] = [background("lift"), ...party(format, p.seed ?? 3, 1.2)];
    layers.push(
      text("kicker", p.kicker ?? KICKER[format], {
        role: "label",
        color: "muted",
        align: "center",
        in: anim("fade", 0.3, { duration: 0.5 }),
        layout: L(box(2, 10, 3, 1), box(1, 12, 4, 1), undefined, { valign: "end", social: true }),
      }),
      title("name", p.title, {
        color: "ink",
        emphasis: "accent" as const,
        align: "center",
        balance: true,
        fit: "shrink" as const,
        scale: 0.8,
        in: anim("pop", 0.7, { duration: 0.6, ease: "backOut", overshoot: 0.06 }),
        layout: L(box(2, 10, 4, 4), box(1, 12, 5, 4), undefined, {
          valign: "center",
          social: true,
        }),
      }),
    );
    if (p.host) {
      layers.push(
        text("host", p.host, {
          role: "subhead",
          color: "ink",
          align: "center",
          fit: "shrink" as const,
          in: anim("fade", 1.6, { duration: 0.6 }),
          layout: L(box(3, 8, 8, 1), box(2, 10, 9, 1), undefined, {
            valign: "start",
            social: true,
          }),
        }),
      );
    }
    return { layers, duration };
  },
});

// ---- the details -------------------------------------------------------------------------------

const DetailsParams = z
  .object({
    format: FormatParam,
    date: Words("The date: Saturday, 14 June.", 40),
    time: Words("The time: 6 pm.", 40),
    place: Words("The place: The Garden Room, 12 Elm Street.", 60),
    seed: z.number().int().optional(),
    duration: z.number().min(3).max(12).optional().describe("Seconds. Default 6."),
  })
  .strict();

export const invitationDetails = defineTemplate({
  id: "invitation-details",
  genre: "invitation",
  title: "Invitation: the details",
  description: "Date, time and place, each with its icon, arriving one after the other.",
  use: "The second shot. Three lines only: when, what time, where.",
  params: DetailsParams,
  example: { date: "Saturday, 14 June", time: "6 pm", place: "The Garden Room, 12 Elm Street" },
  expand(p) {
    const format = p.format ?? "birthday";
    const duration = p.duration ?? Math.max(6, readBy(p.place, 2.2));
    const rows: [string, string, string][] = [
      ["calendar", "date", p.date],
      ["clock", "time", p.time],
      ["map-pin", "place", p.place],
    ];
    const layers: Layer[] = [background("lift"), ...party(format, (p.seed ?? 3) + 20, 0.4)];
    rows.forEach(([icon, id, value], i) => {
      const row = 3 + i * 3;
      const at = 0.4 + i * 0.9;
      layers.push(
        layer(
          `icon-${id}`,
          "icon",
          { name: icon, color: i % 2 === 0 ? "accent" : "accent2", strokeWidth: 1.8 },
          {
            in: anim("pop", at, { duration: 0.45 }),
            layout: L(box(2, 2, row, 2), box(1, 3, row, 2), undefined, {
              align: "center",
              valign: "center",
              social: true,
            }),
          },
        ),
        text(id, value, {
          role: "subhead",
          color: "ink",
          align: "left",
          fit: "shrink" as const,
          in: anim("rise", at + 0.1, { duration: 0.5 }),
          layout: L(box(4, 8, row, 2), box(4, 8, row, 2), undefined, {
            valign: "center",
            social: true,
          }),
        }),
      );
    });
    return { layers, duration };
  },
});

// ---- the reply ---------------------------------------------------------------------------------

const RsvpParams = z
  .object({
    format: FormatParam,
    rsvp: Words("How to reply: RSVP to Sam by 1 June.", 60),
    signoff: Words("A last warm line: We cannot wait to celebrate with you.", 60).optional(),
    seed: z.number().int().optional(),
    duration: z.number().min(2.5).max(10).optional().describe("Seconds. Default 4.5."),
  })
  .strict();

export const invitationRsvp = defineTemplate({
  id: "invitation-rsvp",
  genre: "invitation",
  title: "Invitation: reply and sign off",
  description: "RSVP and how to reply, with a warm sign off, as the celebration returns.",
  use: "The last shot. One way to reply, one line of warmth.",
  params: RsvpParams,
  example: { rsvp: "RSVP to Sam by 1 June", signoff: "We cannot wait to celebrate with you" },
  expand(p) {
    const format = p.format ?? "birthday";
    const duration =
      p.duration ?? Math.max(4.5, readBy(p.rsvp, 0.5), p.signoff ? readBy(p.signoff, 1.6) : 0);
    const layers: Layer[] = [background("lift"), ...party(format, (p.seed ?? 3) + 40, 0.6)];
    layers.push(
      text("label", "RSVP", {
        role: "label",
        color: "accent",
        align: "center",
        in: anim("fade", 0.2, { duration: 0.4 }),
        layout: L(box(2, 10, 4, 1), box(1, 12, 5, 1), undefined, { valign: "end", social: true }),
      }),
      title("reply", p.rsvp, {
        color: "ink",
        align: "center",
        balance: true,
        fit: "shrink" as const,
        scale: 0.6,
        in: anim("rise", 0.5, { duration: 0.6 }),
        layout: L(box(2, 10, 5, 3), box(1, 12, 6, 3), undefined, {
          valign: "center",
          social: true,
        }),
      }),
    );
    if (p.signoff) {
      layers.push(
        text("signoff", p.signoff, {
          role: "subhead",
          color: "muted",
          align: "center",
          fit: "shrink" as const,
          in: anim("fade", 1.6, { duration: 0.6 }),
          layout: L(box(3, 8, 9, 2), box(2, 10, 10, 2), undefined, {
            valign: "start",
            social: true,
          }),
        }),
      );
    }
    return { layers, duration };
  },
});

export const INVITATION_TEMPLATES = [invitationOpen, invitationDetails, invitationRsvp];

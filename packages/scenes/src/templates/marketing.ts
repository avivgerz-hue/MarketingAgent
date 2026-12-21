import { z } from "zod";
import {
  AlignParam,
  anim,
  background,
  box,
  clean,
  enter,
  holdBeats,
  inkOn,
  L,
  type LocalTime,
  layer,
  localTime,
  place,
  ToneParam,
  text,
  timeOf,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

const DeviceKind = z.enum(["laptop", "phone", "tablet", "browser"]);
const ScreenKind = z.enum(["dashboard", "list", "chat", "chart", "blank"]);

/** Hero title: the opening statement of a film. Eyebrow, a big title, an optional subtitle. */
const heroTitle = defineTemplate({
  id: "hero-title",
  genre: "product-launch",
  title: "Hero title",
  description: "A big opening title with an optional eyebrow above and subtitle below.",
  use: "The first scene of a launch or brand film. Keep the title to 2 to 6 words; put the proof in the subtitle.",
  params: z
    .object({
      title: Words("The title. **Double asterisks** mark the emphasized word.", 80),
      eyebrow: Words(
        "Small line above, for example the product name or a category.",
        40,
      ).optional(),
      subtitle: Words("One line below the title.", 120).optional(),
      align: AlignParam,
      tone: ToneParam,
    })
    .strict(),
  example: {
    eyebrow: "Introducing",
    title: "Meet **Orbit**",
    subtitle: "The calendar that plans itself.",
    tone: "ground",
  },
  expand(p, scene) {
    const center = p.align === "center";
    const ink = inkOn(p.tone);
    const align = center ? "center" : "left";
    // The group (eyebrow, title, subtitle) sits as one block around the middle rows.
    const startRow = p.eyebrow ? 5 : p.subtitle ? 4 : 3;
    const endRow = p.subtitle ? 7 : 10;
    const rows = endRow - startRow + 1;
    // on a tall frame the block lives in rows 2 to 8 of the social frame: the captions own 9 to 12
    const tallStart = p.eyebrow ? 3 : 2;
    const tallEnd = p.subtitle ? 6 : 8;
    const span = center ? 10 : 11;
    const col = center ? 2 : 1;
    const layers = [background(p.tone)];
    if (p.eyebrow) {
      layers.push(
        text("eyebrow", p.eyebrow, {
          role: "label",
          scale: 1.15,
          color: p.tone === "accent" || p.tone === "accent2" ? "ground" : "accent",
          align,
          layout: L(box(col, span, 4, 1), box(1, 12, 2, 1), box(1, 12, 4, 1), {
            valign: "end",
            social: true,
          }),
          in: enter(0),
        }),
      );
    }
    layers.push(
      title("title", p.title, {
        role: "display",
        scale: 2.6,
        color: ink.color,
        emphasis: ink.emphasis,
        align,
        fit: "fill",
        maxLines: 4,
        layout: L(
          box(col, span, startRow, rows),
          box(1, 12, tallStart, tallEnd - tallStart + 1),
          box(1, 12, startRow, rows),
          { valign: "center", social: true },
        ),
        in: enter(0.15),
        ...(holdBeats(scene.seconds, 2.4).length > 0
          ? {
              during: holdBeats(scene.seconds, 2.4).map((at) =>
                anim("bump", at, { duration: 0.22, scale: 1.025 }),
              ),
            }
          : {}),
      }),
    );
    if (p.subtitle) {
      layers.push(
        text("subtitle", p.subtitle, {
          role: "subhead",
          color: ink.muted,
          align,
          maxLines: 3,
          layout: L(box(col, center ? 8 : 8, 9, 2), box(1, 12, 7, 2), box(1, 12, 9, 2), {
            valign: "start",
            social: true,
          }),
          in: enter(0.7),
        }),
      );
    }
    return { layers };
  },
});

/** Problem statement: name the pain, then list what it costs. */
const problemStatement = defineTemplate({
  id: "problem-statement",
  genre: "product-launch",
  title: "Problem statement",
  description: "A large statement of the problem with up to three pain points underneath.",
  use: "Scene two of a launch: make the viewer nod. One sentence, in their words. Pain points are fragments, not sentences.",
  params: z
    .object({
      statement: Words("The problem, in the viewer's words. **Emphasize** the sting.", 110),
      points: z.array(Words("A pain point.", 48)).max(3).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    statement: "Your week is a **puzzle** nobody asked you to solve.",
    points: ["Double bookings", "Endless back and forth", "Zero focus time"],
  },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    const hasPoints = (p.points?.length ?? 0) > 0;
    const layers = [
      background(p.tone),
      title("statement", p.statement, {
        role: "headline",
        scale: 2.0,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 5,
        layout: L(
          box(1, 11, 2, hasPoints ? 5 : 9),
          box(1, 12, 1, hasPoints ? 5 : 8),
          box(1, 12, 2, hasPoints ? 5 : 9),
          { valign: hasPoints ? "end" : "center", social: true },
        ),
        in: enter(0),
        ...(holdBeats(scene.seconds, 2.6).length > 0
          ? {
              during: holdBeats(scene.seconds, 2.6).map((at) =>
                anim("bump", at, { duration: 0.4, scale: 1.02 }),
              ),
            }
          : {}),
      }),
    ];
    if (hasPoints) {
      layers.push(
        layer(
          "points",
          "list",
          {
            items: p.points,
            marker: "dash",
            role: "subhead",
            color: p.tone === "accent" || p.tone === "ink" ? "ground" : "muted",
            gap: 0.5,
            maxLines: 1,
          },
          {
            layout: L(box(1, 9, 8, 4), box(1, 12, 6, 3), box(1, 12, 8, 4), {
              valign: "start",
              social: true,
            }),
            in: enter(1.1, { stagger: 0.28 }),
          },
        ),
      );
    }
    return { layers };
  },
});

/** Product reveal: the product on a device, with one line of copy. */
const productReveal = defineTemplate({
  id: "product-reveal",
  genre: "product-launch",
  title: "Product reveal",
  description: "A device rises into frame with the product on its screen, next to a headline.",
  use: "The first look at the product. Use a real screenshot when you have one (`screenshot`); otherwise the device shows a generic interface drawn from the style.",
  params: z
    .object({
      headline: Words("What it is, in a few words.", 70),
      subhead: Words("One line of detail.", 110).optional(),
      device: DeviceKind.optional().describe("Default: laptop."),
      screenshot: z.string().optional().describe("A screenshot in the project."),
      screen: ScreenKind.optional().describe("Generic screen when there is no screenshot."),
      url: z.string().optional().describe("Address for the browser frame."),
      side: z
        .enum(["left", "right"])
        .optional()
        .describe("Which side the device is on. Default: right."),
      tone: ToneParam,
    })
    .strict(),
  example: {
    headline: "Everything in **one view**",
    subhead: "Calendar, tasks and focus time together.",
    device: "laptop",
    screen: "dashboard",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const right = (p.side ?? "right") === "right";
    const kind = p.device ?? "laptop";
    const phone = kind === "phone";
    const textBox = right ? box(1, 5, 3, 7) : box(8, 5, 3, 7);
    const devBox = right ? box(6, 7, 2, 10) : box(1, 7, 2, 10);
    const layers = [
      background(p.tone),
      title("headline", p.headline, {
        role: "headline",
        scale: 1.7,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 4,
        layout: L(
          p.subhead ? { ...textBox, rows: 4 } : textBox,
          box(1, 12, 1, 2),
          box(1, 12, 1, p.subhead ? 4 : 5),
          {
            valign: p.subhead ? "end" : "center",
            social: true,
          },
        ),
        in: enter(0.5),
      }),
    ];
    if (p.subhead) {
      layers.push(
        text("subhead", p.subhead, {
          role: "body",
          color: ink.muted,
          maxLines: 4,
          layout: L(right ? box(1, 5, 7, 3) : box(8, 5, 7, 3), box(1, 12, 3, 1), box(1, 12, 6, 1), {
            valign: "start",
            social: true,
          }),
          in: enter(1),
        }),
      );
    }
    layers.push(
      layer("device", "device", clean({ kind, src: p.screenshot, screen: p.screen, url: p.url }), {
        layout: L(
          devBox,
          phone
            ? box(3, 8, p.subhead ? 4 : 3, p.subhead ? 4 : 5)
            : box(1, 12, p.subhead ? 4 : 3, p.subhead ? 4 : 5),
          phone ? box(3, 8, 7, 6) : box(1, 12, 7, 6),
          { valign: "center", align: "center", social: true },
        ),
        in: anim("slide", 0, { direction: "up", distance: 0.12, duration: 1, ease: "outExpo" }),
      }),
    );
    return { layers };
  },
});

/** Feature callout: one feature, three layouts. */
const featureCallout = defineTemplate({
  id: "feature-callout",
  genre: "product-launch",
  title: "Feature callout",
  description:
    "One feature with an icon or a device, in three layouts: split, reverse and stacked.",
  use: "One scene per feature, three at most per film. Name the benefit in the title, say how in the body. `split` and `reverse` alternate nicely across features; `stacked` suits a feature with no visual.",
  params: z
    .object({
      variant: z.enum(["split", "reverse", "stacked"]).optional().describe("Default: split."),
      eyebrow: Words("For example Feature 01.", 30).optional(),
      title: Words("The benefit.", 70),
      body: Words("How it works, one or two short sentences.", 160).optional(),
      icon: z.string().optional().describe("A Lucide icon name for the visual. Default: sparkles."),
      device: DeviceKind.optional().describe("Show a device instead of the icon."),
      screenshot: z.string().optional(),
      screen: ScreenKind.optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    variant: "split",
    eyebrow: "Feature 01",
    title: "It finds the **best time**",
    body: "Orbit reads everyone's calendar and proposes the slot that costs the least focus.",
    icon: "calendar",
  },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    const variant = p.variant ?? "split";
    const showDevice = Boolean(p.device ?? p.screenshot);
    const stacked = variant === "stacked";
    const textRight = variant === "reverse";
    const textBox = stacked ? box(2, 10, 6, 5) : textRight ? box(7, 6, 3, 8) : box(1, 5, 3, 8);
    const visBox = stacked ? box(4, 6, 2, 4) : textRight ? box(1, 5, 2, 10) : box(6, 7, 2, 10);
    const align = stacked ? "center" : "left";
    const layers = [background(p.tone)];
    const beats = holdBeats(scene.seconds, 3.2);
    // The visual: a device, or a large icon on a card.
    if (showDevice) {
      const kind = p.device ?? "browser";
      layers.push(
        layer("visual", "device", clean({ kind, src: p.screenshot, screen: p.screen }), {
          layout: L(
            stacked ? box(2, 10, 2, 5) : visBox,
            kind === "phone" ? box(3, 8, 1, 2) : box(1, 12, 1, 2),
            undefined,
            { valign: "center", social: true },
          ),
          in: anim("slide", 0.1, {
            direction: "up",
            distance: 0.12,
            duration: 0.9,
            ease: "outExpo",
          }),
          ...(beats.length > 0
            ? { during: beats.map((at) => anim("bump", at, { duration: 0.4, scale: 1.03 })) }
            : {}),
        }),
      );
    } else {
      layers.push(
        layer(
          "card",
          "shape",
          { kind: "rect", fill: "surface", radius: 0.14 },
          {
            layout: L(stacked ? box(5, 4, 2, 4) : visBox, box(3, 8, 1, 2), undefined, {
              valign: "center",
              social: true,
            }),
            in: anim("pop", 0, { duration: 0.6 }),
          },
        ),
        layer(
          "icon",
          "icon",
          { name: p.icon ?? "sparkles", color: "accent", strokeWidth: 1.6 },
          {
            layout: L(
              stacked ? box(6, 2, 3, 2) : visBox.col === 1 ? box(2, 3, 5, 6) : box(8, 3, 5, 6),
              box(5, 4, 1, 2),
              undefined,
              { align: "center", valign: "center", overlap: true, social: true },
            ),
            in: anim("pop", 0.25, { duration: 0.6 }),
            // A long scene keeps showing something: the icon bumps again every few seconds.
            ...(beats.length > 0
              ? { during: beats.map((at) => anim("bump", at, { duration: 0.5, scale: 1.1 })) }
              : {}),
          },
        ),
      );
    }
    const baseRow = stacked ? 7 : 3;
    if (p.eyebrow) {
      layers.push(
        text("eyebrow", p.eyebrow, {
          role: "label",
          color: "accent",
          align,
          layout: L(
            stacked ? box(2, 10, 7, 1) : { ...textBox, row: baseRow, rows: 1 },
            box(1, 12, 3, 1),
            undefined,
            { valign: "end", social: true },
          ),
          in: enter(0.4),
        }),
      );
    }
    layers.push(
      title("title", p.title, {
        role: "headline",
        scale: 1.7,
        color: ink.color,
        emphasis: ink.emphasis,
        align,
        fit: "fill",
        maxLines: 3,
        layout: L(
          stacked ? box(2, 10, 8, 2) : { ...textBox, row: baseRow + 1, rows: p.body ? 3 : 5 },
          box(1, 12, 4, 2),
          undefined,
          { valign: p.body ? "end" : "center", social: true },
        ),
        in: enter(0.5),
      }),
    );
    if (p.body) {
      layers.push(
        text("body", p.body, {
          role: "body",
          color: ink.muted,
          align,
          maxLines: 5,
          layout: L(
            stacked ? box(3, 8, 10, 2) : { ...textBox, row: baseRow + 4, rows: 3 },
            box(1, 12, 6, 2),
            undefined,
            { valign: "start", social: true },
          ),
          in: enter(1),
        }),
      );
    }
    return { layers };
  },
});

/** Benefit list: a headline with up to four benefits, each with an icon. */
const benefitList = defineTemplate({
  id: "benefit-list",
  genre: "product-launch",
  title: "Benefit list",
  description:
    "A headline and up to four benefits, each with an icon, a short title and a line of detail.",
  use: "When the product has several small wins rather than one big one. Three is the sweet spot.",
  params: z
    .object({
      title: Words("The headline.", 70),
      items: z
        .array(
          z
            .object({
              title: Words("The benefit.", 40),
              body: Words("One short line.", 90).optional(),
              icon: z.string().optional(),
              at: localTime.optional().describe("When it appears: seconds, or a marker."),
            })
            .strict(),
        )
        .min(2)
        .max(4),
      tone: ToneParam,
    })
    .strict(),
  example: {
    title: "Why teams **switch**",
    items: [
      { title: "Setup in a minute", body: "Connect a calendar and you are done.", icon: "zap" },
      { title: "No more back and forth", body: "It proposes, they pick.", icon: "message-circle" },
      { title: "Protects deep work", body: "Focus blocks are respected.", icon: "shield-check" },
    ],
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const n = p.items.length;
    const layers = [
      background(p.tone),
      title("title", p.title, {
        role: "headline",
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 4,
        layout: L(box(1, 5, 3, 7), box(1, 12, 2, 2), undefined, { valign: "center" }),
        in: enter(0),
      }),
    ];
    const height = n <= 2 ? 4 : n === 3 ? 3 : 2;
    const wideStart = 2 + Math.floor((10 - height * n) / 2);
    const tallHeight = Math.max(2, Math.floor(9 / n));
    const tallStart = 4 + Math.floor((9 - tallHeight * n) / 2);
    p.items.forEach((item, i) => {
      const at: LocalTime = timeOf(item.at, i, 0.6, 0.55);
      const row = wideStart + i * height;
      const tRow = tallStart + i * tallHeight;
      layers.push(
        layer(
          `icon-card-${i + 1}`,
          "shape",
          { kind: "rect", fill: "surface", radius: 0.3 },
          {
            layout: L(box(7, 1, row, height > 2 ? 2 : 1), box(1, 2, tRow, tallHeight), undefined, {
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", at, { duration: 0.5 }),
          },
        ),
        layer(
          `icon-${i + 1}`,
          "icon",
          { name: item.icon ?? "check", color: "accent", strokeWidth: 2 },
          {
            layout: L(box(7, 1, row, height > 2 ? 2 : 1), box(1, 2, tRow, tallHeight), undefined, {
              align: "center",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", typeof at === "number" ? at + 0.12 : at, { duration: 0.5 }),
          },
        ),
        title(`benefit-${i + 1}`, item.title, {
          role: "subhead",
          scale: 1.05,
          color: ink.color,
          maxLines: 2,
          fit: "fill",
          layout: L(
            box(8, 5, row, item.body ? 1 : height),
            box(3, 10, tRow, item.body ? 1 : tallHeight),
            undefined,
            { valign: item.body ? "end" : "center" },
          ),
          in: enter(typeof at === "number" ? at + 0.1 : 0.6),
        }),
      );
      if (item.body) {
        layers.push(
          text(`benefit-body-${i + 1}`, item.body, {
            role: "body",
            scale: 1.05,
            color: ink.muted,
            maxLines: 2,
            layout: L(
              box(8, 5, row + 1, height - 1),
              box(3, 10, tRow + 1, tallHeight - 1),
              undefined,
              { valign: "start" },
            ),
            in: enter(typeof at === "number" ? at + 0.25 : 0.8),
          }),
        );
      }
    });
    return { layers };
  },
});

/** Stat or proof: one big number, what it means, and where it comes from. */
const statProof = defineTemplate({
  id: "stat-proof",
  genre: "product-launch",
  title: "Stat or proof",
  description: "A big number that counts up, a label, and an optional source or customer quote.",
  use: "Proof. One number per scene. Round it, name what it measures in plain words, and cite where it came from.",
  params: z
    .object({
      value: z.number().describe("The number."),
      prefix: z.string().max(4).optional(),
      suffix: z.string().max(8).optional().describe("For example %, x or K."),
      decimals: z.number().int().min(0).max(3).optional(),
      label: Words("What the number measures.", 90),
      source: Words("Where it comes from.", 80).optional(),
      quote: z
        .object({
          text: Words("What the customer said.", 140),
          by: Words("Name and role.", 60).optional(),
        })
        .strict()
        .optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    value: 3.2,
    suffix: "x",
    decimals: 1,
    label: "faster scheduling for teams that switch",
    source: "Based on 1,200 teams, 2025",
    tone: "accent",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const quote = p.quote;
    const layers = [
      background(p.tone),
      title("number", "{n}", {
        role: "display",
        scale: 2.4,
        fit: "fill",
        maxLines: 1,
        color:
          p.tone === "accent" || p.tone === "accent2" || p.tone === "ink" ? "ground" : "accent",
        layout: L(box(1, quote ? 6 : 11, 2, 4), box(1, 12, 1, 3), undefined, {
          valign: "center",
          social: true,
        }),
        in: anim("count", 0.1, {
          duration: 1.4,
          ease: "outExpo",
          count: clean({
            from: 0,
            to: p.value,
            decimals: p.decimals,
            prefix: p.prefix,
            suffix: p.suffix,
            separator: true,
          }),
        }),
      }),
      text("label", p.label, {
        role: "headline",
        scale: 0.8,
        color: ink.color,
        maxLines: 3,
        fit: "fill",
        layout: L(box(1, quote ? 6 : 9, 7, 3), box(1, 12, 4, 3), undefined, {
          valign: "start",
          social: true,
        }),
        in: enter(0.7),
      }),
    ];
    if (p.source) {
      layers.push(
        text("source", p.source, {
          role: "body",
          scale: 0.8,
          color: ink.muted,
          maxLines: 2,
          layout: L(box(1, quote ? 6 : 8, 10, 1), box(1, 12, 7, 1), undefined, {
            valign: "end",
            social: true,
          }),
          in: enter(1.2),
        }),
      );
    }
    if (quote) {
      layers.push(
        layer(
          "quote-mark",
          "shape",
          {
            kind: "rect",
            fill: p.tone === "ground" || p.tone === undefined ? "accent" : "ground",
            radius: 0.5,
          },
          {
            layout: L(box(8, 1, 3, 1), box(1, 1, 9, 1), undefined, { overlap: true }),
            in: anim("pop", 0.9, { duration: 0.4 }),
          },
        ),
        text("quote", `“${quote.text}”`, {
          role: "subhead",
          color: ink.color,
          maxLines: 6,
          fit: "fill",
          layout: L(box(8, 5, 4, 5), box(2, 11, 9, 2), undefined, { valign: "center" }),
          in: enter(1.1),
        }),
      );
      if (quote.by) {
        layers.push(
          text("quote-by", quote.by, {
            role: "label",
            color: ink.muted,
            layout: L(box(8, 5, 9, 2), box(2, 11, 11, 1), undefined, { valign: "start" }),
            in: enter(1.5),
          }),
        );
      }
    }
    return { layers };
  },
});

/** Comparison: before and after, or us and them. */
const comparison = defineTemplate({
  id: "comparison",
  genre: "product-launch",
  title: "Comparison",
  description: "Two columns of short points, the old way and the new way, building row by row.",
  use: "Show the gap between the old way and the product. Same number of points on both sides, three at most, parallel wording.",
  params: z
    .object({
      title: Words("A heading above the columns.", 60).optional(),
      leftLabel: Words("Heading of the left column.", 24),
      rightLabel: Words("Heading of the right column.", 24),
      left: z.array(Words("A point.", 36)).min(2).max(4),
      right: z.array(Words("A point.", 36)).min(2).max(4),
      leftIcon: z.string().optional().describe("Icon for left points. Default: x."),
      rightIcon: z.string().optional().describe("Icon for right points. Default: check."),
    })
    .strict()
    .refine(
      (v) => v.left.length === v.right.length,
      "Both columns need the same number of points.",
    ),
  example: {
    title: "Before and after",
    leftLabel: "Before",
    rightLabel: "With Orbit",
    left: ["Ten emails to book one call", "Meetings eat the mornings", "Time zones by hand"],
    right: ["One link", "Focus blocks stay free", "Zones handled for you"],
  },
  expand(p, scene) {
    const settled = 0.7 + 0.3 * (p.left.length + p.right.length) + 0.8;
    const beats = holdBeats(scene.seconds, settled, 2);
    const nodes = [
      ...p.left.map((label) => ({ label, icon: p.leftIcon ?? "x", tone: "muted" as const })),
      ...p.right.map((label) => ({ label, icon: p.rightIcon ?? "check", tone: "accent" as const })),
    ];
    const layers = [
      background("ground"),
      layer(
        "diagram",
        "diagram",
        clean({ kind: "comparison", nodes, title: p.title, columns: [p.leftLabel, p.rightLabel] }),
        {
          layout: L(box(1, 12, 2, 10), box(1, 12, 2, 10), undefined, { valign: "center" }),
          in: anim("pop", 0.2, { unit: "items", stagger: 0.3, duration: 0.5 }),
          ...(beats.length > 0
            ? { during: beats.map((at) => anim("bump", at, { duration: 0.4, scale: 1.02 })) }
            : {}),
        },
      ),
    ];
    return { layers };
  },
});

/** Logo wall: logos the user provides, in a clean grid. */
const logoWall = defineTemplate({
  id: "logo-wall",
  genre: "product-launch",
  title: "Logo wall",
  description:
    "A heading and a grid of customer or partner logos. Only the logo files you provide are used.",
  use: "Social proof. Four to eight logos, all in one color or one style. Never draw or invent a logo; put the files in the project.",
  params: z
    .object({
      title: Words("For example Trusted by teams at.", 60),
      logos: z
        .array(z.string().min(1))
        .min(2)
        .max(8)
        .describe("Logo images in the project (PNG, SVG, WebP)."),
      tone: ToneParam,
    })
    .strict(),
  example: {
    title: "Trusted by teams at",
    logos: ["assets/logos/a.svg", "assets/logos/b.svg", "assets/logos/c.svg", "assets/logos/d.svg"],
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const n = p.logos.length;
    const perRow = n <= 4 ? n : Math.ceil(n / 2);
    const rows = Math.ceil(n / perRow);
    const span = Math.max(2, Math.floor(10 / perRow));
    const startCol = 2 + Math.floor((10 - span * perRow) / 2);
    const rowH = rows === 1 ? 3 : 2;
    const layers = [
      background(p.tone),
      title("title", p.title, {
        role: "headline",
        scale: 0.8,
        color: ink.color,
        align: "center",
        fit: "fill",
        maxLines: 2,
        layout: L(box(2, 10, 2, 2), box(1, 12, 3, 2), undefined, { valign: "center" }),
        in: enter(0),
      }),
    ];
    p.logos.forEach((src, i) => {
      const r = Math.floor(i / perRow);
      const c = i % perRow;
      const tallRow = 5 + i * 1.5;
      layers.push(
        layer(
          `logo-${i + 1}`,
          "image",
          { src, fit: "contain" },
          {
            layout: L(
              box(startCol + c * span, span, 5 + r * rowH, rowH),
              box(3 + (i % 2) * 5, 4, Math.floor(tallRow), 2),
              undefined,
              { align: "center", valign: "center" },
            ),
            in: anim("rise", 0.4 + i * 0.12, { duration: 0.5, distance: 0.3 }),
          },
        ),
      );
    });
    return { layers };
  },
});

/** Call to action end card. */
const ctaEndCard = defineTemplate({
  id: "cta-end-card",
  genre: "product-launch",
  title: "Call to action end card",
  description: "The closing card: a line, the one thing to do, and where to do it.",
  use: "The last scene. One action only. Make the URL or command impossible to miss and hold it for at least three seconds.",
  params: z
    .object({
      headline: Words("The closing line.", 70),
      action: Words("The one thing to do, on a button. For example Try it free.", 32),
      url: Words("Where. A short URL or command.", 48).optional(),
      tagline: Words("A last small line.", 70).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    headline: "Plan less. **Do more.**",
    action: "Try Orbit free",
    url: "orbit.app",
    tone: "accent",
  },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    const solid = p.tone === "accent" || p.tone === "accent2" || p.tone === "ink";
    const layers = [
      background(p.tone),
      title("headline", p.headline, {
        role: "display",
        scale: 1.7,
        color: ink.color,
        emphasis: ink.emphasis,
        align: "center",
        fit: "fill",
        maxLines: 3,
        layout: place(scene, box(2, 10, 2, 4), box(1, 12, 2, 3), [3, 3], {
          valign: "end",
          square: box(1, 12, 3, 3),
        }),
        in: enter(0),
      }),
      layer(
        "button",
        "shape",
        { kind: "rect", fill: solid ? "ground" : "accent", radius: 0.5 },
        {
          layout: place(scene, box(4, 6, 7, 2), box(2, 10, 6, 2), [7, 1], {
            square: box(2, 10, 7, 2),
            align: "center",
            valign: "center",
          }),
          in: anim("pop", 0.55, { duration: 0.6 }),
        },
      ),
      text("action", p.action, {
        role: "subhead",
        scale: 1.2,
        weight: 700,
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
        layout: place(scene, box(4, 6, 7, 2), box(2, 10, 6, 2), [7, 1], {
          square: box(2, 10, 7, 2),
          align: "center",
          valign: "center",
          overlap: true,
        }),
        in: enter(0.75),
      }),
    ];
    if (p.url) {
      layers.push(
        text("url", p.url, {
          role: "headline",
          scale: 1.0,
          color: ink.color,
          align: "center",
          fit: "fill",
          maxLines: 1,
          layout: place(scene, box(3, 8, 9, 2), box(1, 12, 8, 2), [8, 1], {
            square: box(1, 12, 9, 2),
            valign: "center",
          }),
          in: enter(1.0),
        }),
      );
    }
    if (p.tagline) {
      layers.push(
        text("tagline", p.tagline, {
          role: "caption",
          color: ink.muted,
          align: "center",
          maxLines: 2,
          layout: place(scene, box(3, 8, 11, 1), box(1, 12, 9, 1), [9, 1], {
            square: box(1, 12, 11, 1),
            valign: "center",
          }),
          in: enter(1.3),
        }),
      );
    }
    return { layers };
  },
});

export const MARKETING_TEMPLATES = [
  heroTitle,
  problemStatement,
  productReveal,
  featureCallout,
  benefitList,
  statProof,
  comparison,
  logoWall,
  ctaEndCard,
];

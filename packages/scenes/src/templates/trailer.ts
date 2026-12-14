import type { Layer } from "@marketingagent/schema";
import { z } from "zod";
import {
  anim,
  background,
  box,
  clean,
  holdBeats,
  L,
  layer,
  localTime,
  text,
  title,
  Words,
} from "./kit.js";
import { defineTemplate, type TemplateScene } from "./types.js";

/**
 * The trailer and title sequence templates. A trailer is built from a small number of shot kinds:
 * the cold open (atmosphere, no title), the card (a few words on black that arrive on a slam cut),
 * the title reveal (the name, in 3D, lit), the stinger (one more hit after the title) and the
 * end card. A title sequence is built from name cards and a crawl. Everything here is timed from
 * the scene's own start, so the music and the sound effects can find the hits from the motion.
 */

const ENVIRONMENTS = ["studio", "noir", "neon", "sunset", "daylight"] as const;
const MATERIALS = ["chrome", "gold", "copper", "brushed", "plastic", "matte", "glass"] as const;

const WORLD = L(box(1, 12, 1, 12), box(1, 12, 1, 12));

/** How many seconds a card needs: a viewer reads about 3.3 words a second, plus the slam's beat. */
export function cardSeconds(words: number, hold = 0): number {
  return Math.round((0.9 + words * 0.32 + hold) * 10) / 10;
}

const wordCount = (value: string) => value.split(/\s+/).filter(Boolean).length;

function dust(count: number, spread: [number, number, number]) {
  return {
    id: "motes",
    kind: "dust" as const,
    count,
    spread,
    color: "accent" as const,
    reflect: false,
  };
}

// ---- cold open ---------------------------------------------------------------------------------

const ColdOpenParams = z
  .object({
    atmosphere: z
      .enum(["dust", "monolith", "horizon"])
      .optional()
      .describe(
        "dust: motes drifting in a beam of light. monolith: a dark slab in a mirror floor. horizon: a long empty floor with a light on the far edge. Default dust.",
      ),
    line: Words("A single quiet line that appears late in the scene (optional).", 60).optional(),
    environment: z.enum(ENVIRONMENTS).optional().describe("Default noir."),
    duration: z.number().min(2).max(14).optional().describe("Seconds. Default 5."),
    seed: z.number().int().optional(),
  })
  .strict();

export const trailerColdOpen = defineTemplate({
  id: "trailer-cold-open",
  genre: "trailer",
  title: "Cold open",
  description:
    "An atmosphere with no title: a slow push through dust, a monolith or an empty horizon, and at most one quiet line.",
  use: "The first shot of a trailer. Nothing is explained. Let it breathe, then cut to the first card.",
  params: ColdOpenParams,
  example: { atmosphere: "monolith", line: "Some things are built to last." },
  expand(p) {
    const duration = p.duration ?? (p.line ? 7 : 5);
    const kind = p.atmosphere ?? "dust";
    const objects: object[] = [dust(kind === "dust" ? 220 : 120, [10, 5, 7])];
    if (kind === "monolith") {
      objects.push({
        id: "slab",
        kind: "slab",
        dimensions: [1.3, 3.4, 0.3],
        radius: 0.03,
        material: "brushed",
        color: "muted",
        position: [0, 0.6, 0],
        in: { kind: "rise", at: 0, duration: Math.min(2.5, duration * 0.5), distance: 0.8 },
      });
    }
    const layers: Layer[] = [
      background("ground"),
      layer(
        "world",
        "scene3d",
        clean({
          environment: p.environment ?? "noir",
          seed: p.seed ?? 3,
          floor: kind === "dust" ? undefined : { kind: "mirror", reflection: 0.5, y: -1.1 },
          camera: {
            from: [0, 0.2, kind === "horizon" ? 9 : 7],
            to: [0, kind === "monolith" ? 0.5 : 0, 0],
            shake: 0.012,
            moves: [
              { kind: "dolly", at: 0, duration, distance: 1.6, ease: "smooth" },
              {
                kind: "orbit",
                at: 0,
                duration,
                degrees: kind === "horizon" ? 0 : 9,
                ease: "smooth",
              },
            ],
          },
          objects,
        }),
        { layout: WORLD },
      ),
    ];
    if (p.line) {
      layers.push(
        text("line", p.line, {
          role: "subhead",
          color: "ink",
          align: "center",
          in: anim("fade", duration * 0.2, { duration: 0.6 }),
          out: anim("fade", duration - 0.7, { duration: 0.5 }),
          // The line keeps breathing while the camera drifts: a slow swell every 1.8 s.
          during: holdBeats(duration, duration * 0.2 + 1.8, 1.8, 1.2).map((at) =>
            anim("bump", at, { duration: 0.8, scale: 1.04 }),
          ),
          layout: L(box(2, 10, 10, 2), box(1, 12, 9, 2), undefined, { valign: "center" }),
        }),
      );
    }
    return { layers, duration };
  },
});

// ---- card --------------------------------------------------------------------------------------

const CardParams = z
  .object({
    text: Words("The words of the card. Few: three to six.", 80),
    kicker: Words("A small line above the words (optional).", 40).optional(),
    emphasis: z.string().optional().describe("One word of the text that gets the accent color."),
    hold: z
      .number()
      .min(0)
      .max(4)
      .optional()
      .describe("Extra seconds after the words can be read. Default 0."),
    slam: z
      .boolean()
      .optional()
      .describe(
        "The words land on the cut with a hard hit and a flash, instead of fading in. Default true.",
      ),
    duration: z.number().min(0.8).max(8).optional().describe("Seconds. Default: the reading time."),
  })
  .strict();

export const trailerCard = defineTemplate({
  id: "trailer-card",
  genre: "trailer",
  title: "Title card",
  description:
    "A few words on black that arrive on a slam cut, with a slow push while they are read.",
  use: "The beat between pictures. Write it as a claim or a question, three to six words. It holds for its reading time, never less.",
  params: CardParams,
  example: { text: "Every second counts", emphasis: "second", kicker: "This winter" },
  expand(p) {
    const words = wordCount(p.text) + (p.kicker ? wordCount(p.kicker) : 0);
    const duration = p.duration ?? cardSeconds(words, p.hold ?? 0);
    const slam = p.slam ?? true;
    const layers: Layer[] = [background("ground")];
    if (p.kicker) {
      layers.push(
        text("kicker", p.kicker, {
          role: "label",
          color: "muted",
          align: "center",
          in: anim("fade", slam ? 0.12 : 0.4, { duration: 0.3 }),
          layout: L(box(2, 10, 3, 1), box(1, 12, 3, 1), undefined, { valign: "end" }),
        }),
      );
    }
    layers.push(
      title("words", p.text, {
        color: "ink",
        align: "center",
        ...(p.emphasis ? { emphasis: "accent" as const } : {}),
        balance: true,
        scale: 0.75,
        fit: "shrink" as const,
        in: slam
          ? anim("pop", 0, { duration: 0.22, ease: "outExpo", overshoot: 0.04 })
          : anim("fade", 0.2, { duration: 0.8 }),
        layout: L(box(1, 12, 4, 5), box(1, 12, 4, 5), undefined, { valign: "center" }),
      }),
    );
    // One push for the whole card, taken by the camera so every layer moves together. It arrives
    // fast and settles ("out"), which reads as weight, and it is not a constant speed crawl.
    return {
      layers,
      duration,
      camera: { moves: [{ at: 0, duration, to: { zoom: 1.04 }, ease: "out" }] },
    };
  },
});

// ---- title reveal ------------------------------------------------------------------------------

const Title3DParams = z
  .object({
    title: Words("The title. One to three short words.", 24),
    tagline: Words("A line under the title (optional).", 60).optional(),
    material: z.enum(MATERIALS).optional().describe("Default chrome."),
    environment: z.enum(ENVIRONMENTS).optional().describe("Default noir."),
    duration: z.number().min(3).max(12).optional().describe("Seconds. Default 6."),
    seed: z.number().int().optional(),
  })
  .strict();

export const trailerTitle3d = defineTemplate({
  id: "trailer-title-3d",
  genre: "trailer",
  title: "Title reveal",
  description:
    "The title in extruded 3D on a mirror floor: it rises out of the dark, a bar of light sweeps across it, the camera dollies in, and the tagline follows.",
  use: "The reveal. Put it right after a breath of silence. Keep the title to a few letters wide: it reads as a logo.",
  params: Title3DParams,
  example: { title: "Nightfall", tagline: "Coming this winter" },
  expand(p) {
    const duration = p.duration ?? 6;
    const layers: Layer[] = [
      background("ground"),
      layer(
        "world",
        "scene3d",
        {
          environment: p.environment ?? "noir",
          seed: p.seed ?? 5,
          floor: { kind: "mirror", reflection: 0.55, y: -0.95 },
          camera: {
            from: [0, 0.35, 7.2],
            shake: 0.006,
            moves: [
              { kind: "dolly", at: 0, duration, distance: 1.4, ease: "out" },
              { kind: "orbit", at: 0, duration, degrees: 9, ease: "smooth" },
            ],
          },
          objects: [
            {
              id: "title",
              kind: "text",
              text: p.title,
              maxWidth: 6.2,
              size: 1.1,
              depth: 0.4,
              bevel: 0.035,
              material: p.material ?? "chrome",
              color: "ink",
              sweep: [1.5, Math.min(duration - 1.2, 4)],
              in: { kind: "rise", at: 0.2, duration: 1.3, distance: 1.4 },
            },
            dust(150, [10, 5, 7]),
          ],
        },
        { layout: WORLD },
      ),
    ];
    if (p.tagline) {
      layers.push(
        text("tagline", p.tagline, {
          role: "label",
          color: "ink",
          align: "center",
          tracking: 0.3,
          case: "upper",
          in: anim("fade", Math.min(duration - 1.5, 2.8), { duration: 0.9 }),
          during: holdBeats(
            duration >= 7.5 ? duration : undefined,
            Math.min(duration - 1.5, 2.8) + 1.9,
            1.8,
            0.8,
          ).map((at) => anim("bump", at, { duration: 0.8, scale: 1.04 })),
          layout: L(box(2, 10, 10, 1), box(1, 12, 10, 1), undefined, { valign: "center" }),
        }),
      );
    }
    return { layers, duration };
  },
});

// ---- stinger -----------------------------------------------------------------------------------

const StingerParams = z
  .object({
    line: Words("The last hit: a date, a place, a promise.", 50),
    sub: Words("A smaller line under it (optional).", 50).optional(),
    duration: z.number().min(1.2).max(6).optional().describe("Seconds. Default 3.4."),
  })
  .strict();

export const trailerStinger = defineTemplate({
  id: "trailer-stinger",
  genre: "trailer",
  title: "Stinger and end card",
  description:
    "The last hit after the title: one line slams in with a flash and holds, with a small line under it.",
  use: "The very end: the release date, or the one line you want remembered. Hold it for a second after it lands.",
  params: StingerParams,
  example: { line: "This winter", sub: "Only in cinemas" },
  expand(p) {
    const duration = p.duration ?? 3.4;
    const layers: Layer[] = [
      background("ground"),
      title("line", p.line, {
        color: "ink",
        align: "center",
        fit: "shrink" as const,
        in: anim("pop", 0.05, { duration: 0.2, ease: "outExpo", overshoot: 0.05 }),
        layout: L(box(1, 12, 4, 4), box(1, 12, 4, 4), undefined, { valign: "center" }),
      }),
    ];
    if (p.sub) {
      layers.push(
        text("sub", p.sub, {
          role: "label",
          color: "muted",
          align: "center",
          tracking: 0.25,
          case: "upper",
          in: anim("fade", 0.45, { duration: 0.5 }),
          layout: L(box(2, 10, 9, 1), box(1, 12, 9, 1), undefined, { valign: "start" }),
        }),
      );
    }
    return {
      layers,
      duration,
      camera: { moves: [{ at: 0, duration, to: { zoom: 1.03 }, ease: "out" }] },
    };
  },
});

// ---- credits -----------------------------------------------------------------------------------

export const CreditCardSchema = z
  .object({
    role: z.string().min(1).max(40),
    names: z.array(z.string().min(1).max(40)).min(1).max(4),
  })
  .strict();

/** The credits file: `credits.json` in the project, read by the credits templates. */
export const CreditsFileSchema = z
  .object({
    schema: z.literal(1),
    cards: z.array(CreditCardSchema).max(24).default([]),
    crawl: z
      .array(
        z
          .object({
            heading: z.string().min(1).max(40),
            names: z.array(z.string().min(1).max(40)).min(1).max(8),
          })
          .strict(),
      )
      .max(24)
      .default([]),
  })
  .strict();
export type CreditsFile = z.infer<typeof CreditsFileSchema>;

function readCredits(file: string, scene: TemplateScene): CreditsFile {
  const parsed = CreditsFileSchema.safeParse(
    JSON.parse(Buffer.from(scene.read(file)).toString("utf8")),
  );
  if (!parsed.success) {
    throw new Error(
      `${file} is not valid: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    );
  }
  return parsed.data;
}

const NameCardsParams = z
  .object({
    cards: z
      .array(CreditCardSchema)
      .min(1)
      .max(12)
      .optional()
      .describe("Role and names, in order."),
    file: z.string().optional().describe("Or a credits.json file in the project (its `cards`)."),
    each: z.number().min(1.2).max(5).optional().describe("Seconds a card stays. Default 2.6."),
    over: z
      .enum(["dark", "3d"])
      .optional()
      .describe(
        "dark: type on the pack's ground. 3d: the name is extruded in 3D, lit and swept. Default dark.",
      ),
    image: z
      .string()
      .optional()
      .describe("An image in the project to play under the type (a slow push)."),
    environment: z.enum(ENVIRONMENTS).optional(),
  })
  .strict();

export const titleNameCards = defineTemplate({
  id: "title-name-cards",
  genre: "trailer",
  title: "Name cards",
  description:
    "Opening credits: a role and a name at a time, over the dark, over a slow picture or on extruded 3D type, each card cutting straight to the next.",
  use: "The title sequence. Three to six cards. The most important name goes last. Keep names to a line.",
  params: NameCardsParams,
  example: {
    cards: [
      { role: "A film by", names: ["Mara Voss"] },
      { role: "Starring", names: ["Ilan Reyes", "June Okafor"] },
    ],
    over: "3d",
  },
  expand(p, scene) {
    const cards = p.cards ?? (p.file ? readCredits(p.file, scene).cards : []);
    if (cards.length === 0) throw new Error('Give "cards" or a "file" with cards in it.');
    const each = p.each ?? 2.6;
    const total = Math.round(cards.length * each * 10) / 10;
    const layers: Layer[] = [background("ground")];
    if (p.image) {
      layers.push(
        layer(
          "picture",
          "image",
          { src: p.image, fit: "cover", opacity: 0.55 },
          {
            layout: { box: box(1, 12, 1, 12), frame: "full" },
            during: [anim("push-in", 0, { duration: total, ease: "drift" })],
            camera: false,
          },
        ),
      );
    }
    if (p.over === "3d") {
      layers.push(
        layer(
          "world",
          "scene3d",
          {
            environment: p.environment ?? "noir",
            seed: 9,
            camera: {
              from: [0, 0.2, 7],
              shake: 0.008,
              moves: [{ kind: "dolly", at: 0, duration: total, distance: 1, ease: "smooth" }],
            },
            objects: [
              dust(120, [10, 5, 7]),
              ...cards.map((c, i) => ({
                id: `name${i}`,
                kind: "text" as const,
                text: c.names.join("\n"),
                maxWidth: 5.4,
                size: 0.62,
                depth: 0.22,
                bevel: 0.02,
                material: "chrome" as const,
                color: "ink" as const,
                position: [0, -0.35, 0] as [number, number, number],
                sweep: [i * each + 0.7],
                in: { kind: "fade" as const, at: i * each, duration: 0.2 },
                out: { at: (i + 1) * each - 0.2, duration: 0.18 },
              })),
            ],
          },
          { layout: WORLD },
        ),
      );
    }
    cards.forEach((c, i) => {
      const at = i * each;
      const out =
        i === cards.length - 1 ? undefined : anim("fade", at + each - 0.18, { duration: 0.18 });
      layers.push(
        text(`role${i}`, c.role, {
          role: "label",
          color: "muted",
          align: "center",
          tracking: 0.3,
          case: "upper",
          in: anim("fade", at + 0.05, { duration: 0.3 }),
          ...(out ? { out } : {}),
          layout: L(box(2, 10, p.over === "3d" ? 3 : 3, 1), box(1, 12, 3, 1), undefined, {
            valign: "end",
          }),
        }),
      );
      if (p.over !== "3d") {
        layers.push(
          title(`names${i}`, c.names.join("\n"), {
            color: "ink",
            align: "center",
            scale: 0.8,
            fit: "shrink" as const,
            in: anim("fade", at + 0.15, { duration: 0.4 }),
            ...(out ? { out } : {}),
            layout: L(box(1, 12, 4, 5), box(1, 12, 4, 5), undefined, { valign: "center" }),
          }),
        );
      }
    });
    return { layers, duration: total };
  },
});

const CrawlParams = z
  .object({
    sections: z
      .array(
        z
          .object({
            heading: z.string().min(1).max(40),
            names: z.array(z.string().min(1).max(40)).min(1).max(8),
          })
          .strict(),
      )
      .min(1)
      .max(12)
      .optional(),
    file: z.string().optional().describe("Or a credits.json file in the project (its `crawl`)."),
    pace: z.number().min(0.4).max(1.4).optional().describe("Lines per second. Default 0.8."),
  })
  .strict();

export const creditsCrawl = defineTemplate({
  id: "credits-crawl",
  genre: "trailer",
  title: "End crawl",
  description:
    "The end credits: headings and names rise through the frame at a steady pace and leave at the top.",
  use: "After the end card, or as the last scene of a title sequence. Plain and slow; it is read by few and must not distract from the music.",
  params: CrawlParams,
  example: {
    sections: [
      { heading: "Directed by", names: ["Mara Voss"] },
      { heading: "Music", names: ["Tobias Lind"] },
    ],
  },
  expand(p, scene) {
    const sections = p.sections ?? (p.file ? readCredits(p.file, scene).crawl : []);
    if (sections.length === 0) throw new Error('Give "sections" or a "file" with a crawl in it.');
    const pace = p.pace ?? 0.8;
    const gap = 1 / pace;
    const rise = 4.4;
    const rows: { id: string; value: string; role: "label" | "headline" }[] = [];
    sections.forEach((s, i) => {
      rows.push({ id: `h${i}`, value: s.heading, role: "label" });
      for (const [k, n] of s.names.entries()) {
        rows.push({ id: `n${i}-${k}`, value: n, role: "headline" });
      }
      rows.push({ id: `gap${i}`, value: "", role: "label" });
    });
    const layers: Layer[] = [background("ground")];
    let at = 0.4;
    for (const row of rows) {
      if (row.value) {
        layers.push(
          text(row.id, row.value, {
            role: row.role,
            color: row.role === "label" ? ("muted" as const) : ("ink" as const),
            align: "center",
            scale: row.role === "headline" ? 0.7 : 1,
            fit: "shrink" as const,
            ...(row.role === "label" ? { tracking: 0.3 } : {}),
            case: row.role === "label" ? "upper" : "none",
            in: {
              preset: "slide",
              direction: "up",
              distance: 7,
              at,
              duration: rise,
              ease: "drift",
            },
            out: {
              preset: "slide",
              direction: "up",
              distance: 7,
              at: at + rise,
              duration: rise,
              ease: "drift",
            },
            layout: L(box(2, 10, 6, 2), box(1, 12, 6, 2), undefined, {
              valign: "center",
              overlap: true,
            }),
          }),
        );
      }
      at += gap * (row.value ? 1 : 0.8);
    }
    return { layers, duration: Math.round((at + 2 * rise) * 10) / 10 };
  },
});

export const TRAILER_TEMPLATES = [
  trailerColdOpen,
  trailerCard,
  trailerTitle3d,
  trailerStinger,
  titleNameCards,
  creditsCrawl,
];

void localTime;

import { z } from "zod";
import {
  AlignParam,
  anim,
  background,
  box,
  clean,
  enter,
  inkOn,
  L,
  type LocalTime,
  layer,
  localTime,
  paceGap,
  reveal,
  text,
  timeOf,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

const Tone = z.enum(["accent", "accent2", "ink", "muted"]);

/** Concept card: one idea, named and explained. */
const conceptCard = defineTemplate({
  id: "concept-card",
  genre: "explainer",
  title: "Concept card",
  description: "A big icon, a term and a one sentence definition.",
  use: "Introduce one idea at a time. The term is two or three words; the definition is one plain sentence a ten year old could repeat.",
  params: z
    .object({
      term: Words("The idea, as a short name.", 40),
      definition: Words("One plain sentence.", 150),
      icon: z.string().optional().describe("A Lucide icon name. Default: lightbulb."),
      eyebrow: Words("A small label above, such as Step 1.", 30).optional(),
    })
    .strict(),
  example: {
    eyebrow: "Idea 1",
    term: "**Compound** interest",
    definition: "Interest that earns interest, so growth speeds up over time.",
    icon: "trending-up",
  },
  expand(p) {
    const layers = [
      background("ground"),
      layer(
        "disc",
        "shape",
        { kind: "ellipse", fill: "accent" },
        {
          layout: L(box(1, 4, 3, 7), box(4, 6, 2, 4), undefined, {
            align: "center",
            valign: "center",
          }),
          in: anim("pop", 0, { duration: 0.6 }),
        },
      ),
      layer(
        "icon",
        "icon",
        { name: p.icon ?? "lightbulb", color: "ground", strokeWidth: 1.8 },
        {
          layout: L(box(2, 2, 5, 3), box(6, 2, 3, 2), undefined, {
            align: "center",
            valign: "center",
            overlap: true,
          }),
          in: anim("pop", 0.2, { duration: 0.6 }),
        },
      ),
    ];
    if (p.eyebrow) {
      layers.push(
        text("eyebrow", p.eyebrow, {
          role: "label",
          color: "accent",
          scale: 1.1,
          layout: L(box(6, 7, 3, 1), box(1, 12, 6, 1), undefined, { valign: "end" }),
          in: enter(0.4),
        }),
      );
    }
    layers.push(
      title("term", p.term, {
        role: "headline",
        scale: 1.2,
        color: "ink",
        emphasis: "accent",
        fit: "fill",
        maxLines: 3,
        layout: L(box(6, 7, 4, 3), box(1, 12, 7, 2), undefined, { valign: "center" }),
        in: enter(0.5),
      }),
      text("definition", p.definition, {
        role: "subhead",
        scale: 0.85,
        color: "muted",
        maxLines: 5,
        layout: L(box(6, 6, 7, 3), box(1, 12, 9, 3), undefined, { valign: "start" }),
        in: enter(1.0),
      }),
    );
    return { layers };
  },
});

/** Icon grid: three to six things, each with an icon and a label. */
const iconGrid = defineTemplate({
  id: "icon-grid",
  genre: "explainer",
  title: "Icon grid",
  description: "A heading and a grid of three to six icons with labels, arriving one by one.",
  use: "Lists of parts, types or examples. One word or two per label. Give each item an `at` to land it on the word it names in the voiceover.",
  params: z
    .object({
      title: Words("A heading.", 70).optional(),
      items: z
        .array(
          z
            .object({
              icon: z.string(),
              label: Words("One or two words.", 24),
              caption: Words("A short line under the label.", 50).optional(),
              at: localTime.optional(),
            })
            .strict(),
        )
        .min(3)
        .max(6),
    })
    .strict(),
  example: {
    title: "Three kinds of **memory**",
    items: [
      { icon: "zap", label: "Short term", caption: "Seconds" },
      { icon: "database", label: "Working", caption: "Minutes" },
      { icon: "infinity", label: "Long term", caption: "Years" },
    ],
  },
  expand(p, scene) {
    const n = p.items.length;
    const gap = paceGap(scene.seconds, n, 0.5, 0.45, 1.6);
    const layers = [background("ground")];
    if (p.title) {
      layers.push(
        title("title", p.title, {
          role: "headline",
          color: "ink",
          emphasis: "accent",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(2, 10, 2, 2), box(1, 12, 2, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    const cols = n <= 4 ? n : 3;
    const rowsN = Math.ceil(n / cols);
    const span = Math.floor(12 / cols);
    const startCol = 1 + Math.floor((12 - span * cols) / 2);
    const cellRows = rowsN === 1 ? 6 : 4;
    const topRow = p.title ? (rowsN === 1 ? 4 : 4) : rowsN === 1 ? 4 : 3;
    // Tall: two columns. Four cells or fewer get a caption row; five or six are compact.
    const tallCols = 2;
    const tallRows = Math.ceil(n / tallCols);
    const captioned = n <= 4 && p.items.some((it) => it.caption);
    const tallCell = Math.max(2, Math.min(4, Math.floor(8 / tallRows)));
    const tallTop = 4 + Math.floor((8 - tallCell * tallRows) / 2);
    p.items.forEach((item, i) => {
      const at: LocalTime = timeOf(item.at, i, 0.5, gap);
      const r = Math.floor(i / cols);
      const c = i % cols;
      const tr = Math.floor(i / tallCols);
      const tc = i % tallCols;
      const iconRows = Math.ceil(cellRows * 0.55);
      const cell = box(startCol + c * span, span, topRow + r * cellRows, cellRows);
      const single = n <= 3 && !p.items.some((it) => it.caption);
      const tallBox = single
        ? box(2, 10, 4 + i * 3, 2)
        : box(1 + tc * 6, 6, tallTop + tr * tallCell, tallCell);
      const tallIcon = captioned ? 2 : tallCell >= 3 ? 2 : 1;
      layers.push(
        layer(
          `card-${i + 1}`,
          "shape",
          { kind: "rect", fill: "surface", radius: 0.12 },
          {
            layout: L({ ...cell, span: Math.max(span, 1) }, tallBox, undefined, {
              overlap: true,
            }),
            in: anim("pop", at, { duration: 0.5 }),
          },
        ),
        layer(
          `icon-${i + 1}`,
          "icon",
          { name: item.icon, color: i % 2 === 0 ? "accent" : "accent2", strokeWidth: 1.8 },
          {
            layout: L(
              { ...cell, rows: iconRows },
              single ? box(3, 2, tallBox.row, 2) : { ...tallBox, rows: tallIcon },
              undefined,
              {
                align: "center",
                valign: "center",
                overlap: true,
              },
            ),
            in: anim("pop", typeof at === "number" ? at + 0.1 : at, { duration: 0.5 }),
          },
        ),
        text(`label-${i + 1}`, item.label, {
          role: "subhead",
          scale: 1.05,
          color: "ink",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(
            {
              ...cell,
              row: cell.row + iconRows,
              rows: item.caption ? 1 : Math.floor(cellRows * 0.45),
            },
            single
              ? { ...box(5, 7, tallBox.row, 2) }
              : { ...tallBox, row: tallBox.row + tallIcon, rows: tallCell - tallIcon > 0 ? 1 : 1 },
            undefined,
            { valign: item.caption ? "end" : "center", overlap: true },
          ),
          in: enter(typeof at === "number" ? at + 0.2 : at),
        }),
      );
      if (item.caption) {
        layers.push(
          text(`caption-${i + 1}`, item.caption, {
            role: "body",
            scale: 0.85,
            color: "muted",
            align: "center",
            maxLines: 2,
            layout: L(
              { ...cell, row: cell.row + iconRows + 1, rows: Math.max(1, cellRows - iconRows - 1) },
              { ...tallBox, row: tallBox.row + tallIcon + 1, rows: 1 },
              undefined,
              { valign: "start", overlap: true },
            ),
            in: enter(typeof at === "number" ? at + 0.3 : at),
          }),
        );
      }
    });
    return { layers };
  },
});

/** Diagram: a flow, cycle, timeline or stack that builds one step at a time. */
const diagram = defineTemplate({
  id: "diagram",
  genre: "explainer",
  title: "Diagram",
  description:
    "A flow, cycle, timeline or stack of two to six steps, each arriving at its own time.",
  use: "Explain a process or a structure. Give every step an `at` that lands on the word naming it in the voiceover, or leave it out for an even rhythm. Labels are two to four words.",
  params: z
    .object({
      kind: z.enum(["flow", "cycle", "timeline", "stack"]),
      headline: Words("What the diagram shows.", 70).optional(),
      steps: z
        .array(
          z
            .object({
              label: Words("Two to four words.", 32),
              note: Words("A short line (flow and stack only).", 60).optional(),
              icon: z.string().optional(),
              tone: Tone.optional(),
              at: localTime.optional().describe("When the step appears."),
            })
            .strict(),
        )
        .min(2)
        .max(6),
      center: Words("For cycle: the label in the middle.", 30).optional(),
    })
    .strict(),
  example: {
    kind: "flow",
    headline: "How a **request** travels",
    steps: [
      { label: "Browser", icon: "globe" },
      { label: "Server", icon: "database" },
      { label: "Response", icon: "send" },
    ],
  },
  expand(p, scene) {
    const n = p.steps.length;
    // A diagram is explained step by step: up to 3.6 s a step, the pace of a sentence of narration.
    const gap = paceGap(scene.seconds, n, 0.6, 1.1, 3.6);
    const times = p.steps.map((s, i) => timeOf(s.at, i, 0.6, gap));
    const nodes = p.steps.map((s) =>
      clean({
        label: s.label,
        note: s.note,
        icon: s.icon,
        tone: s.tone ?? (p.kind === "stack" ? undefined : "accent"),
      }),
    );
    const during = [];
    const num = (t: LocalTime, d: number): LocalTime =>
      typeof t === "number" ? Math.max(0, t + d) : t;
    p.steps.forEach((_, i) => {
      during.push(reveal("items", i, times[i] as LocalTime, "pop", { duration: 0.5 }));
    });
    // Connectors draw just before the step they lead to.
    if (p.kind === "flow") {
      for (let j = 0; j < n - 1; j += 1)
        during.push(
          reveal("paths", j, num(times[j + 1] as LocalTime, -0.3), "draw", { duration: 0.35 }),
        );
    } else if (p.kind === "cycle") {
      for (let j = 0; j < n; j += 1) {
        const target = (j + 1) % n;
        const at =
          target === 0
            ? num(times[n - 1] as LocalTime, 0.8)
            : num(times[target] as LocalTime, -0.3);
        during.push(reveal("paths", j, at, "draw", { duration: 0.4 }));
      }
    } else if (p.kind === "timeline") {
      during.push(reveal("paths", 0, 0.1, "draw", { duration: 0.8 }));
    }
    const layers = [background("ground")];
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.95,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 2, 2), box(1, 12, 2, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
      );
    }
    layers.push(
      layer(
        "diagram",
        "diagram",
        clean({ kind: p.kind, nodes, title: p.kind === "cycle" ? p.center : undefined }),
        {
          layout: L(
            box(1, 12, p.headline ? 4 : 2, p.headline ? 8 : 10),
            box(1, 12, p.headline ? 4 : 2, p.headline ? 8 : 10),
            undefined,
            { valign: "center" },
          ),
          during,
        },
      ),
    );
    return { layers };
  },
});

/** Metaphor: two things placed side by side so one explains the other. */
const metaphor = defineTemplate({
  id: "metaphor",
  genre: "explainer",
  title: "Metaphor scene",
  description:
    "Two big icons with a relation between them: the abstract thing and the everyday thing it resembles.",
  use: "When a concept needs an analogy. Left is the hard thing, right is the familiar one. The relation is two or three words.",
  params: z
    .object({
      a: z.object({ icon: z.string(), label: Words("The abstract thing.", 28) }).strict(),
      b: z.object({ icon: z.string(), label: Words("The familiar thing.", 28) }).strict(),
      relation: Words("For example is like, works like, vs.", 20).optional(),
      caption: Words("A line that spells out the comparison.", 100).optional(),
    })
    .strict(),
  example: {
    a: { icon: "cloud", label: "The cloud" },
    b: { icon: "house", label: "A rented storage unit" },
    relation: "is like",
    caption: "You pay for the space, someone else keeps the building.",
  },
  expand(p) {
    const layers = [
      background("ground"),
      layer(
        "a-card",
        "shape",
        { kind: "rect", fill: "accent", radius: 0.14 },
        {
          layout: L(box(1, 4, 3, 6), box(3, 8, 2, 3), undefined, { overlap: true }),
          in: anim("pop", 0, { duration: 0.6 }),
        },
      ),
      layer(
        "a-icon",
        "icon",
        { name: p.a.icon, color: "ground", strokeWidth: 1.8 },
        {
          layout: L(box(2, 2, 4, 3), box(5, 4, 2, 2), undefined, {
            align: "center",
            valign: "center",
            overlap: true,
          }),
          in: anim("pop", 0.15, { duration: 0.6 }),
        },
      ),
      text("a-label", p.a.label, {
        role: "subhead",
        scale: 1,
        color: "ink",
        align: "center",
        fit: "fill",
        maxLines: 2,
        layout: L(box(1, 4, 9, 2), box(3, 8, 5, 1), undefined, { valign: "start" }),
        in: enter(0.5),
      }),
      layer(
        "b-card",
        "shape",
        { kind: "rect", fill: "surface", radius: 0.14 },
        {
          layout: L(box(9, 4, 3, 6), box(3, 8, 7, 3), undefined, { overlap: true }),
          in: anim("pop", 1.4, { duration: 0.6 }),
        },
      ),
      layer(
        "b-icon",
        "icon",
        { name: p.b.icon, color: "accent", strokeWidth: 1.8 },
        {
          layout: L(box(10, 2, 4, 3), box(5, 4, 7, 2), undefined, {
            align: "center",
            valign: "center",
            overlap: true,
          }),
          in: anim("pop", 1.55, { duration: 0.6 }),
        },
      ),
      text("b-label", p.b.label, {
        role: "subhead",
        scale: 1,
        color: "ink",
        align: "center",
        fit: "fill",
        maxLines: 2,
        layout: L(box(9, 4, 9, 2), box(3, 8, 10, 1), undefined, { valign: "start" }),
        in: enter(1.9),
      }),
    ];
    if (p.relation) {
      layers.push(
        text("relation", p.relation, {
          role: "headline",
          scale: 0.75,
          color: "accent",
          align: "center",
          fit: "fill",
          maxLines: 2,
          layout: L(box(5, 4, 5, 2), box(3, 8, 6, 1), undefined, { valign: "center" }),
          in: enter(1.0),
        }),
      );
    }
    if (p.caption) {
      layers.push(
        text("caption", p.caption, {
          role: "subhead",
          scale: 0.8,
          color: "muted",
          align: "center",
          maxLines: 3,
          layout: L(box(2, 10, 11, 1), box(2, 10, 11, 2), undefined, { valign: "center" }),
          in: enter(2.4),
        }),
      );
    }
    return { layers };
  },
});

/** Recap: the takeaways, numbered. */
const recap = defineTemplate({
  id: "recap",
  genre: "explainer",
  title: "Recap",
  description: "A heading and the two to five things to remember, as a numbered list that builds.",
  use: "The last content scene of an explainer. Repeat the takeaways in the same words used earlier. Each point is a short phrase.",
  params: z
    .object({
      title: Words("A heading, for example Remember.", 40).optional(),
      points: z.array(Words("A takeaway.", 60)).min(2).max(5),
      align: AlignParam,
    })
    .strict(),
  example: {
    title: "What to **remember**",
    points: ["Interest earns interest", "Start early", "Time does the heavy lifting"],
  },
  expand(p) {
    const ink = inkOn("ground");
    return {
      layers: [
        background("ground"),
        title("title", p.title ?? "Remember", {
          role: "headline",
          color: ink.color,
          emphasis: ink.emphasis,
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 11, 2, 2), box(1, 12, 2, 2), undefined, { valign: "center" }),
          in: enter(0),
        }),
        layer(
          "points",
          "list",
          {
            items: p.points,
            marker: "number",
            role: "subhead",
            scale: 1.45,
            color: "ink",
            gap: 0.8,
            maxLines: 2,
          },
          {
            layout: L(box(1, 11, 4, 8), box(1, 12, 4, 8), undefined, { valign: "center" }),
            in: enter(0.6, { stagger: 0.5 }),
          },
        ),
      ],
    };
  },
});

export const EXPLAINER_TEMPLATES = [conceptCard, iconGrid, diagram, metaphor, recap];

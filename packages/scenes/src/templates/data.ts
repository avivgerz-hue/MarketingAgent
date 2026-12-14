import type { Animation } from "@marketingagent/schema";
import { z } from "zod";
import {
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
  reveal,
  ToneParam,
  text,
  title,
  Words,
} from "./kit.js";
import { defineTemplate } from "./types.js";

const Cell = z.union([z.string(), z.number()]);
const ColorRef = z.string();

/** The chart scene: one chart, one insight. */
const chart = defineTemplate({
  id: "chart",
  genre: "data-story",
  title: "Chart",
  description:
    "One chart (bar, horizontal bar, line, area, donut, bar race or world map) under a one sentence insight.",
  use: "One insight per scene. The `insight` is the sentence the viewer should leave with, with the key number **marked**. Highlight the bar, point or slice that proves it and let the rest fade back. Data comes inline or from a .csv or .json file.",
  params: z
    .object({
      kind: z.enum(["bar", "hbar", "line", "area", "donut", "race", "map"]),
      insight: Words("The sentence this chart proves. **Mark** the number.", 110),
      data: z.array(z.record(z.string(), Cell)).optional().describe("Rows, or use `src`."),
      src: z.string().optional().describe("A .csv or .json file in the project."),
      label: z
        .string()
        .optional()
        .describe("The field with the categories or dates. Default: the first field."),
      value: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("The field(s) with the numbers. For a race: one field per period."),
      title: Words(
        "A small title over the chart, for example the metric and the unit.",
        60,
      ).optional(),
      unit: z.string().optional(),
      format: z.enum(["number", "percent", "currency", "compact"]).optional(),
      currency: z.string().optional(),
      decimals: z.number().int().min(0).max(4).optional(),
      highlight: z
        .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))])
        .optional(),
      notes: z
        .array(
          z
            .object({ at: Cell, text: Words("The callout.", 90), time: localTime.optional() })
            .strict(),
        )
        .max(3)
        .optional()
        .describe("Callouts pinned to a category or date, each arriving at its own time."),
      sort: z.enum(["none", "asc", "desc"]).optional(),
      top: z.number().int().min(1).max(20).optional(),
      axis: z.boolean().optional(),
      colors: z.array(ColorRef).optional(),
      duration: z.number().positive().optional().describe("For a race: seconds it takes."),
      source: Words("Where the data comes from.", 80).optional(),
    })
    .strict(),
  example: {
    kind: "bar",
    insight: "Revenue grew **3x** in two years",
    title: "Annual revenue, millions of dollars",
    data: [
      { year: "2022", revenue: 12 },
      { year: "2023", revenue: 21 },
      { year: "2024", revenue: 36 },
    ],
    format: "currency",
    unit: "M",
    highlight: "2024",
    source: "Company filings",
  },
  expand(p) {
    const ink = inkOn("ground");
    const hasSource = Boolean(p.source);
    const layers = [
      background("ground"),
      title("insight", p.insight, {
        role: "headline",
        scale: 0.95,
        color: ink.color,
        emphasis: ink.emphasis,
        fit: "fill",
        maxLines: 2,
        layout: L(box(1, 12, 1, 3), box(1, 12, 1, 4), undefined, { valign: "center" }),
        in: enter(0),
      }),
    ];
    const props = clean({
      kind: p.kind,
      data: p.data,
      src: p.src,
      label: p.label,
      value: p.value,
      title: p.title,
      unit: p.unit,
      format: p.format,
      currency: p.currency,
      decimals: p.decimals,
      highlight: p.highlight,
      annotate: p.notes?.map((n) => ({ at: n.at, text: n.text })),
      sort: p.sort,
      top: p.top,
      axis: p.axis,
      colors: p.colors,
      duration: p.duration,
    });
    const start = 0.5;
    const during: Animation[] = [];
    let intro: Animation;
    switch (p.kind) {
      case "bar":
        intro = anim("grow", start, {
          unit: "items",
          direction: "up",
          stagger: 0.09,
          duration: 0.7,
          ease: "outExpo",
        });
        during.push({
          preset: "fade",
          unit: "labels",
          enter: true,
          scale: 0,
          to: { opacity: 1 },
          at: start + 0.45,
          stagger: 0.09,
          duration: 0.3,
        });
        break;
      case "hbar":
        intro = anim("grow", start, {
          unit: "items",
          direction: "right",
          stagger: 0.09,
          duration: 0.7,
          ease: "outExpo",
        });
        during.push({
          preset: "fade",
          unit: "labels",
          enter: true,
          scale: 0,
          to: { opacity: 1 },
          at: start + 0.4,
          stagger: 0.09,
          duration: 0.3,
        });
        break;
      case "line":
      case "area":
        intro = anim("draw", start, { unit: "paths", duration: 1.6, ease: "inOut", stagger: 0.2 });
        during.push(
          {
            preset: "fade",
            unit: "items",
            enter: true,
            scale: 0,
            to: { opacity: 1 },
            at: start + 0.6,
            duration: 0.9,
          },
          {
            preset: "fade",
            unit: "labels",
            enter: true,
            scale: 0,
            to: { opacity: 1 },
            at: start + 1.5,
            duration: 0.3,
          },
        );
        break;
      case "donut":
        intro = anim("draw", start, { unit: "paths", duration: 0.8, ease: "inOut", stagger: 0.28 });
        during.push({
          preset: "fade",
          unit: "labels",
          enter: true,
          scale: 0,
          to: { opacity: 1 },
          at: start + 0.5,
          stagger: 0.2,
          duration: 0.35,
        });
        break;
      case "race":
        intro = anim("race", start, { unit: "items", duration: p.duration ?? 6 });
        break;
      default:
        intro = anim("fade", start, { unit: "items", stagger: 0.015, duration: 0.5, ease: "out" });
    }
    (p.notes ?? []).forEach((note, i) => {
      during.push(
        reveal("notes", i, (note.time ?? start + 1.6 + i * 1.2) as LocalTime, "pop", {
          duration: 0.5,
        }),
      );
    });
    layers.push(
      layer("chart", "chart", props, {
        layout: L(
          box(1, 12, 4, hasSource ? 8 : 9),
          box(1, 12, 5, hasSource ? 7 : 8),
          box(1, 12, 5, hasSource ? 7 : 8),
          { valign: "center" },
        ),
        in: intro,
        during,
      }),
    );
    if (hasSource) {
      layers.push(
        text("source", `Source: ${p.source}`, {
          role: "caption",
          color: ink.muted,
          maxLines: 1,
          layout: L(box(1, 12, 12, 1), box(1, 12, 12, 1), undefined, { valign: "end" }),
          in: enter(0.8),
        }),
      );
    }
    return { layers };
  },
});

/** Big number: one number, counted up, with the change beside it. */
const bigNumber = defineTemplate({
  id: "big-number",
  genre: "data-story",
  title: "Big number",
  description: "One huge number that counts up, what it measures, and an optional change pill.",
  use: "When one number is the whole point. Round it. Say what it measures in plain words. A change pill (+18% vs last year) gives it context.",
  params: z
    .object({
      value: z.number(),
      prefix: z.string().max(4).optional(),
      suffix: z.string().max(8).optional(),
      decimals: z.number().int().min(0).max(3).optional(),
      label: Words("What it measures.", 90),
      change: z
        .object({
          text: Words("For example +18% vs last year.", 30),
          direction: z.enum(["up", "down"]).optional(),
          good: z.boolean().optional(),
        })
        .strict()
        .optional(),
      context: Words("One line of context under the number.", 120).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    value: 48200,
    prefix: "$",
    label: "monthly recurring revenue",
    change: { text: "+18% vs last month", direction: "up" },
    context: "Crossed the target three weeks early.",
  },
  expand(p, scene) {
    // A long scene lets the pieces arrive one by one; a short one (a vertical short) keeps them tight.
    const late = (scene.seconds ?? 0) >= 4 ? 1 : 0;
    const ink = inkOn(p.tone);
    const solid = p.tone === "accent" || p.tone === "accent2" || p.tone === "ink";
    const layers = [
      background(p.tone),
      title("number", "{n}", {
        role: "display",
        scale: 3,
        fit: "fill",
        maxLines: 1,
        color: solid ? "ground" : "accent",
        layout: L(box(1, 12, 2, 4), box(1, 12, 1, 3), box(1, 12, 3, 3), {
          social: true,
          valign: "center",
        }),
        during: holdBeats(scene.seconds, 3.4).map((at) =>
          anim("bump", at, { duration: 0.6, scale: 1.04 }),
        ),
        in: anim("count", 0.1, {
          duration: 1.5,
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
        fit: "fill",
        maxLines: 2,
        layout: L(box(1, 12, 7, 2), box(1, 12, 4, 2), box(1, 12, 7, 2), {
          social: true,
          valign: "start",
        }),
        in: enter(0.55),
      }),
    ];
    if (p.change) {
      const up = (p.change.direction ?? "up") === "up";
      const good = p.change.good ?? up;
      layers.push(
        layer(
          "pill",
          "shape",
          { kind: "rect", fill: solid ? "ground" : good ? "accent2" : "accent", radius: 0.5 },
          {
            layout: L(box(1, 5, 9, 2), box(1, 9, 6, 1), box(1, 9, 9, 1), {
              social: true,
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 0.9 + late * 0.3, { duration: 0.45 }),
          },
        ),
        layer(
          "arrow",
          "icon",
          {
            name: up ? "trending-up" : "arrow-down",
            color: solid ? "ink" : "ground",
            strokeWidth: 2.4,
          },
          {
            layout: L(box(1, 1, 9, 2), box(1, 1, 6, 1), box(1, 1, 9, 1), {
              social: true,
              align: "center",
              valign: "center",
              overlap: true,
            }),
            in: anim("pop", 1.0 + late * 0.4, { duration: 0.4 }),
          },
        ),
        text("change", p.change.text, {
          role: "body",
          scale: 0.95,
          color: solid ? "ink" : "ground",
          fit: "fill",
          maxLines: 1,
          layout: L(box(2, 4, 9, 2), box(2, 7, 6, 1), box(2, 7, 9, 1), {
            social: true,
            valign: "center",
            overlap: true,
          }),
          in: enter(1.05 + late * 0.55),
        }),
      );
    }
    if (p.context) {
      layers.push(
        text("context", p.context, {
          role: "body",
          color: ink.muted,
          maxLines: 2,
          layout: L(box(1, 9, 11, 1), box(1, 12, 7, 1), box(1, 12, 11, 2), {
            social: true,
            valign: "start",
          }),
          in: enter(1.25 + late * 0.75),
        }),
      );
    }
    return { layers };
  },
});

/** Insight callout: the sentence that says what the data means. */
const insightCallout = defineTemplate({
  id: "insight-callout",
  genre: "data-story",
  title: "Insight callout",
  description:
    "A single sentence in large type with the number lit, an accent rule beside it and a line of detail.",
  use: "The sentence between charts that says what it means. Put the number in **double asterisks**. Then say why it matters in one line.",
  params: z
    .object({
      statement: Words("The insight. **Mark** the number.", 130),
      detail: Words("Why it matters.", 140).optional(),
      icon: z.string().optional(),
      tone: ToneParam,
    })
    .strict(),
  example: {
    statement: "Customers who onboard in a day stay **4x longer**.",
    detail: "Speed to first value is the strongest predictor of retention.",
    icon: "trending-up",
  },
  expand(p) {
    const ink = inkOn(p.tone);
    const layers = [
      background(p.tone),
      layer(
        "rule",
        "shape",
        { kind: "line", stroke: p.tone === "accent" ? "ground" : "accent", strokeWidth: 12 },
        {
          layout: L(box(1, 1, 3, p.detail ? 7 : 6), box(1, 1, 3, p.detail ? 7 : 6), undefined, {
            align: "start",
            overlap: true,
          }),
          in: anim("grow", 0, { duration: 0.7, direction: "down", ease: "outExpo" }),
        },
      ),
      title("statement", p.statement, {
        role: "headline",
        scale: 1.35,
        color: ink.color,
        emphasis: p.tone === "accent" ? "ink" : "accent",
        fit: "fill",
        maxLines: 6,
        layout: L(box(2, 10, 3, p.detail ? 5 : 6), box(2, 11, 3, p.detail ? 5 : 6), undefined, {
          valign: p.detail ? "end" : "center",
        }),
        in: enter(0.2),
      }),
    ];
    if (p.detail) {
      layers.push(
        text("detail", p.detail, {
          role: "subhead",
          scale: 0.8,
          color: ink.muted,
          maxLines: 3,
          layout: L(box(2, 9, 8, 2), box(2, 11, 8, 2), undefined, { valign: "start" }),
          in: enter(1.1),
        }),
      );
    }
    return { layers };
  },
});

export const DATA_TEMPLATES = [chart, bigNumber, insightCallout];

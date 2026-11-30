import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Layer } from "@marketingagent/schema";
import { max as dmax, min as dmin, sum as dsum } from "d3-array";
import { format as d3format } from "d3-format";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { scaleBand, scaleLinear, scalePoint } from "d3-scale";
import {
  curveMonotoneX,
  arc as d3arc,
  area as d3area,
  line as d3line,
  pie as d3pie,
} from "d3-shape";
import { feature } from "topojson-client";
import { anchorIn } from "../layout.js";
import { type Built, px, type Rect, round } from "../types.js";
import { type BuildContext, diagnostic, elementId, escapeHtml, resolveColor } from "../util.js";
import { cardCss, mix, onTone, staticText } from "./kit.js";

type ChartLayer = Extract<Layer, { component: "chart" }>;
type Row = Record<string, string | number>;

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------------------------
// Data in, numbers out
// ---------------------------------------------------------------------------------------------

/** A small CSV reader: quoted fields, doubled quotes, CRLF. Numbers become numbers. */
export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  const body = text.replace(/^﻿/, "");
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i] as string;
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  const [head, ...rest] = rows;
  if (!head) return [];
  return rest.map((cells) => {
    const out: Row = {};
    head.forEach((key, i) => {
      const raw = (cells[i] ?? "").trim();
      const num =
        raw !== "" && /^-?[\d,]*\.?\d+(e[+-]?\d+)?$/i.test(raw)
          ? Number(raw.replace(/,/g, ""))
          : Number.NaN;
      out[key.trim()] = Number.isFinite(num) ? num : raw;
    });
    return out;
  });
}

function loadRows(props: ChartLayer["props"], ctx: BuildContext): Row[] {
  if (props.data) return props.data as Row[];
  if (!props.src) return [];
  const text = Buffer.from(ctx.read?.(props.src) ?? new Uint8Array()).toString("utf8");
  if (props.src.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(text) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : ((parsed as { data?: unknown }).data as unknown[]);
    return (list ?? []) as Row[];
  }
  return parseCsv(text);
}

export interface Formatter {
  (value: number): string;
  /** Compact form for axis ticks. */
  tick: (value: number) => string;
}

/** Numbers formatted for humans: grouped thousands, 1.2M, 12%, $4.5K. */
export function makeFormatter(props: ChartLayer["props"], values: number[]): Formatter {
  const integers = values.every((v) => Number.isInteger(v));
  const decimals = props.decimals ?? (integers ? 0 : 1);
  const plain = d3format(`,.${decimals}f`);
  const si = (v: number, digits: number) =>
    d3format(`.${digits}~s`)(v).replace("G", "B").replace("k", "K");
  const compactOrPlain = (v: number, d: number) =>
    Math.abs(v) >= 10_000 ? si(v, 3) : d3format(`,.${d}f`)(v);
  const unit = props.unit ? ` ${props.unit}` : "";
  const sign = props.currency ?? "$";
  const one = (v: number, tick: boolean): string => {
    switch (props.format) {
      case "percent":
        return `${d3format(`,.${tick ? 0 : decimals}f`)(v)}%`;
      case "currency":
        return `${v < 0 ? "-" : ""}${sign}${compactOrPlain(Math.abs(v), tick ? 0 : decimals)}`;
      case "compact":
        return `${si(v, tick ? 2 : 3)}${unit}`;
      default:
        return `${tick && Math.abs(v) >= 10_000 ? si(v, 2) : plain(v)}${tick ? "" : unit}`;
    }
  };
  const f = ((v: number) => one(v, false)) as Formatter;
  f.tick = (v: number) => one(v, true);
  return f;
}

/** Country names the data tends to use that differ from the map's. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "united states of america",
  us: "united states of america",
  "united states": "united states of america",
  uk: "united kingdom",
  russia: "russia",
  "south korea": "south korea",
  korea: "south korea",
  uae: "united arab emirates",
  czechia: "czechia",
  "czech republic": "czechia",
  turkiye: "turkey",
  "côte d'ivoire": "ivory coast",
  "cote d'ivoire": "ivory coast",
  drc: "dem. rep. congo",
  "democratic republic of the congo": "dem. rep. congo",
  "bosnia and herzegovina": "bosnia and herz.",
  "dominican republic": "dominican rep.",
  "central african republic": "central african rep.",
  "south sudan": "s. sudan",
  eswatini: "eswatini",
  "north macedonia": "macedonia",
};

// ---------------------------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------------------------

interface Chart {
  html: string;
  /** Data items first, then annotation items. */
  items: number;
  paths: number;
  notes: number;
  words: number;
  extra?: string;
}

export function buildChart(layer: ChartLayer, ctx: BuildContext): Built {
  const { style, canvas, layout } = ctx;
  const props = layer.props;
  const rect = layout.rect;
  const id = elementId(ctx);
  const diagnostics: Built["diagnostics"] = [];
  const fail = (code: string, message: string, fix?: string) => {
    diagnostics.push(diagnostic(ctx, "error", code, message, fix));
  };

  let rows: Row[] = [];
  try {
    rows = loadRows(props, ctx);
  } catch (error) {
    fail(
      "bad-chart-data",
      `The chart data could not be read: ${(error as Error).message}`,
      "Give `data` rows, or a .csv or .json file in `src`.",
    );
  }
  const empty = (): Built => ({
    html: `<div id="${id}" class="sh" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}"></div>`,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: {},
    fonts: [],
    readWords: 0,
    diagnostics,
  });
  if (rows.length === 0) {
    if (diagnostics.length === 0)
      fail(
        "empty-chart",
        "The chart has no data.",
        "Give `data` rows, or a .csv or .json file in `src`.",
      );
    return empty();
  }

  const keys = Object.keys(rows[0] as Row);
  const labelKey = props.label ?? keys[0] ?? "label";
  const wanted =
    props.value === undefined
      ? undefined
      : Array.isArray(props.value)
        ? props.value
        : [props.value];
  const valueKeys =
    wanted ?? keys.filter((k) => k !== labelKey && rows.some((r) => typeof r[k] === "number"));
  const missing = [labelKey, ...valueKeys].filter((k) => !keys.includes(k));
  if (missing.length > 0 || valueKeys.length === 0) {
    fail(
      "bad-chart-fields",
      `The chart needs a label field and at least one numeric field. Fields in the data: ${keys.join(", ")}.`,
      'Set "label" and "value" to field names from the data.',
    );
    return empty();
  }

  const c = style.colors;
  const pal = (props.colors ?? []).map((ref) => resolveColor(ref, style, "accent"));
  const series = [
    ...pal,
    c.accent,
    c.accent2,
    mix(c.accent, c.accent2, 0.5),
    mix(c.ink, c.ground, 0.5),
    mix(c.accent, c.ink, 0.5),
    mix(c.accent2, c.ink, 0.5),
  ].filter((v, i, a) => a.indexOf(v) === i);
  const mutedBar = mix(c.ink, c.ground, 0.8);
  const rt = { w: rect.w, h: rect.h };
  const portrait = rect.w < rect.h * 1.05;
  const u = canvas.unit;

  // Shared text helpers, in layer coordinates.
  let words = 0;
  const text = (
    value: string,
    x: number,
    y: number,
    maxWidth: number,
    o: {
      align?: "left" | "center" | "right";
      color?: string;
      scale?: number;
      role?: "label" | "caption" | "body" | "subhead" | "headline" | "display";
      weight?: number;
      attr?: string;
      maxLines?: number;
    } = {},
  ) => {
    // Axis numbers and years are read at a glance; only labels with letters need reading time.
    if (/\p{L}/u.test(value)) words += value.split(/\s+/).length;
    return staticText(ctx, value, {
      role: o.role ?? "body",
      scale: o.scale ?? (o.role && o.role !== "body" ? 1 : 0.8),
      x,
      y,
      maxWidth,
      align: o.align ?? "left",
      color: o.color ?? c.muted,
      ...(o.weight !== undefined ? { weight: o.weight } : {}),
      ...(o.attr ? { dataAttr: o.attr } : {}),
      maxLines: o.maxLines ?? 1,
    });
  };
  const measure = (
    value: string,
    o: { role?: "label" | "caption" | "body" | "display"; scale?: number; weight?: number } = {},
  ) =>
    staticText(ctx, value, {
      role: o.role ?? "body",
      x: 0,
      y: 0,
      maxWidth: 4000,
      color: c.ink,
      scale: o.scale ?? (o.role && o.role !== "body" ? 1 : 0.8),
      ...(o.weight !== undefined ? { weight: o.weight } : {}),
      maxLines: 1,
    });

  const all: number[] = [];
  for (const row of rows)
    for (const k of valueKeys) if (typeof row[k] === "number") all.push(row[k] as number);
  const fmt = makeFormatter(props, all);
  const highlightList =
    props.highlight === undefined
      ? []
      : (Array.isArray(props.highlight) ? props.highlight : [props.highlight]).map(String);
  const isHot = (label: string) => highlightList.length === 0 || highlightList.includes(label);

  // The title, then the plot area.
  let top = 0;
  let titleHtml = "";
  if (props.title) {
    const t = text(props.title, 0, 0, rt.w, { role: "subhead", color: c.ink, maxLines: 2 });
    titleHtml = t.html;
    top = t.height + rt.h * 0.04;
  }

  let chart: Chart;
  switch (props.kind) {
    case "bar":
      chart = barChart();
      break;
    case "hbar":
      chart = hbarChart();
      break;
    case "line":
    case "area":
      chart = lineChart(props.kind === "area");
      break;
    case "donut":
      chart = donutChart();
      break;
    case "stacked":
      chart = stackedChart();
      break;
    case "ring":
      chart = ringChart();
      break;
    case "race":
      chart = raceChart();
      break;
    case "map":
      chart = mapChart();
      break;
    default:
      chart = barChart();
  }

  // Readability: at most 7 colors, labels big enough to read, and category labels that do not collide.
  const categories = props.kind === "donut" || props.kind === "stacked" ? rows.length : 0;
  const colorsUsed =
    props.kind === "donut" ? rows.length : props.kind === "stacked" ? valueKeys.length : 0;
  if (colorsUsed > 7) {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "chart-colors",
        `The chart uses ${colorsUsed} colors. More than 7 cannot be told apart.`,
        "Group the small parts into one `Other`, or show the top 7 with `top`.",
      ),
    );
  }
  void categories;
  const smallest = measure("Ag", { role: "body", scale: 0.8 }).layout.sizePx;
  if (smallest < 16 * u * (canvas.aspect === "9:16" ? 1 : 0.9)) {
    diagnostics.push(
      diagnostic(
        ctx,
        "warning",
        "chart-label-small",
        `The chart's labels are ${Math.round(smallest)} px tall at this size, too small to read on a phone.`,
        "Give the chart more room (a bigger layout box) or fewer categories.",
      ),
    );
  }
  if (["bar", "stacked", "line", "area"].includes(props.kind) && props.axis !== false) {
    const names = rows.map((r) => String(r[labelKey]));
    const widest = Math.max(...names.map((n) => measure(n).width));
    const slot = rt.w / Math.max(1, names.length);
    if (widest > slot * 1.05) {
      diagnostics.push(
        diagnostic(
          ctx,
          "warning",
          "chart-label-collision",
          `The category labels are up to ${Math.round(widest)} px wide but each has ${Math.round(slot)} px, so neighbours collide.`,
          'Use fewer categories, shorter names, or the horizontal bar chart ("hbar").',
        ),
      );
    }
  }

  const html = `<div id="${id}" class="sh" data-chart style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.w)};height:${px(rect.h)}"${chart.extra ?? ""}>${titleHtml}${chart.html}</div>`;
  return {
    html,
    box: rect,
    ink: rect,
    size: { width: rect.w, height: rect.h },
    units: {
      items: `#${id} [data-i]`,
      notes: `#${id} [data-note]`,
      labels: `#${id} [data-lb]`,
      paths: `#${id} [data-p]`,
      lines: `#${id} [data-l]`,
    },
    counts: {
      items: occurrences(html, "data-i"),
      labels: occurrences(html, "data-lb"),
      notes: occurrences(html, "data-note"),
    },
    fonts: [],
    meta: {
      dataItems: chart.items - chart.notes,
      notes: chart.notes,
      paths: chart.paths,
      rows: rows.length,
    },
    readWords: Math.min(10, words),
    diagnostics,
  };

  // ---- shared pieces ---------------------------------------------------------------------

  function sortedRows(defaultSort: "none" | "asc" | "desc"): Row[] {
    const mode = props.sort ?? defaultSort;
    const key = valueKeys[0] as string;
    let list = [...rows];
    if (mode !== "none")
      list.sort(
        (a, b) =>
          (mode === "desc" ? 1 : -1) * (((b[key] as number) ?? 0) - ((a[key] as number) ?? 0)),
      );
    if (props.top) list = list.slice(0, props.top);
    return list;
  }

  function legend(x: number, y: number, maxW: number): { html: string; height: number } {
    if (valueKeys.length < 2) return { html: "", height: 0 };
    let html = "";
    let cx = x;
    let cy = y;
    const sw = 14 * u;
    let h = 0;
    valueKeys.forEach((k, i) => {
      const t = text(k, 0, 0, maxW);
      const need = sw * 1.6 + t.width + 24 * u;
      if (cx + need > x + maxW && cx > x) {
        cx = x;
        cy += t.height * 1.4;
      }
      html += `<div data-lb style="position:absolute;left:${px(cx)};top:${px(cy + t.height / 2 - sw / 2)};width:${px(sw)};height:${px(sw)};border-radius:${px(sw * 0.3)};background:${series[i % series.length]}"></div>`;
      html += text(k, cx + sw * 1.6, cy, maxW, { color: c.ink, attr: "data-lb" }).html;
      cx += need;
      h = cy + t.height - y;
    });
    return { html, height: h + rt.h * 0.03 };
  }

  function axisY(plot: Rect, y: (v: number) => number, ticks: number[]): string {
    let out = "";
    for (const v of ticks) {
      const yy = y(v);
      out += `<div style="position:absolute;left:${px(plot.x)};top:${px(yy - 0.5)};width:${px(plot.w)};height:${px(Math.max(1, u * (v === 0 ? 2 : 1)))};background:${v === 0 ? mix(c.ink, c.ground, 0.55) : c.line}"></div>`;
      const t = text(fmt.tick(v), 0, 0, 1000, { color: c.muted });
      out += text(fmt.tick(v), plot.x - t.width - 16 * u, yy - t.height / 2, t.width + 2, {
        color: c.muted,
      }).html;
    }
    return out;
  }

  function leftGutter(ticks: number[]): number {
    if (props.axis === false) return 0;
    return Math.max(...ticks.map((v) => measure(fmt.tick(v)).width)) + 28 * u;
  }

  // ---- stacked bars ----------------------------------------------------------------------

  function stackedChart(): Chart {
    const list = sortedRows("none");
    const totals = list.map((r) =>
      valueKeys.reduce((sum, k) => sum + Math.max(0, (r[k] as number) ?? 0), 0),
    );
    const probe = scaleLinear()
      .domain([0, dmax(totals) ?? 1])
      .nice(5);
    const ticks = probe.ticks(5);
    const gutter = leftGutter(ticks);
    const legendBox = legend(gutter, top, rt.w - gutter);
    const labelH = measure("Ag").height * 1.15 + 12 * u;
    const valueRoom = measure("0", { role: "body", scale: 0.8 }).height * 1.4;
    const plot: Rect = {
      x: gutter,
      y: top + legendBox.height + valueRoom,
      w: rt.w - gutter,
      h: rt.h - top - legendBox.height - valueRoom - labelH * 1.6,
    };
    const y = scaleLinear()
      .domain(probe.domain())
      .range([plot.y + plot.h, plot.y]);
    const band = scaleBand<string>()
      .domain(list.map((r) => String(r[labelKey])))
      .range([plot.x, plot.x + plot.w])
      .paddingInner(0.3)
      .paddingOuter(0.15);
    let out = props.axis === false ? "" : axisY(plot, y, ticks);
    out += legendBox.html;
    let items = 0;
    list.forEach((row, ri) => {
      const name = String(row[labelKey]);
      const x0 = band(name) ?? 0;
      let acc = 0;
      valueKeys.forEach((k, i) => {
        const v = Math.max(0, (row[k] as number) ?? 0);
        if (v <= 0) return;
        const yTop = y(acc + v);
        const yBottom = y(acc);
        const last = valueKeys.slice(i + 1).every((kk) => ((row[kk] as number) ?? 0) <= 0);
        const radius = last ? Math.min(band.bandwidth() * 0.18, style.shape.radius * 12 * u) : 0;
        out += `<div data-i style="position:absolute;left:${px(x0)};top:${px(yTop)};width:${px(band.bandwidth())};height:${px(Math.max(1, yBottom - yTop - Math.max(1, u)))};background:${isHot(name) ? series[i % series.length] : mutedBar};border-radius:${px(radius)} ${px(radius)} 0 0"></div>`;
        items += 1;
        acc += v;
      });
      const totalLabel = text(
        fmt(totals[ri] ?? 0),
        x0 - 20 * u,
        y(totals[ri] ?? 0) - measure("0", { role: "body", scale: 0.8 }).height * 1.25,
        band.bandwidth() + 40 * u,
        {
          align: "center",
          color: c.ink,
          role: "body",
          scale: 0.8,
          weight: 700,
          attr: "data-lb",
        },
      );
      out += totalLabel.html;
      out += text(
        name,
        x0 - band.bandwidth() * 0.05,
        plot.y + plot.h + 14 * u,
        band.bandwidth() * 1.1,
        {
          align: "center",
          color: c.muted,
          attr: "data-lb",
        },
      ).html;
    });
    return { html: out, items, paths: 0, notes: 0, words: 0 };
  }

  // ---- progress ring ---------------------------------------------------------------------

  function ringChart(): Chart {
    const row = rows[0] as Row;
    const key = valueKeys[0] as string;
    const value = typeof row[key] === "number" ? (row[key] as number) : 0;
    const max = props.max ?? 100;
    const share = Math.max(0, Math.min(1, value / max));
    const labelText = String(row[labelKey] ?? "");
    const labelBox =
      labelText && labelText !== String(value)
        ? measure(labelText, { role: "label" }).height * 2
        : 0;
    const size = Math.max(40, Math.min(rt.w, rt.h - top - labelBox) * 0.94);
    const cx = rt.w / 2;
    const cy = top + (rt.h - top - labelBox) / 2;
    const stroke = size * 0.11;
    const r = (size - stroke) / 2;
    const a = share * Math.PI * 2 - Math.PI / 2;
    const ex = cx + Math.cos(a) * r;
    const ey = cy + Math.sin(a) * r;
    const arc =
      share >= 0.999
        ? `M ${round(cx)} ${round(cy - r)} A ${round(r)} ${round(r)} 0 1 1 ${round(cx - 0.01)} ${round(cy - r)}`
        : `M ${round(cx)} ${round(cy - r)} A ${round(r)} ${round(r)} 0 ${share > 0.5 ? 1 : 0} 1 ${round(ex)} ${round(ey)}`;
    const color = series[0] as string;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${round(rt.w)}" height="${round(rt.h)}" viewBox="0 0 ${round(rt.w)} ${round(rt.h)}" style="position:absolute;left:0;top:0;overflow:visible">` +
      `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}" fill="none" stroke="${c.line}" stroke-width="${round(stroke)}"/>` +
      `<path d="${arc}" fill="none" stroke="${color}" stroke-width="${round(stroke)}" stroke-linecap="round" pathLength="1" data-p/></svg>`;
    const big = text(
      fmt(value),
      cx - r,
      cy - measure("0", { role: "display", scale: 0.6 }).height / 2,
      r * 2,
      {
        align: "center",
        color: c.ink,
        role: "display",
        scale: 0.6,
        attr: "data-lb",
      },
    );
    const caption = labelBox
      ? text(labelText, 0, cy + size / 2 + 8 * u, rt.w, {
          align: "center",
          color: c.muted,
          role: "label",
          attr: "data-lb",
        }).html
      : "";
    return { html: svg + big.html + caption, items: 0, paths: 1, notes: 0, words: 0 };
  }

  // ---- vertical bars ---------------------------------------------------------------------

  function barChart(): Chart {
    const list = sortedRows("none");
    const lo = Math.min(
      0,
      dmin(list.flatMap((r) => valueKeys.map((k) => (r[k] as number) ?? 0))) ?? 0,
    );
    const hi = dmax(list.flatMap((r) => valueKeys.map((k) => (r[k] as number) ?? 0))) ?? 1;
    const probe = scaleLinear().domain([lo, hi]).nice(5);
    const ticks = probe.ticks(5);
    const gutter = leftGutter(ticks);
    const legendBox = legend(gutter, top, rt.w - gutter);
    const labelH = measure("Ag").height * 1.15 + 12 * u;
    const valueRoom = measure("0", { role: "body", scale: 0.8 }).height * 1.4;
    const plot: Rect = {
      x: gutter,
      y: top + legendBox.height + valueRoom,
      w: rt.w - gutter,
      h: rt.h - top - legendBox.height - valueRoom - labelH * 1.6,
    };
    const y = scaleLinear()
      .domain(probe.domain())
      .range([plot.y + plot.h, plot.y]);
    const band = scaleBand<string>()
      .domain(list.map((r) => String(r[labelKey])))
      .range([plot.x, plot.x + plot.w])
      .paddingInner(0.28)
      .paddingOuter(0.14);
    const inner = scaleBand<string>()
      .domain(valueKeys)
      .range([0, band.bandwidth()])
      .paddingInner(valueKeys.length > 1 ? 0.08 : 0);
    let out = props.axis === false ? "" : axisY(plot, y, ticks);
    const radius = Math.min(inner.bandwidth() * 0.5, style.shape.radius * inner.bandwidth() * 0.35);
    let items = 0;
    out += legendBox.html;
    for (const row of list) {
      const name = String(row[labelKey]);
      const cx = (band(name) ?? 0) + band.bandwidth() / 2;
      valueKeys.forEach((k, i) => {
        const v = (row[k] as number) ?? 0;
        const x0 = (band(name) ?? 0) + (inner(k) ?? 0);
        const yy = y(Math.max(v, 0));
        const h = Math.abs(y(0) - y(v));
        const color = isHot(name) ? series[i % series.length] : mutedBar;
        const barTop = v >= 0 ? yy : y(0);
        const label = text(
          fmt(v),
          x0 - 20 * u,
          barTop - measure("0", { role: "body", scale: 0.8 }).height * 1.25,
          inner.bandwidth() + 40 * u,
          {
            align: "center",
            color: isHot(name) ? c.ink : c.muted,
            role: "body",
            scale: 0.8,
            weight: 700,
            attr: "data-lb",
          },
        );
        out += `<div data-i style="position:absolute;left:${px(x0)};top:${px(barTop)};width:${px(inner.bandwidth())};height:${px(Math.max(1, h))};background:${color};border-radius:${px(radius)} ${px(radius)} 0 0"></div>${label.html}`;
        items += 1;
      });
      out += text(
        name,
        (band(name) ?? 0) - band.bandwidth() * 0.05,
        plot.y + plot.h + 14 * u,
        band.bandwidth() * 1.1,
        { align: "center", color: isHot(name) ? c.ink : c.muted, maxLines: 2 },
      ).html;
      void cx;
    }
    const notes = annotations(
      out,
      (at) => {
        const name = String(at);
        const row = list.find((r) => String(r[labelKey]) === name);
        if (!row) return undefined;
        const k = valueKeys[0] as string;
        return {
          x: (band(name) ?? 0) + band.bandwidth() / 2,
          y: y((row[k] as number) ?? 0) - valueRoom * 1.1,
        };
      },
      plot,
    );
    return { html: notes.html, items: items + notes.count, paths: 0, notes: notes.count, words };
  }

  // ---- horizontal bars -------------------------------------------------------------------

  function hbarChart(): Chart {
    const list = sortedRows("desc");
    const key = valueKeys[0] as string;
    const hi = dmax(list.map((r) => (r[key] as number) ?? 0)) ?? 1;
    const labelW = Math.min(
      rt.w * (portrait ? 0.34 : 0.28),
      Math.max(...list.map((r) => measure(String(r[labelKey]), { role: "body" }).width)) + 24 * u,
    );
    const sample = measure(fmt(hi), { role: "body", weight: 700 });
    const plot: Rect = {
      x: labelW,
      y: top,
      w: rt.w - labelW - sample.width - 24 * u,
      h: rt.h - top,
    };
    const band = scaleBand<string>()
      .domain(list.map((r) => String(r[labelKey])))
      .range([plot.y, plot.y + plot.h])
      .paddingInner(0.3);
    const x = scaleLinear().domain([0, hi]).range([0, plot.w]);
    const radius = Math.min(band.bandwidth() / 2, style.shape.radius * band.bandwidth() * 0.4);
    let out = "";
    let items = 0;
    for (const row of list) {
      const name = String(row[labelKey]);
      const v = (row[key] as number) ?? 0;
      const yy = band(name) ?? 0;
      const w = Math.max(2, x(v));
      const hot = isHot(name);
      const tl = text(
        name,
        0,
        yy + band.bandwidth() / 2 - measure(name, { role: "body" }).height / 2,
        labelW - 20 * u,
        { role: "body", color: hot ? c.ink : c.muted, align: "right" },
      );
      const val = text(
        fmt(v),
        plot.x + w + 14 * u,
        yy + band.bandwidth() / 2 - sample.height / 2,
        sample.width + 20 * u,
        { role: "body", color: hot ? c.ink : c.muted, weight: 700, attr: "data-lb" },
      );
      out += `<div data-i style="position:absolute;left:${px(plot.x)};top:${px(yy)};width:${px(w)};height:${px(band.bandwidth())};background:${hot ? series[0] : mutedBar};border-radius:0 ${px(radius)} ${px(radius)} 0"></div>${tl.html}${val.html}`;
      items += 1;
    }
    out += `<div style="position:absolute;left:${px(plot.x - 1)};top:${px(plot.y)};width:${px(Math.max(1, u * 2))};height:${px(plot.h)};background:${mix(c.ink, c.ground, 0.55)}"></div>`;
    return { html: out, items, paths: 0, notes: 0, words };
  }

  // ---- lines and areas -------------------------------------------------------------------

  function lineChart(filled: boolean): Chart {
    const list = sortedRows("none");
    const flat = list.flatMap((r) => valueKeys.map((k) => (r[k] as number) ?? 0));
    const lo0 = dmin(flat) ?? 0;
    const hi0 = dmax(flat) ?? 1;
    const lo = filled || lo0 < 0 || lo0 < hi0 * 0.4 ? Math.min(0, lo0) : lo0 - (hi0 - lo0) * 0.12;
    const probe = scaleLinear().domain([lo, hi0]).nice(5);
    const ticks = probe.ticks(5);
    const gutter = leftGutter(ticks);
    const legendBox = legend(gutter, top, rt.w - gutter);
    const labelH = measure("Ag").height * 1.15 + 12 * u;
    const endLabelW =
      valueKeys.length > 1
        ? 0
        : measure(fmt(list.at(-1)?.[valueKeys[0] as string] as number)).width * 0;
    const plot: Rect = {
      x: gutter,
      y: top + legendBox.height + 8 * u,
      w: rt.w - gutter - 24 * u - endLabelW,
      h: rt.h - top - legendBox.height - labelH * 1.5 - 8 * u,
    };
    const y = scaleLinear()
      .domain(probe.domain())
      .range([plot.y + plot.h, plot.y]);
    const names = list.map((r) => String(r[labelKey]));
    const x = scalePoint<string>()
      .domain(names)
      .range([plot.x + 14 * u, plot.x + plot.w - 14 * u]);
    let out = props.axis === false ? "" : axisY(plot, y, ticks);
    out += legendBox.html;
    let items = 0;
    // Category labels: every one if they fit, otherwise an even sample that always includes the ends.
    const widest = Math.max(...names.map((n) => measure(n).width)) + 18 * u;
    const step = Math.max(
      1,
      Math.ceil(widest / Math.max(1, (plot.w - 28 * u) / Math.max(1, names.length - 1))),
    );
    names.forEach((name, i) => {
      if (i % step !== 0 && i !== names.length - 1) return;
      if (i !== names.length - 1 && names.length - 1 - i < step * 0.6) return;
      const lw = widest + 8 * u;
      const cx = x(name) ?? 0;
      out += text(
        name,
        Math.min(Math.max(0, cx - lw / 2), rt.w - lw),
        plot.y + plot.h + 14 * u,
        lw,
        { align: "center", color: c.muted },
      ).html;
    });
    let paths = 0;
    const strokeW = Math.max(3, style.shape.stroke * 0.8 * u, 5 * u);
    valueKeys.forEach((k, si) => {
      const color = series[si % series.length] as string;
      const points = list.map(
        (r) => [x(String(r[labelKey])) ?? 0, y((r[k] as number) ?? 0)] as [number, number],
      );
      const lineD = d3line().curve(curveMonotoneX)(points) ?? "";
      if (filled) {
        const areaD =
          d3area<[number, number]>()
            .curve(curveMonotoneX)
            .x((p) => p[0])
            .y0(y(0))
            .y1((p) => p[1])(points) ?? "";
        out += `<svg data-i style="position:absolute;left:0;top:0;overflow:visible" width="${round(rt.w)}" height="${round(rt.h)}"><defs><linearGradient id="${id}-g${si}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.42"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${areaD}" fill="url(#${id}-g${si})"/></svg>`;
        items += 1;
      }
      out += `<svg style="position:absolute;left:0;top:0;overflow:visible" width="${round(rt.w)}" height="${round(rt.h)}"><path data-p d="${lineD}" pathLength="1" fill="none" stroke="${color}" stroke-width="${round(strokeW)}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      paths += 1;
      const last = points.at(-1) as [number, number];
      const lastRow = list.at(-1) as Row;
      const d = strokeW * 2.6;
      out += `<div data-i style="position:absolute;left:${px(last[0] - d / 2)};top:${px(last[1] - d / 2)};width:${px(d)};height:${px(d)};border-radius:50%;background:${color};box-shadow:0 0 0 ${px(d * 0.35)} ${mix(color, c.ground, 0.7)}"></div>`;
      items += 1;
      const value = text(fmt((lastRow[k] as number) ?? 0), 0, 0, 1000, {
        role: "label",
        weight: 700,
        color: c.ink,
      });
      const vx = Math.min(last[0] - value.width / 2, rt.w - value.width);
      out += text(
        fmt((lastRow[k] as number) ?? 0),
        Math.max(0, vx),
        last[1] - d * 1.2 - value.height,
        value.width + 4,
        { role: "label", weight: 700, color: c.ink, attr: "data-lb" },
      ).html;
    });
    const notes = annotations(
      out,
      (at) => {
        const name = String(at);
        const row = list.find((r) => String(r[labelKey]) === name);
        if (!row || x(name) === undefined) return undefined;
        return { x: x(name) as number, y: y((row[valueKeys[0] as string] as number) ?? 0) };
      },
      plot,
    );
    return { html: notes.html, items: items + notes.count, paths, notes: notes.count, words };
  }

  // ---- donut ------------------------------------------------------------------------------

  function donutChart(): Chart {
    const list = sortedRows("desc");
    const key = valueKeys[0] as string;
    const total = dsum(list.map((r) => Math.max(0, (r[key] as number) ?? 0))) || 1;
    const legendW = portrait ? rt.w : Math.min(rt.w * 0.46, rt.w * 0.5);
    const ringBox: Rect = portrait
      ? { x: 0, y: top, w: rt.w, h: (rt.h - top) * 0.58 }
      : { x: 0, y: top, w: rt.w - legendW, h: rt.h - top };
    const dia = Math.min(ringBox.w, ringBox.h);
    const outer = dia / 2;
    const thick = outer * 0.3;
    const cx = ringBox.x + ringBox.w / 2;
    const cy = ringBox.y + ringBox.h / 2;
    const slices = d3pie<Row>()
      .value((r) => Math.max(0, (r[key] as number) ?? 0))
      .sort(null)
      .padAngle(0.012)(list);
    const arc = d3arc();
    void arc;
    const rMid = outer - thick / 2;
    let out = "";
    let paths = 0;
    const colors = list.map(
      (r, i) => (isHot(String(r[labelKey])) ? series[i % series.length] : mutedBar) as string,
    );
    slices.forEach((s, i) => {
      const a0 = s.startAngle - Math.PI / 2 + s.padAngle / 2;
      const a1 = s.endAngle - Math.PI / 2 - s.padAngle / 2;
      if (a1 - a0 < 0.004) return;
      const p = (a: number): [number, number] => [cx + rMid * Math.cos(a), cy + rMid * Math.sin(a)];
      const [sx, sy] = p(a0);
      const [ex, ey] = p(a1);
      const large = a1 - a0 > Math.PI ? 1 : 0;
      out += `<svg style="position:absolute;left:0;top:0;overflow:visible" width="${round(rt.w)}" height="${round(rt.h)}"><path data-p d="M${round(sx)} ${round(sy)}A${round(rMid)} ${round(rMid)} 0 ${large} 1 ${round(ex)} ${round(ey)}" pathLength="1" fill="none" stroke="${colors[i]}" stroke-width="${round(thick)}"/></svg>`;
      paths += 1;
    });
    // The centre: the share of the first highlighted slice, or the total.
    const focus =
      highlightList.length > 0
        ? list.find((r) => highlightList.includes(String(r[labelKey])))
        : undefined;
    const centreValue = focus
      ? `${d3format(`.${props.decimals ?? 0}f`)((((focus[key] as number) ?? 0) / total) * 100)}%`
      : fmt(total);
    const centreLabel = focus ? String(focus[labelKey]) : "total";
    const big = text(centreValue, cx - outer * 0.62, cy - outer * 0.27, outer * 1.24, {
      role: "headline",
      align: "center",
      color: c.ink,
      attr: "data-lb",
    });
    const small = text(
      centreLabel,
      cx - outer * 0.62,
      cy - outer * 0.27 + big.height * 1.0,
      outer * 1.24,
      { role: "caption", align: "center", color: c.muted, attr: "data-lb" },
    );
    out += big.html + small.html;
    let items = 0;
    // The legend.
    const lx = portrait ? 0 : ringBox.w + rt.w * 0.03;
    const lw = portrait ? rt.w : legendW - rt.w * 0.03;
    const ly = portrait
      ? ringBox.y + ringBox.h + rt.h * 0.02
      : cy - Math.min(list.length * measure("Ag", { role: "body" }).height * 1.6, ringBox.h) / 2;
    const rowH = Math.min(
      measure("Ag", { role: "body" }).height * 1.7,
      (rt.h - (ly - 0)) / Math.max(1, list.length),
    );
    list.forEach((r, i) => {
      const name = String(r[labelKey]);
      const share = `${d3format(`.${props.decimals ?? 0}f`)((((r[key] as number) ?? 0) / total) * 100)}%`;
      const sw = rowH * 0.34;
      const t = text(
        name,
        lx + sw * 2,
        ly + i * rowH,
        lw - sw * 2 - measure(share, { role: "body" }).width - 16 * u,
        { role: "body", color: isHot(name) ? c.ink : c.muted },
      );
      const v = text(share, lx, ly + i * rowH, lw, {
        role: "body",
        align: "right",
        color: isHot(name) ? c.ink : c.muted,
        weight: 700,
      });
      out += `<div data-lb style="position:absolute;left:${px(lx)};top:${px(ly + i * rowH)};width:${px(lw)};height:${px(rowH)}"><div style="position:absolute;left:0;top:${px(t.height / 2 - sw / 2)};width:${px(sw)};height:${px(sw)};border-radius:${px(sw * 0.3)};background:${colors[i]}"></div></div>`;
      out +=
        t.html.replace('class="tb"', 'class="tb" data-lb') +
        v.html.replace('class="tb"', 'class="tb" data-lb');
      items += 1;
    });
    return { html: out, items, paths, notes: 0, words };
  }

  // ---- bar chart race --------------------------------------------------------------------

  function raceChart(): Chart {
    const periods = valueKeys;
    if (periods.length < 2) {
      fail(
        "race-needs-periods",
        "A race needs at least two numeric columns, one per period.",
        'Use "value": ["2019","2020","2021"] with one row per entity.',
      );
      return { html: "", items: 0, paths: 0, notes: 0, words };
    }
    const duration = props.duration ?? 6;
    const topN = props.top ?? Math.min(8, rows.length);
    const hi = dmax(rows.flatMap((r) => periods.map((p) => (r[p] as number) ?? 0))) ?? 1;
    const labelW = Math.min(
      rt.w * (portrait ? 0.3 : 0.22),
      Math.max(...rows.map((r) => measure(String(r[labelKey]), { role: "body" }).width)) + 24 * u,
    );
    const sample = measure(fmt(hi), { role: "body", weight: 700 });
    const plotW = rt.w - labelW;
    const yearBox = measure(String(periods.at(-1)), { role: "display", scale: 0.8 });
    const bodyTop = top;
    const bodyH = rt.h - top;
    const rowH = bodyH / topN;
    const barH = rowH * 0.72;
    const maxBar = plotW - 8 * u;
    const rank = (p: string) => {
      const sorted = [...rows].sort((a, b) => ((b[p] as number) ?? 0) - ((a[p] as number) ?? 0));
      return new Map(sorted.map((r, i) => [String(r[labelKey]), i]));
    };
    const ranks = periods.map(rank);
    const at = (i: number) => (i / (periods.length - 1)) * duration;
    let out = `<div style="position:absolute;left:0;top:${px(bodyTop)};width:${px(rt.w)};height:${px(bodyH)};overflow:hidden">`;
    const colorOf = new Map(
      rows.map((r, i) => [
        String(r[labelKey]),
        isHot(String(r[labelKey])) ? series[i % series.length] : mutedBar,
      ]),
    );
    let items = 0;
    const [pre, suf] = (() => {
      const probe = fmt(1234.5);
      const m = /^(\D*)[\d,.]+(.*)$/.exec(probe);
      return [m?.[1] ?? "", m?.[2] ?? ""];
    })();
    for (const row of rows) {
      const name = String(row[labelKey]);
      const kf = periods.map((p, i) => {
        const r = ranks[i]?.get(name) ?? topN;
        const v = (row[p] as number) ?? 0;
        return [
          round(at(i), 3),
          round(Math.min(r, topN + 1) * rowH + (rowH - barH) / 2),
          round(Math.max(2, (v / hi) * maxBar)),
          v,
        ];
      });
      const first = kf[0] as number[];
      const label = text(name, 0, 0, labelW - 16 * u, {
        role: "body",
        align: "right",
        color: c.ink,
      });
      out +=
        `<div data-i data-kf='${JSON.stringify(kf)}' data-dec="${props.decimals ?? 0}" data-pre="${escapeHtml(pre)}" data-suf="${escapeHtml(suf)}" style="position:absolute;left:0;top:0;width:${px(rt.w)};height:${px(barH)};transform:translateY(${px(first[1] as number)})">` +
        `<div style="position:absolute;left:0;top:0;width:${px(labelW - 16 * u)};height:${px(barH)};">${label.html.replace(/top:[\d.]+px/, `top:${px(barH / 2 - label.height / 2)}`)}</div>` +
        `<div data-bar style="position:absolute;left:${px(labelW)};top:0;width:${px(first[2] as number)};height:${px(barH)};background:${colorOf.get(name)};border-radius:0 ${px(barH * Math.min(0.5, style.shape.radius * 0.5))}px ${px(barH * Math.min(0.5, style.shape.radius * 0.5))}px 0;overflow:hidden;display:flex;align-items:center;justify-content:flex-end;padding-right:${px(12 * u)};box-sizing:border-box;color:${onTone(style, "accent")};font-family:'${style.fonts.text.family}',sans-serif;font-weight:700;font-size:${px(sample.height * 0.62)};white-space:nowrap"><span data-v>${escapeHtml(fmt(first[3] as number))}</span></div></div>`;
      items += 1;
    }
    out += "</div>";
    const years = periods.map((p, i) => [round(at(i), 3), p]);
    const year = text(
      String(periods[0]),
      rt.w - yearBox.width - 8 * u,
      rt.h - yearBox.height * 1.05,
      yearBox.width + 24 * u,
      {
        role: "display",
        scale: 0.8,
        color: mix(c.ink, c.ground, 0.78),
        align: "right",
        attr: "data-year",
      },
    );
    out += year.html;
    return {
      html: out,
      items,
      paths: 0,
      notes: 0,
      words,
      extra: ` data-years='${JSON.stringify(years)}'`,
    };
  }

  // ---- choropleth map --------------------------------------------------------------------

  function mapChart(): Chart {
    const topo = JSON.parse(
      readFileSync(require.resolve("world-atlas/countries-110m.json"), "utf8"),
    );
    const countries = feature(topo, topo.objects.countries) as unknown as {
      features: { properties: { name: string }; geometry: unknown }[];
    };
    const key = valueKeys[0] as string;
    const legendH = measure("Ag").height * 1.2 + 26 * u;
    const box: Rect = { x: 0, y: top, w: rt.w, h: rt.h - top - legendH };
    const projection = geoNaturalEarth1().fitExtent(
      [
        [box.x, box.y],
        [box.x + box.w, box.y + box.h],
      ],
      {
        type: "FeatureCollection",
        features: countries.features.filter((f) => f.properties.name !== "Antarctica"),
      } as never,
    );
    const pathGen = geoPath(projection);
    const byName = new Map<string, number>();
    for (const r of rows) {
      const raw = String(r[labelKey]).trim().toLowerCase();
      byName.set(COUNTRY_ALIASES[raw] ?? raw, (r[key] as number) ?? 0);
    }
    const values = [...byName.values()];
    const lo = dmin(values) ?? 0;
    const hi = dmax(values) ?? 1;
    const t = scaleLinear().domain([lo, hi]).range([0, 1]).clamp(true);
    const ramp = (v: number) => mix(mix(c.ground, c.accent, 0.22), c.accent, t(v) ** 0.9);
    const base: string[] = [];
    let out = "";
    let items = 0;
    const matched = new Set<string>();
    for (const f of countries.features) {
      if (f.properties.name === "Antarctica") continue;
      const d = pathGen(f as never);
      if (!d) continue;
      const v = byName.get(f.properties.name.toLowerCase());
      if (v === undefined) base.push(d);
      else {
        matched.add(f.properties.name.toLowerCase());
        const hot = isHot(f.properties.name) || highlightList.length === 0;
        out += `<path data-i d="${d}" fill="${hot ? ramp(v) : mutedBar}" stroke="${c.ground}" stroke-width="${round(0.6 * u)}" stroke-linejoin="round"/>`;
        items += 1;
      }
    }
    const unmatched = [...byName.keys()].filter((k) => !matched.has(k));
    if (unmatched.length > 0) {
      diagnostics.push(
        diagnostic(
          ctx,
          "warning",
          "map-unmatched",
          `No country on the map matches: ${unmatched.slice(0, 6).join(", ")}${unmatched.length > 6 ? "..." : ""}.`,
          "Use English country names as in Natural Earth, for example United States of America.",
        ),
      );
    }
    let svg = `<svg style="position:absolute;left:0;top:0;overflow:visible" width="${round(rt.w)}" height="${round(rt.h)}"><path d="${base.join("")}" fill="${mix(c.ink, c.ground, 0.88)}" stroke="${c.ground}" stroke-width="${round(0.6 * u)}"/>${out}</svg>`;
    // The legend: a ramp from low to high.
    const ly = rt.h - legendH + 6 * u;
    const rampW = Math.min(rt.w * 0.5, 520 * u);
    const lowT = text(fmt(lo), 0, ly, 300 * u, { color: c.muted });
    const highT = text(fmt(hi), 0, ly, 300 * u, { color: c.muted });
    const rx = (rt.w - rampW) / 2;
    svg += `<div style="position:absolute;left:${px(rx)};top:${px(ly + lowT.height / 2 - 6 * u)};width:${px(rampW)};height:${px(12 * u)};border-radius:${px(6 * u)};background:linear-gradient(90deg,${ramp(lo)},${ramp(hi)})"></div>`;
    svg += text(fmt(lo), rx - lowT.width - 14 * u, ly, lowT.width + 2, { color: c.muted }).html;
    svg += text(fmt(hi), rx + rampW + 14 * u, ly, highT.width + 2, { color: c.muted }).html;
    const notes = annotations(
      svg,
      (at) => {
        const feat = countries.features.find(
          (f) =>
            f.properties.name.toLowerCase() ===
            (COUNTRY_ALIASES[String(at).toLowerCase()] ?? String(at).toLowerCase()),
        );
        if (!feat) return undefined;
        const [px0, py0] = pathGen.centroid(feat as never);
        return Number.isFinite(px0) ? { x: px0, y: py0 } : undefined;
      },
      box,
    );
    return { html: notes.html, items: items + notes.count, paths: 0, notes: notes.count, words };
  }

  // ---- annotations -----------------------------------------------------------------------

  /** Appends a callout for each annotation: a dot on the datum, a leader, a bubble. */
  function annotations(
    prior: string,
    find: (at: string | number) => { x: number; y: number } | undefined,
    plot: Rect,
  ): { html: string; count: number } {
    let out = prior;
    let count = 0;
    for (const note of props.annotate ?? []) {
      const pt = find(note.at);
      if (!pt) {
        diagnostics.push(
          diagnostic(
            ctx,
            "warning",
            "annotation-unmatched",
            `The annotation at "${note.at}" matches no category.`,
            "Use a category name exactly as it appears in the data.",
          ),
        );
        continue;
      }
      const maxW = Math.min(rt.w * 0.42, 560 * u);
      const t = text(note.text, 0, 0, maxW, {
        role: "body",
        color: onTone(style, "accent"),
        maxLines: 3,
      });
      const padX = 20 * u;
      const padY = 14 * u;
      const w = Math.min(maxW, t.width) + padX * 2;
      const h = t.height + padY * 2;
      const above = pt.y - h - 34 * u >= plot.y - 10 * u;
      const bx = Math.min(Math.max(plot.x, pt.x - w / 2), rt.w - w);
      const by = above ? pt.y - h - 34 * u : Math.min(rt.h - h, pt.y + 34 * u);
      const leaderY0 = above ? by + h : pt.y;
      const leaderY1 = above ? pt.y : by;
      const dot = 14 * u;
      const body = text(note.text, bx + padX, by + padY, w - padX * 2, {
        role: "body",
        color: onTone(style, "accent"),
        maxLines: 3,
      });
      out +=
        `<div data-note style="position:absolute;left:0;top:0;width:${px(rt.w)};height:${px(rt.h)}">` +
        `<div style="position:absolute;left:${px(pt.x - 1.5 * u)};top:${px(Math.min(leaderY0, leaderY1))};width:${px(3 * u)};height:${px(Math.abs(leaderY1 - leaderY0))};background:${c.accent}"></div>` +
        `<div style="position:absolute;left:${px(pt.x - dot / 2)};top:${px(pt.y - dot / 2)};width:${px(dot)};height:${px(dot)};border-radius:50%;background:${c.accent};box-shadow:0 0 0 ${px(dot * 0.4)} ${mix(c.accent, c.ground, 0.7)}"></div>` +
        `<div style="position:absolute;left:${px(bx)};top:${px(by)};width:${px(w)};height:${px(h)};${cardCss(style, w, h, "accent", u)}"></div>${body.html}</div>`;
      count += 1;
    }
    return { html: out, count };
  }
}

function occurrences(html: string, attribute: string): number {
  return html.split(new RegExp(`\\s${attribute}(?=[\\s>=])`)).length - 1;
}

export { anchorIn };

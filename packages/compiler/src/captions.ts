import type { Layer, Scene, StylePack, VideoJson } from "@marketingagent/schema";

/** One caption cue, as written by `captions`: lines of words with their own timings. */
export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  lines: { text: string; start: number; end: number }[][];
}

export interface CaptionFile {
  version: 1;
  aspect: string;
  maxCharsPerLine: number;
  maxLines: number;
  cues: CaptionCue[];
}

type CaptionSettings = NonNullable<VideoJson["captions"]>;

const ENTER = 0.2;
const LEAVE = 0.14;

/** Where the caption block sits on the 12 by 12 grid, per aspect. */
interface Box {
  col: number;
  span: number;
  row: number;
  rows: number;
}
type Valign = "start" | "center" | "end";
interface Placement {
  frame: "title";
  box: Box;
  align: "center";
  valign: Valign;
  overlap: true;
  at: {
    "9:16": { frame: "social"; box: Box; valign: Valign };
    "1:1": { box: Box };
  };
}

function placement(position: NonNullable<CaptionSettings["position"]>): Placement {
  const rows =
    position === "upper"
      ? { row: 1, rows: 3, valign: "start" as const }
      : position === "center"
        ? { row: 5, rows: 4, valign: "center" as const }
        : { row: 10, rows: 3, valign: "end" as const };
  const social =
    position === "upper"
      ? { row: 1, rows: 4, valign: "start" as const }
      : position === "center"
        ? { row: 5, rows: 4, valign: "center" as const }
        : { row: 8, rows: 4, valign: "end" as const };
  return {
    frame: "title",
    box: { col: 2, span: 10, ...rows },
    align: "center",
    valign: rows.valign,
    overlap: true,
    at: {
      "9:16": { frame: "social", box: { col: 1, span: 12, ...social }, valign: social.valign },
      "1:1": { box: { col: 1, span: 12, ...rows } },
    },
  };
}

/** The two rows at the foot of the caption block (or the head of it, for upper captions). */
function hugBottom(layout: Placement, position: string): Placement {
  if (position === "center") return layout;
  const upper = position === "upper";
  const pick = (box: Box): Box => {
    const rows = Math.min(2, box.rows);
    return { ...box, rows, row: upper ? box.row : box.row + box.rows - rows };
  };
  return {
    ...layout,
    box: pick(layout.box),
    at: {
      "9:16": { ...layout.at["9:16"], box: pick(layout.at["9:16"].box) },
      "1:1": { box: pick(layout.at["1:1"].box) },
    },
  };
}

/**
 * The captions as one scene that spans the whole film. Each cue is a text layer that rises in
 * quickly, has its words light up as they are spoken, and leaves just before the next cue. It is
 * compiled by the same code as every other scene, so the text is measured and laid out the same
 * way and the browser audit checks it too.
 */
export function captionScene(
  file: CaptionFile,
  settings: CaptionSettings,
  style: StylePack,
  duration: number,
): Scene {
  const pack = style.caption;
  const wordHighlight = (settings.style ?? pack.style) === "word-highlight";
  const spoken = settings.highlight ?? pack.highlight;
  const unspoken = settings.color ?? pack.color;
  const colors = style.colors as Record<string, string>;
  const resolve = (ref: string): string => colors[ref] ?? ref;
  const layout = placement(settings.position ?? pack.position);
  const role = settings.role ?? "caption";
  // The plate sits behind the last two rows of the caption block, where the text rests, so it
  // reads as a plate behind the words and not as a panel as tall as the whole block.
  const plateLayout = hugBottom(layout, settings.position ?? pack.position);
  // The pack sets the caption size in pixels; the role's own size is the baseline for the scale.
  const scale = settings.role ? 1 : pack.size / style.type[role].size;
  const layers: Layer[] = file.cues.flatMap((cue) => {
    const words = cue.lines.flat();
    const text = cue.lines.map((line) => line.map((w) => w.text).join(" ")).join("\n");
    const start = Math.max(0, cue.start - 0.04);
    const end = Math.min(duration, cue.end);
    const leaveAt = Math.max(start + ENTER, end - LEAVE);
    const plate: Layer[] =
      pack.plate.fill === "none"
        ? []
        : [
            {
              id: `${cue.id}-plate`,
              component: "shape",
              props: {
                kind: "rect",
                fill: pack.plate.fill === "accent" ? "accent" : pack.plate.fill,
                radius: pack.plate.radius,
                opacity: pack.plate.opacity,
                depth: "flat",
              },
              layout: plateLayout,
              in: { preset: "wipe", direction: "right", at: start, duration: ENTER },
              out: { preset: "wipe", direction: "right", at: leaveAt, duration: LEAVE },
            } as Layer,
          ];
    const layer: Layer = {
      id: cue.id,
      component: "text",
      props: {
        text,
        role,
        font: pack.font,
        ...(pack.weight ? { weight: pack.weight } : {}),
        case: pack.case,
        tracking: pack.tracking,
        scale,
        color: wordHighlight ? unspoken : pack.plate.fill === "none" ? "ink" : "ink",
        align: "center",
        fit: "shrink",
        balance: false,
      },
      layout,
      in: { preset: "rise", unit: "words", at: start, duration: ENTER, stagger: 0.02 },
      out: { preset: "rise", unit: "words", at: leaveAt, duration: LEAVE, stagger: 0.008 },
      ...(wordHighlight
        ? {
            during: [
              {
                preset: "highlight",
                unit: "words",
                at: words[0]?.start ?? start,
                duration: 0.08,
                times: words.map((w) => w.start),
                scale: 1.045,
                to: { color: resolve(spoken) },
              },
              {
                preset: "highlight",
                unit: "words",
                at: words[0]?.end ?? start,
                duration: 0.16,
                times: words.map((w) => Math.max(w.start + 0.08, w.end)),
                to: { color: resolve("ink") },
              },
            ],
          }
        : {}),
    };
    return [...plate, layer];
  });
  return { id: "captions", duration, layers } as Scene;
}

/**
 * The progress bar: one thin line that fills left to right across the whole film. It rides the
 * same overlay scene as the captions, so it is continuous across every segment.
 */
export function progressLayers(
  settings: NonNullable<VideoJson["progress"]>,
  duration: number,
): Layer[] {
  const position = settings.position ?? "safe";
  const edge =
    position === "top" ? { row: 1, valign: "start" as const } : { row: 12, valign: "end" as const };
  const layout: Layer["layout"] =
    position === "safe"
      ? {
          frame: "full",
          box: { col: 1, span: 12, row: 12, rows: 1 },
          valign: "end",
          overlap: true,
          at: {
            "9:16": { frame: "social", box: { col: 1, span: 12, row: 12, rows: 1 }, valign: "end" },
          },
        }
      : {
          frame: "full",
          box: { col: 1, span: 12, row: edge.row, rows: 1 },
          valign: edge.valign,
          overlap: true,
        };
  return [
    {
      id: "progress",
      component: "shape",
      props: {
        kind: "line",
        stroke: settings.color ?? "accent",
        strokeWidth: settings.thickness ?? 10,
      },
      layout,
      in: { preset: "grow", direction: "right", at: 0, duration, ease: "drift" },
    } as Layer,
  ];
}

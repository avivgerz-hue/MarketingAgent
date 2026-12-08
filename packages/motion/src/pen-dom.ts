import { type HandPlace, handAt, type PenStroke, penSchedule, strokeProgress } from "./pen.js";

/** The slice of an element the pen needs, so a test can use plain objects. */
export interface PenElement {
  tagName?: string;
  style?: { setProperty(name: string, value: string): void };
  getAttribute?(name: string): string | null;
  getTotalLength?(): number;
  getPointAtLength?(length: number): { x: number; y: number };
  getScreenCTM?(): { a: number; b: number; c: number; d: number; e: number; f: number } | null;
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number };
  offsetWidth?: number;
}

/** One stroke on the page: a path to draw, or a line of text to write. */
export interface PageStroke {
  length: number;
  /** The tip in client pixels at a drawn fraction. */
  tip(p: number): { x: number; y: number };
  /** Shows the stroke drawn to a fraction. */
  show(p: number): void;
}

/** Reads the strokes of a list of elements: SVG paths by their geometry, anything else as a line of text. */
export function pageStrokes(els: readonly PenElement[]): PageStroke[] {
  return els.map((el): PageStroke => {
    if (el.getTotalLength && el.getPointAtLength) {
      const length = Math.max(1e-6, el.getTotalLength());
      return {
        length,
        tip: (p) => {
          const pt = el.getPointAtLength?.(length * p) ?? { x: 0, y: 0 };
          const m = el.getScreenCTM?.();
          return m
            ? { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f }
            : pt;
        },
        show: (p) => {
          el.style?.setProperty("stroke-dashoffset", String(Number((1 - p).toFixed(5))));
          el.style?.setProperty("visibility", p <= 0 ? "hidden" : "visible");
        },
      };
    }
    const rect = () => el.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 1, height: 1 };
    return {
      length: Math.max(1, el.offsetWidth ?? rect().width),
      tip: (p) => {
        const r = rect();
        return { x: r.left + r.width * p, y: r.top + r.height * 0.74 };
      },
      show: (p) => {
        // A little extra on every side so the glyphs' overhang is never clipped.
        el.style?.setProperty(
          "clip-path",
          p >= 1 ? "none" : `inset(-25% ${((1 - p) * 100).toFixed(3)}% -25% -10%)`,
        );
        el.style?.setProperty("visibility", p <= 0 ? "hidden" : "visible");
      },
    };
  });
}

/** Draws strokes of elements: the schedule is the pen's, so a hand following it lands on the ink. */
export function drawPen(els: readonly PenElement[], time: number, at: number, duration: number): void {
  const strokes = pageStrokes(els);
  const schedule = penSchedule(
    strokes.map((s) => s.length),
    at,
    duration,
  );
  strokes.forEach((stroke, i) => {
    const seg = schedule[i];
    if (seg) stroke.show(strokeProgress(seg, time));
  });
}

export interface HandTarget {
  els: readonly PenElement[];
  at: number;
  duration: number;
}

/** The hand's place for a list of pen targets, in client pixels. */
export function handFor(
  targets: readonly HandTarget[],
  time: number,
  rest: { x: number; y: number },
  seed: number,
  wobbleAmount: number,
): HandPlace {
  const strokes: PenStroke[] = [];
  for (const target of [...targets].sort((a, b) => a.at - b.at)) {
    const page = pageStrokes(target.els);
    const schedule = penSchedule(
      page.map((s) => s.length),
      target.at,
      target.duration,
    );
    page.forEach((stroke, i) => {
      const seg = schedule[i];
      if (seg) strokes.push({ ...seg, tip: stroke.tip });
    });
  }
  return handAt(strokes, time, rest, seed, wobbleAmount);
}

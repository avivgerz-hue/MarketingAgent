import { describe, expect, it } from "vitest";
import {
  findFont,
  layoutText,
  MeasuredFont,
  measureRun,
  parseRuns,
  tokenize,
} from "../src/index.js";

const inter = findFont("Inter", 500);
const bricolage = findFont("Bricolage Grotesque", 700);

const base = {
  font: inter,
  sizePx: 40,
  trackingEm: 0,
  leading: 1.3,
  upper: false,
  maxWidth: 600,
  balance: false,
  fit: "none" as const,
  align: "left" as const,
};

describe("emphasis and tokens", () => {
  it("parses ** into runs and rejects an unclosed marker", () => {
    expect(parseRuns("Make it **move** now")).toEqual([
      { text: "Make it ", emphasis: false },
      { text: "move", emphasis: true },
      { text: " now", emphasis: false },
    ]);
    expect(() => parseRuns("Make **it")).toThrow(/unclosed/);
  });

  it("tokenizes words, joins touching runs, and splits paragraphs on newlines", () => {
    const words = tokenize(parseRuns("a **mo**ve\nnext line"));
    expect(words.map((p) => p.map((w) => w.text))).toEqual([
      ["a", "move"],
      ["next", "line"],
    ]);
    expect(words[0]?.[1]?.emphasis).toBe(false);
    expect(words[0]?.[1]?.flags).toEqual([true, true, false, false]);
    expect(tokenize(parseRuns("**all**"))[0]?.[0]?.emphasis).toBe(true);
  });
});

describe("measurement with the real fonts", () => {
  it("applies kerning: AV is narrower than A plus V", () => {
    const font = MeasuredFont.of(bricolage);
    const pair = font.advances("AV").reduce((a, b) => a + b, 0);
    const apart = font.advances("A")[0]! + font.advances("V")[0]!;
    expect(pair).toBeLessThan(apart);
  });

  it("scales linearly with size and adds tracking after each character", () => {
    const font = MeasuredFont.of(inter);
    const a = measureRun(font, "Hello", 40, 0);
    const b = measureRun(font, "Hello", 80, 0);
    expect(b.width).toBeCloseTo(a.width * 2, 3);
    const tracked = measureRun(font, "Hello", 40, 0.1);
    expect(tracked.width).toBeCloseTo(a.width + 4 * 4, 3);
    expect(a.xs[0]).toBe(0);
    expect(a.xs).toHaveLength(5);
  });

  it("reports characters the font cannot draw", () => {
    expect(MeasuredFont.of(inter).covers("abc")).toEqual([]);
    expect(MeasuredFont.of(inter).covers("a☃")).toEqual(["☃"]);
  });

  it("knows its vertical metrics", () => {
    const m = MeasuredFont.of(inter).metrics;
    expect(m.capHeight).toBeGreaterThan(0.6);
    expect(m.capHeight).toBeLessThan(0.8);
    expect(m.ascent).toBeGreaterThan(m.capHeight);
  });
});

describe("layoutText", () => {
  it("sets type a little smaller so that no line ends on a small word", () => {
    const text = "It hides in averages";
    const size = 100;
    const runs = (word: string) => measureRun(MeasuredFont.of(bricolage), word, size, 0).width;
    // Wide enough for "It hides in" and not for "in averages" beside each other at full size.
    const maxWidth = runs("in averages") * 0.93;
    const options = { ...base, font: bricolage, sizePx: size, maxWidth, text };
    const fixed = layoutText({ ...options, fit: "none" });
    expect(fixed.lines[0]?.words.at(-1)?.text).toBe("in");
    const shrunk = layoutText({ ...options, fit: "shrink" });
    expect(shrunk.lines[0]?.words.at(-1)?.text).toBe("hides");
    expect(shrunk.scale).toBeGreaterThanOrEqual(0.8);
  });

  it("keeps a short line on one line and places words left to right", () => {
    const layout = layoutText({ ...base, text: "Hello world" });
    expect(layout.lines).toHaveLength(1);
    const [a, b] = layout.lines[0]!.words;
    expect(a?.x).toBe(0);
    expect(b!.x).toBeGreaterThan(a!.width);
    expect(layout.fits).toBe(true);
    expect(layout.width).toBeCloseTo(b!.x + b!.width, 3);
  });

  it("wraps greedily at the box width and never exceeds it", () => {
    const layout = layoutText({
      ...base,
      maxWidth: 300,
      text: "one two three four five six seven eight",
    });
    expect(layout.lines.length).toBeGreaterThan(2);
    for (const line of layout.lines) expect(line.width).toBeLessThanOrEqual(300.01);
    expect(layout.height).toBeCloseTo(layout.lines.length * 52, 3);
  });

  it("balance evens out line lengths without adding lines", () => {
    const text = "Measure twice cut once and ship it";
    const greedy = layoutText({ ...base, maxWidth: 520, text });
    const balanced = layoutText({ ...base, maxWidth: 520, text, balance: true });
    expect(balanced.lines.length).toBe(greedy.lines.length);
    const spread = (l: typeof greedy) =>
      Math.max(...l.lines.map((x) => x.width)) - Math.min(...l.lines.map((x) => x.width));
    expect(spread(balanced)).toBeLessThanOrEqual(spread(greedy));
    expect(balanced.width).toBeLessThanOrEqual(greedy.width + 0.01);
  });

  it("aligns lines inside the block", () => {
    const text = "short\na much longer line here";
    const left = layoutText({ ...base, text, align: "left" });
    const center = layoutText({ ...base, text, align: "center" });
    const right = layoutText({ ...base, text, align: "right" });
    expect(left.lines[0]?.x).toBe(0);
    expect(center.lines[0]?.x).toBeCloseTo((center.width - center.lines[0]!.width) / 2, 3);
    expect(right.lines[0]?.x).toBeCloseTo(right.width - right.lines[0]!.width, 3);
  });

  it("honours hard line breaks", () => {
    const broken = layoutText({ ...base, text: "a\nb\nc" });
    expect(broken.lines).toHaveLength(3);
    expect(broken.problems).toEqual([]);
    expect(broken.fits).toBe(true);
  });

  it("flags a word that is wider than the box and text that needs too many lines", () => {
    const wide = layoutText({ ...base, maxWidth: 80, text: "Extraordinary" });
    expect(wide.fits).toBe(false);
    expect(wide.problems.join(" ")).toContain("wider than its box");
    const many = layoutText({
      ...base,
      maxWidth: 200,
      maxLines: 1,
      text: "this will not fit on a single line",
    });
    expect(many.fits).toBe(false);
    expect(many.problems.join(" ")).toContain("lines but the limit is 1");
  });

  it("shrinks to fit when asked, and says by how much", () => {
    const text = "Everything fits eventually";
    const fixed = layoutText({
      ...base,
      font: bricolage,
      sizePx: 140,
      maxWidth: 500,
      maxLines: 2,
      text,
    });
    expect(fixed.fits).toBe(false);
    const shrunk = layoutText({
      ...base,
      font: bricolage,
      sizePx: 140,
      maxWidth: 500,
      maxLines: 2,
      text,
      fit: "shrink",
    });
    expect(shrunk.fits).toBe(true);
    expect(shrunk.scale).toBeLessThan(1);
    expect(shrunk.sizePx).toBeCloseTo(140 * shrunk.scale, 3);
  });

  it("fits within a height measured from cap top to descender", () => {
    const tall = layoutText({ ...base, maxHeight: 30, text: "Hello" });
    expect(tall.fits).toBe(false);
    const ok = layoutText({ ...base, maxHeight: 200, text: "Hello" });
    expect(ok.fits).toBe(true);
  });

  it("computes optical edges: cap top below the line top and baseline inside the line", () => {
    const layout = layoutText({ ...base, text: "Hx" });
    expect(layout.capTop).toBeGreaterThan(0);
    expect(layout.lastBaseline).toBeGreaterThan(layout.capTop);
    expect(layout.inkBottom).toBeGreaterThan(layout.lastBaseline);
    const two = layoutText({ ...base, text: "H\nx" });
    expect(two.lastBaseline - layout.lastBaseline).toBeCloseTo(two.lineHeight, 3);
  });

  it("upper case changes the measurement", () => {
    const lower = layoutText({ ...base, text: "hello" });
    const upper = layoutText({ ...base, text: "hello", upper: true });
    expect(upper.width).toBeGreaterThan(lower.width);
    expect(upper.lines[0]?.words[0]?.text).toBe("HELLO");
  });

  it("places each character for per letter animation, and carries emphasis", () => {
    const layout = layoutText({ ...base, text: "Go **now**" });
    const [go, now] = layout.lines[0]!.words;
    expect(go?.chars.map((c) => c.ch)).toEqual(["G", "o"]);
    expect(go?.chars[0]?.x).toBe(0);
    expect(go!.chars[1]!.x).toBeGreaterThan(0);
    expect(now?.emphasis).toBe(true);
    expect(go?.emphasis).toBe(false);
  });

  it("marks only part of a word when asked", () => {
    const layout = layoutText({ ...base, text: "it**.**" });
    const word = layout.lines[0]!.words[0]!;
    expect(word.emphasis).toBe(false);
    expect(word.mixed).toEqual([false, false, true]);
    expect(layoutText({ ...base, text: "**it.**" }).lines[0]!.words[0]!.mixed).toBeUndefined();
  });

  it("measures a counter word with its final value", () => {
    const layout = layoutText({ ...base, text: "{n}% faster", counterText: "92" });
    const word = layout.lines[0]!.words[0]!;
    expect(word.counter).toMatchObject({ prefix: "", number: "92", suffix: "%" });
    expect(word.counter!.numberWidth).toBeGreaterThan(0);
    expect(word.counter!.suffixX).toBeCloseTo(word.counter!.numberWidth, 3);
    const wider = layoutText({ ...base, text: "{n}% faster", counterText: "1,000" });
    expect(wider.width).toBeGreaterThan(layout.width);
  });

  it("reports a character the font lacks", () => {
    expect(layoutText({ ...base, text: "ok ☃" }).problems.join(" ")).toContain("no glyph");
  });
});

describe("word gaps in tracked capitals", () => {
  it("opened tracking opens the gap between words too, so two words stay two words", () => {
    const gapOf = (trackingEm: number) => {
      const layout = layoutText({ ...base, text: "ONION SKIN", upper: true, trackingEm });
      const [a, b] = layout.lines[0]?.words ?? [];
      return (b?.x ?? 0) - ((a?.x ?? 0) + (a?.width ?? 0));
    };
    expect(gapOf(0.18)).toBeGreaterThan(gapOf(0) * 1.4);
  });
});

describe("breaks fall where a person would put them", () => {
  const lines = (text: string, maxWidth: number) =>
    layoutText({ ...base, text, maxWidth, balance: true }).lines.map((l) =>
      l.words.map((w) => w.text).join(" "),
    );

  it("two sentences that each fit a line are set as two lines", () => {
    expect(lines("Day one is easy. Day four is gone.", 520)).toEqual([
      "Day one is easy.",
      "Day four is gone.",
    ]);
    expect(lines("Plan less. Do more.", 360)).toEqual(["Plan less.", "Do more."]);
  });

  it("a line never ends on a small function word when the next line has room", () => {
    const text = "Build a streak that survives every Monday morning";
    for (const width of [380, 440, 500, 560]) {
      const out = lines(text, width);
      for (const line of out.slice(0, -1)) {
        expect(line.split(" ").at(-1)).not.toMatch(/^(a|an|the|of|to|in|on|for|and|or|your)$/);
      }
    }
  });

  it("does not make a line wider than the box", () => {
    const out = layoutText({
      ...base,
      text: "Day one is easy. Day four is gone.",
      maxWidth: 520,
      balance: true,
    });
    for (const l of out.lines) expect(l.width).toBeLessThanOrEqual(520.5);
  });
});

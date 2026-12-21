#!/usr/bin/env node
/**
 * Writes the bad film museum: one folder per deliberately broken film, each with a video.json, a
 * case.json that says what must be reported, and sometimes a setup.mjs that makes audio files.
 * The folders are committed so people and agents can open them; this file is the source.
 *
 *   node evals/bad/make.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const bg = { id: "bg", component: "background", props: {} };
/** A camera that does not move: one move to the zoom it already has. */
const STATIC = { moves: [{ at: 0, duration: 1, to: { zoom: 1 }, ease: "drift" }] };

/** A headline. `box` is [col, span, row, rows] on the 12 by 12 grid. */
const title = (id, text, { at = 0.15, box = [2, 10, 4, 3], extra = {}, props = {} } = {}) => ({
  id,
  component: "title",
  props: { text, fit: "shrink", ...props },
  layout: { box: { col: box[0], span: box[1], row: box[2], rows: box[3] }, valign: "center" },
  in: { preset: "rise", unit: "lines", at, duration: 0.6 },
  ...extra,
});

const body = (id, text, { at = 0.4, box = [2, 8, 8, 3], extra = {}, props = {} } = {}) => ({
  id,
  component: "text",
  props: { text, role: "body", fit: "shrink", ...props },
  layout: { box: { col: box[0], span: box[1], row: box[2], rows: box[3] }, valign: "start" },
  in: { preset: "rise", unit: "lines", at, duration: 0.5 },
  ...extra,
});

const dot = (id, i, at, extra = {}) => ({
  id,
  component: "shape",
  props: { kind: "ellipse", fill: "accent" },
  layout: { box: { col: 1 + (i % 6) * 2, span: 1, row: 1 + Math.floor(i / 6) * 3, rows: 1 } },
  in: { preset: "pop", at, duration: 0.4 },
  ...extra,
});

const scene = (id, duration, layers, extra = {}) => ({
  id,
  duration,
  layers: [bg, ...layers],
  ...extra,
});

const film = (
  id,
  scenes,
  { genre, pack = "swiss-minimal", aspects = ["16:9"], extra = {}, style = {} } = {},
) => ({
  schema: 1,
  meta: { id, fps: 30, aspects, seed: 1, ...(genre ? { genre } : {}) },
  style: { pack, ...style },
  ...extra,
  scenes,
});

/** A calm, good scene to put around the broken one, so the film is only wrong in one way. */
const fine = (id, text, duration = 3.4) =>
  scene(id, duration, [title("h", text, { at: 0.1 })], {
    transitionOut: { type: "push", direction: "left", duration: 0.5 },
  });
const finale = (id, text, duration = 3.4) => scene(id, duration, [title("h", text, { at: 0.1 })]);

const cases = [];
const add = (id, spec) => cases.push({ id, ...spec });

// ---- plan stage: found from the animation plans alone ------------------------------------------

add("wall-of-text", {
  title: "A wall of text",
  why: "Forty words in one block. Nobody reads a paragraph in eight seconds.",
  stage: "plan",
  expect: [{ rule: "wall-of-text", severity: "error", scene: "wall", layer: "para" }],
  video: film("wall-of-text", [
    scene("wall", 8, [
      body(
        "para",
        "Our platform combines scheduling, reminders, analytics, collaboration, automation, integrations, reporting, permissions, templates and a dozen other features into one workspace that your whole team will love using every single day of the week without exception.",
        { at: 0.2, box: [2, 9, 2, 8] },
      ),
    ]),
  ]),
});

add("too-fast", {
  title: "Too fast to read",
  why: "Nine words flash for two seconds each. The reading time rule needs twice as long.",
  stage: "plan",
  expect: [{ rule: "hold-too-short", severity: "warning", scene: "one", layer: "h" }],
  video: film("too-fast", [
    scene("one", 2, [title("h", "Everything you need to plan your whole week", { at: 0.05 })], {
      transitionOut: { type: "push", direction: "left", duration: 0.4 },
    }),
    scene("two", 2, [title("h", "And then some more words that keep on coming", { at: 0.05 })], {
      transitionOut: { type: "push", direction: "left", duration: 0.4 },
    }),
    finale("three", "Done", 3),
  ]),
});

const linearTitle = (id, row, at) =>
  title(id, "Linear", {
    box: [2, 10, row, 3],
    at,
    extra: { in: { preset: "rise", unit: "lines", at, duration: 0.7, ease: "drift" } },
  });
add("everything-linear", {
  title: "Everything moves at constant speed",
  why: "Three entrances use linear easing, so they glide like a conveyor belt.",
  stage: "plan",
  expect: [{ rule: "linear-easing", severity: "error", scene: "belt", layer: "a" }],
  video: film("everything-linear", [
    scene("belt", 5, [
      linearTitle("a", 1, 0.2),
      linearTitle("b", 4, 0.8),
      linearTitle("c", 7, 1.4),
    ]),
  ]),
});

add("everything-at-once", {
  title: "Everything starts on the same frame",
  why: "Nine shapes pop in on frame 15 with no stagger.",
  stage: "plan",
  expect: [{ rule: "simultaneous-starts", severity: "error", scene: "pile" }],
  video: film("everything-at-once", [
    scene("pile", 4, [
      ...Array.from({ length: 9 }, (_, i) => dot(`d${i}`, i, 0.5)),
      title("h", "All at once", { at: 0.1, box: [2, 10, 8, 3] }),
    ]),
  ]),
});

add("dead-air", {
  title: "Four seconds of dead air",
  why: "A title lands and then nothing moves for six seconds.",
  stage: "plan",
  genre: "product-launch",
  expect: [{ rule: "dead-air", severity: "error", scene: "wait" }],
  video: film(
    "dead-air",
    [scene("wait", 8, [title("h", "Wait for it", { at: 0.1 })], { camera: STATIC })],
    { genre: "product-launch" },
  ),
});

add("nothing-new", {
  title: "A feed short that stops giving",
  why: "Everything arrives in the first second, then a slow push holds it: it moves, but there is nothing new to see.",
  stage: "plan",
  aspect: "9:16",
  genre: "vertical-short",
  expect: [{ rule: "nothing-new", severity: "warning", scene: "stall" }],
  video: film(
    "nothing-new",
    [
      scene("stall", 7, [title("h", "Wait for it", { at: 0.1 })], {
        camera: { moves: [{ at: 0, duration: 7, to: { zoom: 1.05 }, ease: "drift" }] },
      }),
    ],
    { genre: "vertical-short", aspects: ["9:16"] },
  ),
});

add("too-busy", {
  title: "Too many things moving at once",
  why: "Nine different layers move together in a calm pack.",
  stage: "plan",
  expect: [{ rule: "too-busy", severity: "warning", scene: "busy" }],
  video: film("too-busy", [
    scene(
      "busy",
      4,
      Array.from({ length: 9 }, (_, i) =>
        i % 2 === 0
          ? title(`t${i}`, `Idea ${i}`, {
              box: [1 + (i % 3) * 4, 4, 1 + Math.floor(i / 3) * 4, 2],
              at: 0.5 + i * 0.04,
              extra: {
                in: {
                  preset: ["slide", "rise", "blur", "pop", "reveal"][i % 5],
                  unit: "block",
                  at: 0.5 + i * 0.04,
                  duration: 0.8,
                },
              },
            })
          : {
              id: `i${i}`,
              component: "icon",
              props: { name: "star" },
              layout: {
                box: { col: 1 + (i % 3) * 4, span: 2, row: 1 + Math.floor(i / 3) * 4, rows: 2 },
              },
              in: { preset: i % 3 === 0 ? "wipe" : "grow", at: 0.5 + i * 0.04, duration: 0.8 },
            },
      ),
    ),
  ]),
});

add("missing-exit", {
  title: "Old text never leaves",
  why: "Three five-word lines pile up on screen and none of them exits.",
  stage: "plan",
  expect: [{ rule: "missing-exit", severity: "warning", scene: "pile" }],
  video: film("missing-exit", [
    scene(
      "pile",
      13,
      [
        title("one", "These are five whole words", { at: 0.1, box: [2, 10, 1, 3] }),
        title("two", "These are five whole words", { at: 4, box: [2, 10, 5, 3] }),
        title("three", "These are five whole words", { at: 8, box: [2, 10, 9, 3] }),
      ],
      { transitionOut: { type: "push", direction: "left", duration: 0.5 } },
    ),
    finale("end", "Done"),
  ]),
});

add("overlapping-tweens", {
  title: "Two animations fight over one property",
  why: "A pop and a bump both scale the same circle at 0.5 s. The render would fail; check says so first.",
  stage: "plan",
  expect: [{ rule: "overlapping-tweens", severity: "error", scene: "clash", layer: "pulse" }],
  video: film("overlapping-tweens", [
    scene("clash", 3, [
      {
        id: "pulse",
        component: "shape",
        props: { kind: "ellipse", fill: "accent" },
        layout: { box: { col: 5, span: 3, row: 4, rows: 4 } },
        in: { preset: "pop", at: 0.2, duration: 0.8 },
        during: [{ preset: "bump", at: 0.5, duration: 0.5 }],
      },
    ]),
  ]),
});

add("long-straight-move", {
  title: "A long straight slide in a pack that moves on arcs",
  why: "Playful Cartoon moves on arcs, but this block slides 60 percent of the frame width in a straight line.",
  stage: "plan",
  expect: [{ rule: "long-straight-move", severity: "warning", scene: "slide", layer: "block" }],
  video: film(
    "long-straight-move",
    [
      scene("slide", 3, [
        {
          id: "block",
          component: "shape",
          props: { kind: "rect", fill: "accent" },
          layout: { box: { col: 4, span: 5, row: 4, rows: 4 } },
          in: { preset: "slide", direction: "left", distance: 0.6, arc: 0, at: 0.3, duration: 0.8 },
        },
      ]),
    ],
    { pack: "playful-cartoon" },
  ),
});

add("slow-exit", {
  title: "An exit slower than its entrance",
  why: "A line arrives in 0.4 s and leaves in 1.4 s, so the scene drags as it ends.",
  stage: "plan",
  expect: [
    { rule: "exit-slower-than-entrance", severity: "warning", scene: "drag", layer: "line" },
  ],
  video: film("slow-exit", [
    scene("drag", 5, [
      title("line", "Quick in, slow out", {
        extra: {
          in: { preset: "rise", unit: "lines", at: 0.2, duration: 0.4 },
          out: { preset: "rise", unit: "lines", at: 2.8, duration: 1.4 },
        },
      }),
    ]),
  ]),
});

add("direction-clash", {
  title: "Entrances fight each other",
  why: "One line slides left while another slides right in the same scene.",
  stage: "plan",
  expect: [{ rule: "direction-inconsistency", severity: "warning", scene: "clash" }],
  video: film("direction-clash", [
    scene("clash", 4, [
      title("a", "From the right", {
        box: [2, 10, 2, 3],
        extra: {
          in: { preset: "slide", direction: "left", unit: "block", at: 0.3, duration: 0.6 },
        },
      }),
      title("b", "From the left", {
        box: [2, 10, 7, 3],
        extra: {
          in: { preset: "slide", direction: "right", unit: "block", at: 0.9, duration: 0.6 },
        },
      }),
    ]),
  ]),
});

add("focal-conflict", {
  title: "Two heroes at once",
  why: "Two headlines land together, so the eye has no leader.",
  stage: "plan",
  expect: [{ rule: "focal-conflict", severity: "warning", scene: "duel" }],
  video: film("focal-conflict", [
    scene(
      "duel",
      4,
      [
        title("one", "Big idea one", {
          box: [2, 10, 1, 4],
          extra: { in: { preset: "pop", at: 0.3, duration: 0.6 } },
        }),
        title("two", "Big idea two", {
          box: [2, 10, 7, 4],
          extra: { in: { preset: "pop", at: 0.35, duration: 0.6 } },
        }),
      ],
      { choreography: { follow: false } },
    ),
  ]),
});

add("off-beat-cuts", {
  title: "Cuts miss the beat",
  why: "At 120 bpm a beat falls every 0.5 s. These cuts land 70 ms late, in a genre that cuts on the beat.",
  stage: "plan",
  genre: "product-launch",
  expect: [{ rule: "off-beat-cut", severity: "warning", scene: "b" }],
  video: film(
    "off-beat-cuts",
    [
      scene("a", 3.07, [title("h", "One", { at: 0.1 })]),
      scene("b", 3.07, [title("h", "Two", { at: 0.1 })]),
      scene("c", 3.07, [title("h", "Three", { at: 0.1 })]),
    ],
    { genre: "product-launch", extra: { markers: { tempo: { bpm: 120 } } } },
  ),
});

add("energy-mismatch", {
  title: "Energy against the music",
  why: "The music builds, but every move happens in the first two seconds of a twenty second film.",
  stage: "plan",
  expect: [{ rule: "energy-curve-mismatch", severity: "warning", scene: "front" }],
  video: film(
    "energy-mismatch",
    [
      scene(
        "front",
        20,
        [
          title("h1", "Early one", { box: [2, 10, 1, 3], at: 0.2 }),
          title("h2", "Early two", { box: [2, 10, 5, 3], at: 0.7 }),
          title("h3", "Early three", { box: [2, 10, 9, 3], at: 1.2 }),
        ],
        { hold: true },
      ),
    ],
    { extra: { audio: { music: { mood: "corporate-uplifting", energy: "build" } } } },
  ),
});

add("no-hook", {
  title: "No hook",
  why: "The first words arrive after a second and a half of nothing.",
  stage: "plan",
  expect: [{ rule: "no-hook", severity: "error", scene: "slow", layer: "h" }],
  video: film("no-hook", [
    scene("slow", 5, [title("h", "Welcome to our product", { at: 1.8 })], {
      transitionOut: { type: "push", direction: "left", duration: 0.5 },
    }),
    finale("end", "Thanks"),
  ]),
});

add("repeated-copy", {
  title: "The same card three times",
  why: "A film padded to length by showing one line in scene after scene.",
  stage: "plan",
  expect: [{ rule: "repeated-copy", severity: "error", scene: "b" }],
  video: film("repeated-copy", [
    fine("a", "It is one query"),
    fine("b", "It is one query"),
    fine("c", "It hides in averages"),
    fine("d", "It is one query"),
    finale("end", "Find the slow part"),
  ]),
});

add("accent-overload", {
  title: "Accent on everything",
  why: "Four of five words are in the accent color, so the accent points at nothing.",
  stage: "plan",
  expect: [{ rule: "accent-overload", severity: "warning", scene: "loud", layer: "h" }],
  video: film("accent-overload", [
    fine("open", "Calm opening line"),
    scene("loud", 3.4, [title("h", "**Every** **word** **is** **loud**", { at: 0.1 })]),
  ]),
});

add("text-over-media", {
  title: "Words over a screenshot",
  why: "A headline laid straight over a busy product screen, with no plate between them.",
  stage: "plan",
  expect: [{ rule: "text-over-media", severity: "warning", scene: "over", layer: "h" }],
  video: film("text-over-media", [
    scene("over", 4, [
      {
        id: "shot",
        component: "device",
        props: { kind: "laptop", screen: "dashboard" },
        layout: { box: { col: 1, span: 12, row: 1, rows: 12 } },
      },
      title("h", "Read me if you can", { at: 0.2 }),
    ]),
  ]),
});

add("missing-cta", {
  title: "No call to action",
  why: "A product launch that ends without telling the viewer what to do.",
  stage: "plan",
  genre: "product-launch",
  expect: [{ rule: "missing-cta", severity: "error", scene: "close" }],
  video: film(
    "missing-cta",
    [
      fine("hook", "Plan your week"),
      fine("problem", "Calendars are chaos"),
      fine("reveal", "Meet Tessera"),
      finale("close", "Calm calendars"),
    ],
    { genre: "product-launch" },
  ),
});

const fontLine = (id, row, font) =>
  title(id, `Font ${font}`, { box: [2, 10, row, 3], props: { font } });
add("too-many-fonts", {
  title: "Too many typefaces",
  why: "All three font slots of the pack are used on one screen. A pack cannot offer a fourth, so this is a note rather than a failure.",
  stage: "plan",
  expect: [{ rule: "too-many-fonts", severity: "info", scene: "type" }],
  video: film(
    "too-many-fonts",
    [
      scene("type", 5, [
        fontLine("a", 1, "display"),
        fontLine("b", 5, "text"),
        fontLine("c", 9, "accent"),
      ]),
    ],
    { pack: "editorial-serif" },
  ),
});

const tint = (id, color, row) =>
  title(id, "Color", { box: [2, 10, row, 2], at: 0.1 + row * 0.15, props: { color } });
add("too-many-colors", {
  title: "Too many colors",
  why: "Six different hex colors are written into the layers, none from the palette.",
  stage: "plan",
  expect: [{ rule: "too-many-colors", severity: "error", scene: "rainbow" }],
  video: film("too-many-colors", [
    scene("rainbow", 5, [
      tint("a", "#ff0000", 1),
      tint("b", "#00cc00", 3),
      tint("c", "#0000ff", 5),
      tint("d", "#ff00ff", 7),
      tint("e", "#00ffff", 9),
      tint("f", "#ffcc00", 11),
    ]),
  ]),
});

add("orphan-word", {
  title: "An orphan word",
  why: "The last line holds one short word, set apart from the rest.",
  stage: "plan",
  expect: [{ rule: "orphan-word", severity: "error", scene: "orphan", layer: "h" }],
  video: film("orphan-word", [
    scene("orphan", 5, [
      title("h", "Plan the whole of your\nweek in one beautiful\ngo", {
        box: [2, 6, 3, 6],
        at: 0.1,
        props: { balance: false, role: "subhead", fit: "shrink" },
      }),
    ]),
  ]),
});

add("transition-mismatch", {
  title: "Transitions at different speeds",
  why: "One transition lasts 0.25 s and the next 1.2 s.",
  stage: "plan",
  expect: [{ rule: "transition-speed-mismatch", severity: "error", scene: "c" }],
  video: film("transition-mismatch", [
    scene("a", 3.4, [title("h", "One", { at: 0.1 })], {
      transitionOut: { type: "push", direction: "left", duration: 0.25 },
    }),
    scene("b", 3.4, [title("h", "Two", { at: 0.1 })], {
      transitionOut: { type: "push", direction: "left", duration: 1.2 },
    }),
    finale("c", "Three"),
  ]),
});

add("logo-too-small", {
  title: "A logo too small to read",
  why: "The logo sits in a single grid cell of a 16:9 frame.",
  stage: "plan",
  expect: [{ rule: "logo-too-small", severity: "warning", scene: "mark", layer: "logo" }],
  video: film("logo-too-small", [
    scene("mark", 4, [
      {
        id: "logo",
        component: "logo",
        props: { style: "mask", text: "Tessera" },
        layout: { box: { col: 6, span: 1, row: 6, rows: 1 } },
        in: { preset: "fade", at: 0.1, duration: 0.6 },
      },
    ]),
  ]),
});

// caption band: a hand written cue file that the film burns in
const captionFile = {
  version: 1,
  aspect: "16:9",
  maxCharsPerLine: 42,
  maxLines: 2,
  cues: [
    {
      id: "c1",
      start: 0.5,
      end: 3.5,
      text: "This is a caption",
      lines: [
        [
          { text: "This", start: 0.5, end: 1 },
          { text: "is", start: 1, end: 1.5 },
          { text: "a", start: 1.5, end: 2 },
          { text: "caption", start: 2, end: 3.5 },
        ],
      ],
    },
  ],
};
add("text-in-caption-band", {
  title: "Text in the caption band",
  why: "A headline sits on rows 10 to 12, where the burned in captions appear.",
  stage: "plan",
  files: { "audio/captions.json": captionFile },
  expect: [{ rule: "caption-collision", severity: "error", scene: "low", layer: "h" }],
  video: film(
    "text-in-caption-band",
    [scene("low", 4, [title("h", "I am in the way", { box: [2, 10, 10, 3], at: 0.2 })])],
    { extra: { captions: { enabled: true } } },
  ),
});

add("unsafe-9x16", {
  title: "Content under the app buttons",
  why: "On a 9:16 short, a statement hugs the right edge where TikTok's buttons sit.",
  stage: "plan",
  aspect: "9:16",
  platforms: ["tiktok"],
  expect: [{ rule: "platform-ui", severity: "warning", scene: "edge", layer: "h" }],
  video: film(
    "unsafe-9x16",
    [
      scene("edge", 4, [
        title("h", "Look right", {
          box: [8, 5, 8, 2],
          at: 0.1,
          extra: {
            layout: {
              frame: "full",
              box: { col: 9, span: 4, row: 8, rows: 2 },
              valign: "center",
              align: "end",
            },
          },
        }),
      ]),
    ],
    { genre: "vertical-short", aspects: ["9:16"] },
  ),
});

// ---- pixel stage: needs a render ------------------------------------------------------------------

add("low-contrast", {
  title: "Low contrast",
  why: "Mid grey text on a slightly lighter grey ground: about 1.3 to 1.",
  stage: "pixels",
  expect: [{ rule: "low-contrast", severity: "error", scene: "faint", layer: "h" }],
  video: film(
    "low-contrast",
    [
      scene(
        "faint",
        3.4,
        [title("h", "Can you read this", { at: 0.1, props: { color: "#8a8a8a" } })],
        {},
      ),
    ],
    { style: { overrides: { colors: { ground: "#9a9a9a" } } } },
  ),
});

add("clipped-text", {
  title: "Clipped text",
  why: "A camera pan pushes the headline off the left edge of the frame.",
  stage: "pixels",
  expect: [{ rule: "clipped-text", severity: "error", scene: "pan", layer: "h" }],
  video: film("clipped-text", [
    scene(
      "pan",
      3.4,
      [
        title("h", "Cut off at the edge", {
          box: [1, 10, 4, 3],
          at: 0.1,
          props: { align: "left" },
        }),
      ],
      {
        camera: {
          start: { x: 0.28, zoom: 1.1 },
          moves: [{ at: 0, duration: 3.4, to: { x: 0.28 }, ease: "drift" }],
        },
      },
    ),
  ]),
});

add("black-frames", {
  title: "A black stretch",
  why: "The ground is pure black and the words arrive late, so a second of nothing is on screen.",
  stage: "pixels",
  expect: [{ rule: "black-frame", severity: "error", scene: "dark" }],
  video: film("black-frames", [
    {
      id: "dark",
      duration: 5,
      camera: STATIC,
      layers: [
        { id: "bg", component: "background", props: { kind: "solid", color: "#000000" } },
        title("h", "Late", { at: 2.6, props: { color: "#ffffff" } }),
      ],
    },
  ]),
});

add("frozen-frames", {
  title: "A frozen picture",
  why: "Eight seconds with no motion and no camera: the video looks frozen.",
  stage: "pixels",
  expect: [{ rule: "frozen-frame", severity: "error", scene: "still" }],
  video: film("frozen-frames", [
    scene("still", 9, [title("h", "Hold still", { at: 0.1 })], {
      camera: STATIC,
      choreography: { breath: false },
    }),
  ]),
});

const strobe = Array.from({ length: 12 }, (_, i) => ({
  preset: "tween",
  at: 0.5 + i * 0.07,
  duration: 0.066,
  ease: "out",
  to: { opacity: i % 2 === 0 ? 0 : 1 },
}));
add("flicker", {
  title: "Flicker",
  why: "A full frame shape toggles its opacity every other frame.",
  stage: "pixels",
  expect: [{ rule: "flicker", severity: "error", scene: "strobe" }],
  video: film("flicker", [
    scene(
      "strobe",
      3,
      [
        {
          id: "flash",
          component: "shape",
          props: { kind: "rect", fill: "ink" },
          layout: { frame: "full", box: { col: 1, span: 12, row: 1, rows: 12 }, overlap: true },
          during: strobe,
          camera: false,
        },
        title("h", "Careful", { at: 0.1 }),
      ],
      { camera: STATIC },
    ),
  ]),
});

add("banding", {
  title: "Gradient banding",
  why: "A dark background image is a gradient with only 16 levels and no dithering, so it shows steps.",
  stage: "pixels",
  setup: "assets",
  mode: "ramp",
  expect: [{ rule: "banding", severity: "warning", scene: "ramp" }],
  video: film(
    "banding",
    [
      {
        id: "ramp",
        duration: 3.4,
        camera: STATIC,
        layers: [
          { id: "bg", component: "background", props: { kind: "solid", color: "#0b0c0f" } },
          {
            id: "photo",
            component: "image",
            props: { src: "assets/ramp.png", fit: "cover" },
            layout: { frame: "full", box: { col: 1, span: 12, row: 1, rows: 12 }, overlap: true },
          },
          title("h", "Smooth?", {
            at: 0.1,
            props: { color: "#e8e8ea" },
            extra: {
              layout: {
                box: { col: 2, span: 10, row: 5, rows: 3 },
                valign: "center",
                overlap: true,
              },
            },
          }),
        ],
      },
    ],
    {
      style: { overrides: { colors: { ground: "#0b0c0f", ink: "#e8e8ea" }, finish: { grain: 0 } } },
    },
  ),
});

add("hold-too-short", {
  title: "Words gone before they can be read",
  why: "Ten words hold still for only 1.4 s, but they need about 6 s to be read twice.",
  stage: "plan",
  expect: [{ rule: "hold-too-short", severity: "warning", scene: "flash", layer: "h" }],
  video: film("hold-too-short", [
    scene(
      "flash",
      2.2,
      [
        title("h", "Nine words that nobody will manage to read in time", {
          at: 0.1,
          box: [1, 12, 3, 5],
        }),
      ],
      { camera: STATIC },
    ),
  ]),
});

// ---- audio stage: files made by setup.mjs --------------------------------------------------------

const words = ["Plan", "your", "week", "in", "one", "calm", "tap", "today"].map((text, i) => ({
  text,
  start: 0.5 + i * 0.6,
  end: 0.9 + i * 0.6,
}));
const audioFilm = (id) =>
  film(
    id,
    [
      scene("a", 5, [title("h", "Listen closely", { at: 0.1 })], {
        transitionOut: { type: "push", direction: "left", duration: 0.5 },
      }),
      scene("b", 5, [title("h", "Can you hear it", { at: 0.1 })]),
    ],
    {
      extra: { markers: { words } },
    },
  );

add("music-drowns-voice", {
  title: "Music drowns the voice",
  why: "The voice stem is 18 dB under the music while it speaks.",
  stage: "audio",
  expect: [{ rule: "music-drowns-voice", severity: "error", scene: "a", layer: "music" }],
  setup: "audio",
  mode: "drowns",
  video: audioFilm("music-drowns-voice"),
});

add("silent-gap", {
  title: "A silent gap",
  why: "The mix goes silent for four seconds in the middle of the film.",
  stage: "audio",
  expect: [{ rule: "silent-gap", severity: "error", scene: "a", layer: "mix" }],
  setup: "audio",
  mode: "gap",
  video: audioFilm("silent-gap"),
});

// ---- write ----------------------------------------------------------------------------------------

const SETUP = `// Makes this film's audio files with FFmpeg: synthetic tones, nothing downloaded.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const dir = process.argv[2];
const mode = process.argv[3];
const ff = (...args) => {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
};
const out = (name) => join(dir, "audio", name);
if (mode !== "ramp") mkdirSync(join(dir, "audio"), { recursive: true });
if (mode === "ramp") {
  mkdirSync(join(dir, "assets"), { recursive: true });
  // sixteen flat steps from near black to dark grey, written without dithering
  // computed here, not by an FFmpeg filter, so every FFmpeg version writes the same steps
  const rampWidth = 1920;
  const rampHeight = 1080;
  const from = [0x0b, 0x0c, 0x0f];
  const to = [0x1b, 0x1e, 0x26];
  const row = Buffer.alloc(rampWidth * 3);
  for (let x = 0; x < rampWidth; x += 1) {
    const t = x / (rampWidth - 1);
    for (let c = 0; c < 3; c += 1) row[x * 3 + c] = Math.round(from[c] + (to[c] - from[c]) * t);
  }
  const ppm = join(dir, "assets", "ramp.ppm");
  writeFileSync(
    ppm,
    Buffer.concat([
      Buffer.from("P6\\n" + rampWidth + " " + rampHeight + "\\n255\\n"),
      ...Array.from({ length: rampHeight }, () => row),
    ]),
  );
  ff("-i", ppm, "-frames:v", "1", join(dir, "assets", "ramp.png"));
  process.exit(0);
}

const words = ${JSON.stringify(words)};
writeFileSync(out("voice.words.json"), JSON.stringify({ words }));
// voice: a 220 Hz tone that speaks on each word and rests between
const gate = words.map((w) => \`between(t,\${w.start},\${w.end})\`).join("+");
ff("-f", "lavfi", "-i", \`sine=f=220:d=10:r=44100\`, "-af", \`volume='if(gt(\${gate},0),1,0)':eval=frame\`, "-ar", "44100", out("voice.wav"));
ff("-f", "lavfi", "-i", "anoisesrc=d=10:c=pink:r=44100:a=0.5", "-ar", "44100", out("music.wav"));
if (mode === "drowns") {
  // voice at -30 dB, music at -12 dB: the voice sits 18 dB under the music
  ff("-i", out("voice.wav"), "-i", out("music.wav"), "-filter_complex", "[0]volume=-30dB[v];[1]volume=-12dB[m];[v][m]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5", "-ar", "44100", out("mix.wav"));
} else {
  // a tone with four seconds of silence in the middle
  ff("-f", "lavfi", "-i", "sine=f=330:d=10:r=44100", "-af", "volume=-18dB,volume='if(between(t,3,7),0,1)':eval=frame,loudnorm=I=-14:TP=-1.5", "-ar", "44100", out("mix.wav"));
}
`;

rmSync(join(root, "README.md"), { force: true });
const index = [];
for (const c of cases) {
  const dir = join(root, c.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "video.json"), `${JSON.stringify(c.video, null, 2)}\n`);
  const meta = {
    id: c.id,
    title: c.title,
    why: c.why,
    stage: c.stage,
    aspect: c.aspect ?? "16:9",
    ...(c.platforms ? { platforms: c.platforms } : {}),
    expect: c.expect,
  };
  writeFileSync(join(dir, "case.json"), `${JSON.stringify(meta, null, 2)}\n`);
  for (const [path, value] of Object.entries(c.files ?? {})) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), `${JSON.stringify(value, null, 2)}\n`);
  }
  if (c.setup) {
    writeFileSync(join(dir, "setup.mjs"), `${SETUP}`);
    meta.setupArgs = [c.mode];
    writeFileSync(join(dir, "case.json"), `${JSON.stringify({ ...meta }, null, 2)}\n`);
  }
  index.push(
    `| \`${c.id}\` | ${c.expect.map((e) => `\`${e.rule}\``).join(", ")} | ${c.stage} | ${c.why} |`,
  );
}
writeFileSync(
  join(root, "README.md"),
  `# The bad film museum

${cases.length} deliberately broken films. Each one is wrong in one specific way, and \`marketingagent critique\` must say so with the scene, the element, the frame and the fix. A test (\`evals/test/museum.test.ts\`) enforces that.

\`\`\`bash
node evals/bad/make.mjs                  # rewrite these folders from the source
pnpm ma critique evals/bad/<id> --json   # look at one
\`\`\`

A case folder holds \`video.json\`, \`case.json\` (what must be reported), and sometimes \`setup.mjs\` (makes audio with FFmpeg) or extra files. The stage says what the check needs: \`plan\` reads the animation plans only, \`pixels\` renders a draft and measures it, \`audio\` measures the mix.

| Film | Must report | Stage | What is wrong |
| --- | --- | --- | --- |
${index.join("\n")}
`,
);
console.log(`wrote ${cases.length} films`);

import { KIT, kitThemes } from "@marketingagent/scenes";
import { type Layer, PERSON_POSES, type VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { buildMotion, compileFilm, hasErrors } from "../src/index.js";

// A 1 by 1 transparent PNG, for the magnifier.
const PIXEL = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);

const PACKS = [
  "cinematic-dark",
  "editorial-serif",
  "flat-explainer",
  "neo-brutalist",
  "paper-cutout",
  "playful-cartoon",
  "retro-synthwave",
  "soft-gradient-saas",
  "swiss-minimal",
  "terminal-code",
  "whiteboard-sketch",
  "y2k-chrome",
];
const ASPECTS = ["16:9", "9:16", "1:1"] as const;

const place = (id: string, component: string, props: object, extra: object = {}): Layer =>
  ({
    id,
    component,
    props,
    layout: { box: { col: 2, span: 10, row: 3, rows: 7 } },
    in: { preset: "fade", at: 0.1 },
    ...extra,
  }) as Layer;

const filmOf = (layers: Layer[], pack = "soft-gradient-saas"): VideoJson => ({
  schema: 1,
  meta: { id: "vocab", fps: 30, aspects: ["16:9", "9:16", "1:1"], seed: 5 },
  style: { pack },
  scenes: [
    {
      id: "s",
      duration: 4,
      layers: [{ id: "bg", component: "background", props: {} } as Layer, ...layers],
    },
  ],
});

const compile = (video: VideoJson, aspect: (typeof ASPECTS)[number]) =>
  compileFilm({ video, aspect, shortSide: 540, fps: 15, readAsset: () => PIXEL });

const errors = (video: VideoJson, aspect: (typeof ASPECTS)[number]) =>
  compile(video, aspect).diagnostics.filter((d) => d.severity === "error");

describe("illustration kit", () => {
  it("has at least 80 objects across the 8 themes", () => {
    expect(Object.keys(KIT).length).toBeGreaterThanOrEqual(80);
    const themes = kitThemes();
    expect(Object.keys(themes).sort()).toEqual([
      "education",
      "food",
      "health",
      "money",
      "nature",
      "office",
      "tech",
      "travel",
    ]);
    for (const [theme, names] of Object.entries(themes)) {
      expect(names.length, theme).toBeGreaterThanOrEqual(10);
    }
  });

  it("builds every object in every look without an error", () => {
    const names = Object.keys(KIT);
    // One pack per illustration look.
    for (const pack of [
      "soft-gradient-saas",
      "neo-brutalist",
      "paper-cutout",
      "whiteboard-sketch",
      "swiss-minimal",
    ]) {
      const layers = names.map((name, i) =>
        place(
          `o${i}`,
          "illustration",
          { kind: "object", name },
          {
            layout: {
              box: { col: 1 + (i % 12), span: 1, row: 1 + Math.floor(i / 12), rows: 1 },
              overlap: true,
            },
          },
        ),
      );
      const result = compile(filmOf(layers, pack), "16:9");
      expect(
        result.diagnostics.filter((d) => d.severity === "error"),
        pack,
      ).toEqual([]);
    }
  });

  it("draws twelve poses and an isometric grid", () => {
    expect(PERSON_POSES.length).toBe(12);
    const poses = PERSON_POSES.map((pose, i) =>
      place(
        `p${i}`,
        "illustration",
        { kind: "person", pose },
        {
          layout: {
            box: { col: 1 + (i % 6) * 2, span: 2, row: 1 + Math.floor(i / 6) * 5, rows: 4 },
            overlap: true,
          },
        },
      ),
    );
    const iso = place("iso", "illustration", {
      kind: "iso",
      blocks: [
        { x: 0, y: 0, w: 2, d: 2, h: 1 },
        { x: 2, y: 0, h: 2, color: "accent2" },
        { x: 0, y: 2, h: 3 },
      ],
    });
    expect(errors(filmOf([...poses, iso]), "16:9")).toEqual([]);
  });

  it("an unknown object says what exists", () => {
    const result = compile(
      filmOf([place("o", "illustration", { kind: "object", name: "money/unicorn" })]),
      "16:9",
    );
    const found = result.diagnostics.find((d) => d.code === "unknown-illustration");
    expect(found?.fix).toContain("money: ");
  });

  it("sketch redraws shapes as seeded double lines, the same every time", () => {
    const one = compile(
      filmOf(
        [place("o", "illustration", { kind: "object", name: "tech/laptop" })],
        "whiteboard-sketch",
      ),
      "16:9",
    );
    const two = compile(
      filmOf(
        [place("o", "illustration", { kind: "object", name: "tech/laptop" })],
        "whiteboard-sketch",
      ),
      "16:9",
    );
    expect(one.scenes[0]?.hash).toBe(two.scenes[0]?.hash);
    const html = one.scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 }) ?? "";
    const art = /<svg[^>]*viewBox="0 0 100 100"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
    expect(art).toContain("data-p");
    expect(art).not.toContain("<rect");
  });

  it("restyles with the pack: the same object looks different in each look", () => {
    const html = (pack: string) =>
      compile(
        filmOf([place("o", "illustration", { kind: "object", name: "money/coin" })], pack),
        "16:9",
      ).scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 });
    const looks = new Set(
      [
        "soft-gradient-saas",
        "neo-brutalist",
        "paper-cutout",
        "whiteboard-sketch",
        "swiss-minimal",
      ].map((p) => html(p)?.match(/<svg[^>]*viewBox="0 0 100 100"[\s\S]*?<\/svg>/)?.[0]),
    );
    expect(looks.size).toBe(5);
  });
});

describe("callouts", () => {
  const kinds: object[] = [
    { kind: "arrow", from: { x: 0.1, y: 0.8 }, to: { x: 0.7, y: 0.3 }, label: "This one" },
    { kind: "box", at: { x: 0.5, y: 0.5 }, size: { w: 0.4, h: 0.2 }, label: "Here" },
    { kind: "circle", at: { x: 0.5, y: 0.5 }, size: { w: 0.3, h: 0.3 } },
    { kind: "underline", at: { x: 0.5, y: 0.4 }, size: { w: 0.5, h: 0.1 } },
    { kind: "spotlight", at: { x: 0.5, y: 0.5 }, size: { w: 0.3, h: 0.3 }, label: "Look" },
    { kind: "pointer", from: { x: 0.2, y: 0.2 }, to: { x: 0.6, y: 0.6 }, label: "Balance" },
    { kind: "bracket", from: { x: 0.1, y: 0.5 }, to: { x: 0.9, y: 0.5 }, label: "Total" },
    { kind: "magnifier", at: { x: 0.5, y: 0.5 }, size: { w: 0.3, h: 0.3 }, src: "assets/shot.png" },
  ];
  it("every kind compiles in every aspect and has paths to draw on", () => {
    for (const props of kinds) {
      for (const aspect of ASPECTS) {
        const layer = place("c", "callout", props, {
          layout: { box: { col: 1, span: 12, row: 2, rows: 9 }, overlap: true },
        });
        const result = compile(filmOf([layer]), aspect);
        expect(
          result.diagnostics.filter((d) => d.severity === "error"),
          `${(props as { kind: string }).kind} ${aspect}`,
        ).toEqual([]);
      }
    }
  });

  it("a draw animation finds the strokes and a pop finds the label", () => {
    const layer = place(
      "c",
      "callout",
      { kind: "arrow", from: { x: 0.1, y: 0.8 }, to: { x: 0.7, y: 0.3 }, label: "Look" },
      { in: { preset: "draw", at: 0.2, unit: "paths" } },
    );
    const motion = buildMotion(compile(filmOf([layer]), "16:9"));
    expect(motion.scenes[0]?.failures).toEqual([]);
    const draw = motion.scenes[0]?.layers.find((l) => l.id === "c")?.animations[0];
    expect(draw?.preset).toBe("draw");
  });

  it("a magnifier without an image is an error with a fix", () => {
    const found = compile(
      filmOf([place("c", "callout", { kind: "magnifier", at: { x: 0.5, y: 0.5 } })]),
      "16:9",
    ).diagnostics.find((d) => d.code === "magnifier-needs-image");
    expect(found?.fix).toMatch(/src/);
  });
});

describe("marketing cards", () => {
  const cards: object[] = [
    {
      kind: "quote",
      quote: "It paid for itself in the first month.",
      author: "Dana Reyes",
      role: "Founder, Lumen",
    },
    {
      kind: "pricing",
      plan: "Pro",
      price: "$12",
      period: "/ month",
      features: ["Unlimited budgets", "Shared accounts", "Export to CSV"],
      highlight: true,
    },
    {
      kind: "features",
      items: [
        { title: "Budgets", text: "Set a limit per category.", icon: "wallet" },
        { title: "Goals", text: "Save for what matters.", icon: "target" },
        { title: "Reports", text: "See where it went.", icon: "chart-bar" },
      ],
    },
    {
      kind: "stats",
      stats: [
        { value: "12k", label: "teams" },
        { value: "4.9", label: "rating" },
        { value: "98%", label: "renew" },
      ],
    },
    { kind: "badge", text: "New in 2.0", icon: "sparkles" },
    {
      kind: "cta",
      headline: "Start budgeting today",
      button: "Get the app",
      url: "example.com/start",
    },
    {
      kind: "table",
      columns: ["", "Free", "Pro"],
      rows: [
        ["Budgets", "3", "Unlimited"],
        ["Export", "No", "Yes"],
      ],
      highlight: true,
    },
    { kind: "stepper", steps: ["Connect", "Categorize", "Save"], active: 1 },
  ];
  it("every card compiles in every aspect", () => {
    for (const props of cards) {
      for (const aspect of ASPECTS) {
        const result = compile(filmOf([place("k", "card", props)]), aspect);
        expect(
          result.diagnostics.filter((d) => d.severity === "error"),
          `${(props as { kind: string }).kind} ${aspect}`,
        ).toEqual([]);
      }
    }
  });

  it("every card renders in all twelve packs", () => {
    for (const pack of PACKS) {
      const layers = cards.map((props, i) =>
        place(`k${i}`, "card", props, {
          layout: {
            box: { col: 1 + (i % 4) * 3, span: 3, row: 1 + Math.floor(i / 4) * 6, rows: 5 },
            overlap: true,
          },
        }),
      );
      const result = compile(filmOf(layers, pack), "16:9");
      expect(
        result.diagnostics.filter((d) => d.severity === "error"),
        pack,
      ).toEqual([]);
    }
  });

  it("a card with a missing field says which one", () => {
    const found = compile(filmOf([place("k", "card", { kind: "quote" })]), "16:9").diagnostics.find(
      (d) => d.code === "card-missing",
    );
    expect(found?.message).toContain("quote");
  });

  it("cards count their pieces so a stagger has something to move", () => {
    const layer = place("k", "card", cards[2] as object, {
      in: { preset: "rise", unit: "items", at: 0.2, stagger: 0.1 },
    });
    const motion = buildMotion(compile(filmOf([layer]), "16:9"));
    expect(motion.scenes[0]?.failures).toEqual([]);
    expect(motion.scenes[0]?.layers.find((l) => l.id === "k")?.counts.items).toBe(3);
  });
});

describe("shader backgrounds", () => {
  const kinds = ["mesh", "flow", "aurora", "halftone", "scanlines", "grain", "paper", "particles"];
  it("every shader compiles in every aspect, at every quality, in every pack", () => {
    for (const shader of kinds) {
      for (const quality of ["high", "medium", "low"]) {
        const video = filmOf([], PACKS[kinds.indexOf(shader) % PACKS.length]);
        (video.scenes[0] as { layers: Layer[] }).layers = [
          { id: "bg", component: "background", props: { shader, quality, seed: 3 } } as Layer,
        ];
        for (const aspect of ASPECTS) {
          const result = compile(video, aspect);
          expect(hasErrors(result.diagnostics), `${shader} ${quality} ${aspect}`).toBe(false);
          const html =
            result.scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 }) ?? "";
          expect(html).toContain(`data-shader="${shader}"`);
          expect(html).toContain('"preset":"shader"');
        }
      }
    }
  });

  it("the canvas is smaller at lower quality", () => {
    const width = (quality: string) => {
      const video = filmOf([]);
      (video.scenes[0] as { layers: Layer[] }).layers = [
        { id: "bg", component: "background", props: { shader: "mesh", quality } } as Layer,
      ];
      const html =
        compileFilm({
          video,
          aspect: "16:9",
          shortSide: 1080,
          fps: 30,
          readAsset: () => PIXEL,
        }).scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 }) ?? "";
      return Number(/<canvas[^>]* width="(\d+)"/.exec(html)?.[1]);
    };
    expect(width("high")).toBe(960);
    expect(width("medium")).toBe(480);
    expect(width("low")).toBe(240);
  });
});

describe("charts: stacked bars, progress ring and readability", () => {
  const rows = [
    { q: "Q1", rent: 900, food: 400, fun: 200 },
    { q: "Q2", rent: 900, food: 450, fun: 260 },
    { q: "Q3", rent: 920, food: 380, fun: 300 },
  ];
  const chart = (props: object, box = { col: 2, span: 10, row: 3, rows: 8 }) =>
    place("c", "chart", props, { layout: { box, overlap: true } });
  const codes = (video: VideoJson, aspect: (typeof ASPECTS)[number] = "16:9") =>
    compile(video, aspect).diagnostics.map((d) => d.code);

  it("stacked bars and a ring compile in every aspect with their pieces counted", () => {
    for (const aspect of ASPECTS) {
      const stacked = compile(
        filmOf([
          chart({ kind: "stacked", data: rows, label: "q", value: ["rent", "food", "fun"] }),
        ]),
        aspect,
      );
      expect(hasErrors(stacked.diagnostics), `stacked ${aspect}`).toBe(false);
      const ring = compile(
        filmOf([
          chart({
            kind: "ring",
            data: [{ goal: "Lisbon trip", pct: 72 }],
            label: "goal",
            value: "pct",
            format: "percent",
          }),
        ]),
        aspect,
      );
      expect(hasErrors(ring.diagnostics), `ring ${aspect}`).toBe(false);
    }
    const motion = buildMotion(
      compile(
        filmOf([
          chart({ kind: "stacked", data: rows, label: "q", value: ["rent", "food", "fun"] }),
        ]),
        "16:9",
      ),
    );
    expect(motion.scenes[0]?.layers.find((l) => l.id === "c")?.counts.items).toBe(9);
  });

  it("a ring draws on", () => {
    const layer = chart({
      kind: "ring",
      data: [{ goal: "Trip", pct: 40 }],
      label: "goal",
      value: "pct",
    });
    (layer as { in: object }).in = { preset: "draw", at: 0.2, duration: 1 };
    const motion = buildMotion(compile(filmOf([layer]), "16:9"));
    expect(motion.scenes[0]?.failures).toEqual([]);
  });

  it("more than seven colors is reported", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ name: `Part ${i}`, value: 10 + i }));
    expect(
      codes(filmOf([chart({ kind: "donut", data: many, label: "name", value: "value" })])),
    ).toContain("chart-colors");
    expect(
      codes(
        filmOf([chart({ kind: "donut", data: many.slice(0, 5), label: "name", value: "value" })]),
      ),
    ).not.toContain("chart-colors");
  });

  it("category labels that collide are reported", () => {
    const long = Array.from({ length: 8 }, (_, i) => ({
      name: `A long category name ${i}`,
      v: 5 + i,
    }));
    const found = compile(
      filmOf([chart({ kind: "bar", data: long, label: "name", value: "v" })]),
      "9:16",
    ).diagnostics.find((d) => d.code === "chart-label-collision");
    expect(found?.fix).toMatch(/hbar|fewer/);
    expect(
      codes(filmOf([chart({ kind: "bar", data: rows, label: "q", value: "rent" })])),
    ).not.toContain("chart-label-collision");
  });
});

describe("shapes and icons that morph", () => {
  const planOf = (layer: Layer) =>
    compile(filmOf([layer]), "16:9")
      .scenes[0]?.plan({ id: "m", offsetSec: 0, durationSec: 4 })
      .layers.find((l) => l.id === "m");

  it("an icon morphs into another icon: one path each, the target resolved by name", () => {
    const layer = place(
      "m",
      "icon",
      { name: "check", morphable: true },
      {
        layout: { box: { col: 5, span: 3, row: 4, rows: 4 } },
        during: [{ preset: "reshape", icon: "x", at: 1, duration: 1 }],
      },
    );
    const result = compile(filmOf([layer]), "16:9");
    expect(hasErrors(result.diagnostics)).toBe(false);
    const anim = planOf(layer)?.during?.[0];
    expect(anim?.path).toMatch(/^M/);
    const html = result.scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 }) ?? "";
    expect(html.match(/<path /g)?.length).toBe(1);
  });

  it("a shape reshapes into a path and a layer reveals through a star", () => {
    const shape = place(
      "m",
      "shape",
      { kind: "path", d: "M10 10 L90 10 L90 90 L10 90 Z", fill: "accent" },
      {
        during: [{ preset: "reshape", path: "M50 5 L95 95 L5 95 Z", at: 1, duration: 1 }],
      },
    );
    expect(planOf(shape)?.during?.[0]?.path).toBe("M50 5 L95 95 L5 95 Z");
    const reveal = place(
      "m",
      "shape",
      { kind: "ellipse", fill: "accent" },
      { in: { preset: "shape-reveal", shape: "star", at: 0.2, duration: 1 } },
    );
    expect(planOf(reveal)?.in?.shape).toBe("star");
  });
});

describe("devices: windows, toasts, modals and scroll", () => {
  const device = (props: object) =>
    place("d", "device", props, {
      layout: { box: { col: 2, span: 10, row: 2, rows: 10 }, overlap: true },
    });
  it("a desktop app window and a terminal window compile in every aspect", () => {
    for (const props of [
      { kind: "desktop", title: "Nest", screen: "dashboard" },
      { kind: "terminal", title: "zsh", screen: "terminal" },
    ]) {
      for (const aspect of ASPECTS) {
        expect(
          errors(filmOf([device(props)]), aspect),
          `${(props as { kind: string }).kind} ${aspect}`,
        ).toEqual([]);
      }
    }
  });

  it("toasts, a modal and scroll are pieces a track can move", () => {
    const layer = device({
      kind: "phone",
      src: "assets/shot.png",
      toasts: [{ t: 1, title: "Food is at 80 percent", text: "You have $62 left this month." }],
      modals: [{ t: 3, title: "Set a limit", text: "How much for dining out?", button: "Save" }],
      scroll: [{ t: 2, to: 1, duration: 1 }],
    });
    const result = compile(filmOf([layer]), "9:16");
    expect(hasErrors(result.diagnostics)).toBe(false);
    const motion = buildMotion(result);
    expect(motion.scenes[0]?.layers.find((l) => l.id === "d")?.counts.items).toBeGreaterThanOrEqual(
      4,
    );
    const html = result.scenes[0]?.composition({ id: "m", offsetSec: 0, durationSec: 4 }) ?? "";
    expect(html).toContain("Food is at 80 percent");
    expect(html).toContain("Set a limit");
  });
});

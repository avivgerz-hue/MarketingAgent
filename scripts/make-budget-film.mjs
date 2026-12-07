#!/usr/bin/env node
/**
 * Writes the two M7 launch films for the fictional budgeting app "Nest": a 16:9 film in Soft
 * Gradient SaaS and a 9:16 film in Playful Cartoon. Same story, same keys, different motion.
 *   node scripts/make-budget-film.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const films = [
  {
    dir: "budget-launch-saas",
    pack: "soft-gradient-saas",
    aspect: "16:9",
    shader: { shader: "mesh", seed: 5, quality: "medium", intensity: 0.5 },
  },
  {
    dir: "budget-launch-cartoon",
    pack: "playful-cartoon",
    aspect: "9:16",
    shader: { shader: "particles", seed: 9, quality: "medium", intensity: 0.8 },
  },
];

function film({ pack, aspect, shader }) {
  const wide = aspect === "16:9";
  const box = (w, t) => ({ box: wide ? w : t, overlap: true });
  const bg = (extra = {}) => ({ id: "bg", component: "background", props: extra });
  const T = 0.8; // every cut into the next scene is an 0.8 second transition
  const scenes = [];

  scenes.push({
    id: "hook",
    duration: 4.4,
    name: "Where did it all go",
    layers: [
      bg(shader),
      {
        id: "blob",
        component: "shape",
        props: { kind: "blob", fill: "accent2", seed: 3, opacity: 0.9 },
        layout: box({ col: 8, span: 5, row: 2, rows: 8 }, { col: 3, span: 8, row: 8, rows: 4 }),
        depth: -0.5,
        in: { preset: "pop", at: 0.3, duration: 1.1 },
        during: [{ preset: "liquid", at: 1.2, duration: 3.5, amplitude: 14 }],
      },
      {
        id: "line",
        component: "title",
        focus: true,
        props: {
          text: "Where did it **all** go?",
          role: "display",
          fit: "shrink",
          align: wide ? "left" : "center",
        },
        layout: wide
          ? { box: { col: 1, span: 8, row: 3, rows: 6 }, valign: "center" }
          : { box: { col: 1, span: 12, row: 3, rows: 5 }, valign: "center" },
        in: { preset: "auto" },
      },
    ],
    transitionOut: { type: "auto", duration: T },
  });

  scenes.push({
    id: "problem",
    duration: 6.6,
    name: "The problem",
    layers: [
      bg(shader),
      {
        id: "amount",
        component: "title",
        focus: true,
        props: { text: "{n}", role: "display", fit: "shrink", align: "center" },
        layout: wide
          ? { box: { col: 1, span: 8, row: 3, rows: 4 }, valign: "center", align: "center" }
          : { box: { col: 1, span: 12, row: 3, rows: 3 }, valign: "center", align: "center" },
        in: {
          preset: "count",
          at: 0.3,
          duration: 1.8,
          count: { from: 0, to: 3412, prefix: "$", separator: true },
        },
        during: [{ preset: "bump", at: 3.6, scale: 1.07 }],
      },
      {
        id: "says",
        component: "text",
        props: {
          text: "gone last month. On what?",
          role: "headline",
          fit: "shrink",
          align: "center",
          maxLines: 3,
        },
        layout: wide
          ? { box: { col: 1, span: 8, row: 7, rows: 3 }, valign: "start" }
          : { box: { col: 1, span: 12, row: 6, rows: 3 }, valign: "start" },
        in: { preset: "auto" },
      },
      {
        id: "wallet",
        component: "illustration",
        props: { kind: "object", name: "money/wallet" },
        layout: wide
          ? { box: { col: 9, span: 4, row: 3, rows: 7 }, overlap: true }
          : { box: { col: 3, span: 8, row: 9, rows: 4 }, overlap: true },
        depth: 0.3,
        in: { preset: "slide", at: 0.6, duration: 0.9 },
        out: { preset: "pop", duration: 0.4 },
      },
    ],
    transitionOut: { type: "auto", duration: T },
  });

  // Three scenes, one object: the keyed panel and the keyed title travel through all three.
  scenes.push({
    id: "meet",
    duration: 6.4,
    name: "Meet Nest",
    camera: { moves: [{ at: 0, duration: 1, to: { zoom: 1 } }] },
    layers: [
      bg(shader),
      {
        id: "panel",
        key: "panel",
        component: "shape",
        props: { kind: "rect", fill: "accent", radius: 0.5 },
        layout: wide
          ? { box: { col: 2, span: 3, row: 4, rows: 4 }, overlap: true }
          : { box: { col: 3, span: 8, row: 4, rows: 3 }, overlap: true },
        in: { preset: "pop", at: 0.2, duration: 0.9 },
      },
      {
        id: "name",
        key: "name",
        component: "title",
        props: {
          text: "Meet Nest.",
          role: "headline",
          fit: "shrink",
          align: wide ? "left" : "center",
        },
        layout: wide
          ? { box: { col: 6, span: 6, row: 5, rows: 2 }, valign: "center" }
          : { box: { col: 1, span: 12, row: 8, rows: 2 }, valign: "center" },
        in: { preset: "auto", at: 0.8 },
      },
      {
        id: "tag",
        component: "text",
        props: {
          text: "Budgeting that notices before you do.",
          role: "body",
          fit: "shrink",
          align: wide ? "left" : "center",
          maxLines: 2,
        },
        layout: wide
          ? { box: { col: 6, span: 6, row: 7, rows: 2 }, valign: "start" }
          : { box: { col: 2, span: 10, row: 10, rows: 2 }, valign: "start" },
        in: { preset: "auto", at: 1.6 },
      },
    ],
    transitionOut: { type: "magic-move", duration: 0.9 },
  });

  scenes.push({
    id: "budgets",
    duration: 9,
    name: "Budgets",
    camera: { moves: [{ at: 0, duration: 1, to: { zoom: 1 } }] },
    layers: [
      bg(shader),
      {
        id: "panel",
        key: "panel",
        component: "shape",
        props: { kind: "rect", fill: "surface", radius: 0.08 },
        layout: wide
          ? { box: { col: 6, span: 7, row: 2, rows: 10 }, overlap: true }
          : { box: { col: 1, span: 12, row: 5, rows: 7 }, overlap: true },
      },
      {
        id: "name",
        key: "name",
        component: "title",
        props: { text: "Meet Nest.", role: "headline", fit: "shrink", align: "left" },
        layout: wide
          ? { box: { col: 1, span: 4, row: 2, rows: 2 }, valign: "center" }
          : { box: { col: 1, span: 12, row: 1, rows: 2 }, valign: "center" },
      },
      {
        id: "pitch",
        component: "text",
        props: { text: "A limit for every category.", role: "body", fit: "shrink", maxLines: 4 },
        layout: wide
          ? { box: { col: 1, span: 4, row: 4, rows: 4 }, valign: "start" }
          : { box: { col: 1, span: 12, row: 3, rows: 2 }, valign: "start" },
        in: { preset: "auto", at: 1.2 },
      },
      {
        id: "chart",
        component: "chart",
        props: {
          kind: "donut",
          data: [
            { name: "Rent", value: 46 },
            { name: "Food", value: 21 },
            { name: "Fun", value: 11 },
            { name: "Saved", value: 22 },
          ],
          label: "name",
          value: "value",
          title: "March",
        },
        layout: wide
          ? { box: { col: 7, span: 5, row: 3, rows: 6 }, overlap: true }
          : { box: { col: 2, span: 10, row: 6, rows: 4 }, overlap: true },
        in: { preset: "fade", at: 1.6, duration: 0.8 },
      },
      {
        id: "point",
        component: "callout",
        props: {
          kind: "arrow",
          from: wide ? { x: 0.58, y: 0.8 } : { x: 0.55, y: 0.84 },
          to: wide ? { x: 0.36, y: 0.52 } : { x: 0.3, y: 0.5 },
          curve: 0.3,
          label: "Food: 80 percent used",
        },
        layout: wide
          ? { box: { col: 6, span: 7, row: 2, rows: 10 }, overlap: true }
          : { box: { col: 1, span: 12, row: 5, rows: 7 }, overlap: true },
        in: { preset: "draw", at: 3.4, duration: 1 },
      },
    ],
    transitionOut: { type: "magic-move", duration: 0.9 },
  });

  scenes.push({
    id: "goals",
    duration: 6.4,
    name: "Goals",
    camera: { moves: [{ at: 0, duration: 1, to: { zoom: 1 } }] },
    layers: [
      bg(shader),
      {
        id: "panel",
        key: "panel",
        component: "shape",
        props: { kind: "rect", fill: "accent2", radius: 0.5 },
        layout: wide
          ? { box: { col: 2, span: 10, row: 8, rows: 2 }, overlap: true }
          : { box: { col: 1, span: 12, row: 8, rows: 2 }, overlap: true },
      },
      {
        id: "name",
        key: "name",
        component: "title",
        props: { text: "Meet Nest.", role: "headline", fit: "shrink", align: "left" },
        layout: wide
          ? { box: { col: 2, span: 6, row: 2, rows: 2 }, valign: "center" }
          : { box: { col: 1, span: 12, row: 2, rows: 2 }, valign: "center" },
      },
      {
        id: "goal",
        component: "title",
        focus: true,
        props: { text: "Save for what matters.", role: "display", fit: "shrink", maxLines: 3 },
        layout: wide
          ? { box: { col: 2, span: 10, row: 4, rows: 4 }, valign: "center" }
          : { box: { col: 1, span: 12, row: 4, rows: 4 }, valign: "center" },
        in: { preset: "auto", at: 0.8 },
      },
      {
        id: "plane",
        component: "illustration",
        props: { kind: "object", name: "travel/plane" },
        layout: wide
          ? { box: { col: 10, span: 3, row: 4, rows: 4 }, overlap: true }
          : { box: { col: 8, span: 5, row: 10, rows: 3 }, overlap: true },
        depth: 0.4,
        in: { preset: "slide", at: 2, duration: 1, direction: "right" },
      },
      {
        id: "bar-label",
        component: "text",
        props: { text: "Lisbon trip: 72 percent", role: "label", fit: "shrink", maxLines: 1 },
        layout: wide
          ? { box: { col: 2, span: 6, row: 10, rows: 1 } }
          : { box: { col: 1, span: 8, row: 10, rows: 1 } },
        in: { preset: "auto", at: 2.4 },
      },
    ],
    transitionOut: { type: wide ? "auto" : "shape-morph", duration: T },
  });

  scenes.push({
    id: "proof",
    duration: 6.6,
    name: "Proof",
    layers: [
      bg(shader),
      {
        id: "stats",
        component: "card",
        props: {
          kind: "stats",
          stats: [
            { value: "12k", label: "households" },
            { value: "4.9", label: "app rating" },
            { value: "31%", label: "less overspending" },
          ],
        },
        layout: wide
          ? { box: { col: 1, span: 12, row: 4, rows: 4 }, overlap: true }
          : { box: { col: 1, span: 12, row: 3, rows: 7 }, overlap: true },
        in: { preset: "rise", unit: "items", at: 0.4, stagger: 0.25 },
      },
      {
        id: "steps",
        component: "card",
        props: { kind: "stepper", steps: ["Connect", "Set limits", "Relax"], active: 2 },
        layout: wide
          ? { box: { col: 2, span: 10, row: 9, rows: 3 }, overlap: true }
          : { box: { col: 1, span: 12, row: 10, rows: 3 }, overlap: true },
        in: { preset: "rise", unit: "items", at: 1.8, stagger: 0.25 },
      },
    ],
    transitionOut: { type: "auto", duration: T },
  });

  scenes.push({
    id: "price",
    duration: 7.8,
    name: "Pricing and people",
    layers: [
      bg(shader),
      {
        id: "person",
        component: "illustration",
        props: { kind: "person", pose: "celebrate" },
        layout: wide
          ? { box: { col: 1, span: 4, row: 2, rows: 10 }, overlap: true }
          : { box: { col: 3, span: 8, row: 2, rows: 4 }, overlap: true },
        in: { preset: "pop", at: 0.3, duration: 0.9 },
      },
      {
        id: "plan",
        component: "card",
        props: {
          kind: "pricing",
          plan: "Nest Plus",
          price: "$6",
          period: "/ month",
          features: ["Unlimited budgets", "Shared with your partner", "Goals and alerts"],
          highlight: true,
        },
        layout: wide
          ? { box: { col: 5, span: 5, row: 2, rows: 10 }, overlap: true }
          : { box: { col: 2, span: 10, row: 6, rows: 7 }, overlap: true },
        in: { preset: "slide", at: 0.8, duration: 0.9, direction: "up" },
      },
      {
        id: "badge",
        component: "card",
        props: { kind: "badge", text: "Free for 30 days", icon: "star" },
        layout: wide
          ? { box: { col: 10, span: 3, row: 5, rows: 1 }, overlap: true }
          : { box: { col: 3, span: 8, row: 5, rows: 1 }, overlap: true },
        in: { preset: "pop", at: 2.2, duration: 0.6 },
      },
    ],
    // zoom-through into the end card tripped a sub-frame count bug in the master encode (one frame
    // short), so the saas film dissolves on a luma matte instead.
    transitionOut: { type: wide ? "luma-dissolve" : "auto", duration: T },
  });

  scenes.push({
    id: "cta",
    duration: 5.6,
    name: "Call to action",
    layers: [
      bg(shader),
      {
        id: "cta",
        component: "card",
        props: {
          kind: "cta",
          headline: "Know where it goes.",
          button: "Get Nest free",
          url: "nest.example/start",
        },
        layout: wide
          ? { box: { col: 2, span: 10, row: 3, rows: 7 }, overlap: true }
          : { box: { col: 1, span: 12, row: 4, rows: 6 }, overlap: true },
        in: { preset: "rise", unit: "items", at: 0.5, stagger: 0.3 },
      },
    ],
  });
  return scenes;
}

for (const f of films) {
  const dir = join(root, "examples", f.dir);
  mkdirSync(dir, { recursive: true });
  const video = {
    schema: 1,
    meta: {
      id: f.dir,
      title: "Nest launch",
      fps: 30,
      aspects: [f.aspect],
      seed: 2026,
      genre: "product-launch",
    },
    style: { pack: f.pack },
    scenes: film(f),
  };
  writeFileSync(join(dir, "video.json"), `${JSON.stringify(video, null, 2)}\n`);
  console.log(`wrote ${join("examples", f.dir, "video.json")}`);
}

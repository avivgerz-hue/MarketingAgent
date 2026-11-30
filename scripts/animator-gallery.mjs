#!/usr/bin/env node
/**
 * Renders every kinetic typography animator on one line of text and writes a still strip per
 * animator, for skills/marketingagent/references/animation.md.
 *
 *   node scripts/animator-gallery.mjs <work-dir> [--pack <id>] [--only a,b] [--strips <out-dir>]
 *
 * The film is written to <work-dir>/video.json and rendered as a draft with the real CLI, so the
 * strips show what an agent would get. Each scene is 2.6 seconds long.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TEXT_ANIMATOR_LIST } from "@marketingagent/motion";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const dir = resolve(args[0] ?? "animator-gallery");
const pack = option("pack", "soft-gradient-saas");
const only = option("only")?.split(",");
const strips = option("strips");
const cli = join(root, "packages/cli/bin/marketingagent.mjs");
const SCENE = 2.6;
const SAMPLES = [0.1, 0.4, 0.7, 1.0, 1.4, 2.1];

const animators = TEXT_ANIMATOR_LIST.filter((a) => !only || only.includes(a.id));

const scene = (meta, index) => {
  const id = `s${String(index).padStart(2, "0")}-${meta.id}`;
  const base = {
    id: "line",
    component: "title",
    props: { text: "Make it move", role: "display", align: "center" },
    layout: { box: { col: 1, span: 12, row: 5, rows: 3 }, align: "center", valign: "center" },
  };
  const bg = { id: "bg", component: "background", props: {} };
  const animate = (extra = {}) => ({ preset: "animate", animator: meta.id, ...extra });
  let layer;
  if (meta.id === "counter-roll") {
    layer = {
      ...base,
      props: { text: "{n} users", role: "display", align: "center" },
      in: {
        preset: "animate",
        animator: meta.id,
        at: 0.2,
        count: { from: 0, to: 12400, separator: true },
      },
    };
  } else if (meta.id === "word-carousel") {
    layer = {
      id: "line",
      component: "list",
      props: {
        items: ["Make it move", "Make it sing", "Make it yours"],
        stack: true,
        role: "display",
      },
      layout: base.layout,
      in: { preset: "animate", animator: meta.id, at: 0.1, stagger: 0.8, duration: 0.5 },
    };
  } else if (meta.id === "type-on-path") {
    layer = {
      ...base,
      props: { text: "Make it move", role: "display", path: "M 6 70 Q 50 5 94 70" },
      in: animate({ at: 0.2 }),
    };
  } else if (meta.slots.includes("in")) {
    layer = { ...base, in: animate({ at: 0.2 }) };
  } else {
    layer = {
      ...base,
      in: { preset: "fade", at: 0, duration: 0.25 },
      during: [
        animate({
          at: 0.5,
          ...(meta.id === "scale-punch" ? { times: [0.6, 1.0, 1.4] } : { duration: 1.6 }),
        }),
      ],
    };
  }
  return { id, duration: SCENE, layers: [bg, layer] };
};

const video = {
  schema: 1,
  meta: { id: "animator-gallery", fps: 30, aspects: ["16:9"], seed: 7 },
  style: { pack },
  scenes: animators.map(scene),
};
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "video.json"), `${JSON.stringify(video, null, 2)}\n`);
mkdirSync(join(dir, "assets"), { recursive: true });

const run = (file, argv) => execFileSync(file, argv, { encoding: "utf8", maxBuffer: 1 << 28 });
const ma = (argv) => run("node", [cli, ...argv, "--json"]);

console.log(`Rendering ${animators.length} animators in ${pack}...`);
const check = JSON.parse(ma(["check", dir]));
void check;
ma(["render", dir, "--draft", "--aspect", "16:9"]);
const mp4 = join(dir, "renders/16x9/animator-gallery-draft.mp4");

if (strips) {
  mkdirSync(strips, { recursive: true });
  animators.forEach((meta, i) => {
    const start = i * SCENE;
    const times = SAMPLES.map((t) => (start + t).toFixed(3)).join(",");
    const out = join(dir, "frames", meta.id);
    mkdirSync(out, { recursive: true });
    const listed = JSON.parse(ma(["frames", mp4, "--at", times, "--out", out, "--width", "400"]));
    const files = listed.data.frames.map((f) => f.path ?? f.file ?? f);
    const inputs = files.flatMap((f) => ["-i", f]);
    run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      ...inputs,
      "-filter_complex",
      `hstack=inputs=${files.length}`,
      join(strips, `${meta.id}.png`),
    ]);
  });
  console.log(`Wrote ${animators.length} strips to ${strips}`);
}

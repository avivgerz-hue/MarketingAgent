import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { renderComponentsSheet } from "@marketingagent/project";
import { kitThemes, listStylePacks } from "@marketingagent/scenes";
import { COMPONENTS, ILLUSTRATION_THEMES, PERSON_POSES } from "@marketingagent/schema";
import {
  boolOption,
  type Command,
  type CommandResult,
  stringOption,
  UsageError,
} from "../types.js";
import { progressSink } from "./video.js";

/** What each component is, the kinds it comes in and where it is documented. */
const KINDS: Record<string, { summary: string; kinds?: string[] }> = {
  text: { summary: "A block of text in a type role." },
  title: { summary: "Display type, the biggest words in a scene." },
  list: { summary: "A list of items that can arrive one by one." },
  shape: {
    summary: "Rectangles, ellipses, lines, paths and liquid blobs.",
    kinds: ["rect", "ellipse", "line", "path", "blob"],
  },
  icon: { summary: "A Lucide icon that can draw on." },
  image: { summary: "A picture filling its box." },
  background: {
    summary: "The ground, and procedural shader backgrounds that run on the CPU.",
    kinds: [
      "pack",
      "solid",
      "duotone",
      "mesh",
      "flow",
      "aurora",
      "halftone",
      "scanlines",
      "grain",
      "paper",
      "particles",
    ],
  },
  device: {
    summary: "A phone, tablet, laptop or browser window with a screen.",
    kinds: ["phone", "tablet", "laptop", "browser"],
  },
  chart: {
    summary: "Animated bar, line, area, donut, bar race and map.",
    kinds: ["bar", "hbar", "line", "area", "donut", "race", "map"],
  },
  code: { summary: "Highlighted code, a terminal, a diff.", kinds: ["editor", "terminal"] },
  math: { summary: "A formula typeset with KaTeX." },
  diagram: {
    summary: "A flow, cycle, comparison, timeline or stack.",
    kinds: ["flow", "cycle", "comparison", "timeline", "stack"],
  },
  logo: {
    summary: "A logo reveal.",
    kinds: ["stroke", "assemble", "mask", "glitch", "turn", "particles"],
  },
  callout: {
    summary: "Arrows, boxes, circles, underlines, a spotlight, a pointer label, a magnifier.",
    kinds: ["arrow", "box", "circle", "underline", "spotlight", "pointer", "magnifier", "bracket"],
  },
  illustration: {
    summary:
      "A kit of 96 objects, 12 poses of geometric people and an isometric grid, restyled by the pack.",
    kinds: ["object", "person", "iso"],
  },
  card: {
    summary:
      "Marketing blocks: quote, pricing, features, stats, badge, call to action, table, stepper.",
    kinds: ["quote", "pricing", "features", "stats", "badge", "cta", "table", "stepper"],
  },
};

export const componentsCommand: Command = {
  name: "components",
  summary:
    "List every component and illustration object, or render a gallery sheet of them in a style pack.",
  usage: `${PRODUCT.cli} components [list] | components --sheet [--pack <id>] [--aspect 16:9|9:16|1:1] [--master] [--out <file.png>] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    sheet: {
      type: "boolean",
      description: "Render the gallery: every component drawn in the pack.",
    },
    pack: {
      type: "string",
      value: "<id>",
      description: "Style pack for the sheet. Default soft-gradient-saas.",
    },
    aspect: {
      type: "string",
      value: "<16:9|9:16|1:1>",
      description: "Shape of the pages. Default 16:9.",
    },
    master: { type: "boolean", description: "Render at 1080p instead of the 540p draft." },
    out: {
      type: "string",
      value: "<file.png>",
      description: "Where to write the sheet. Default renders/components-<pack>.png.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    if (boolOption(args, "sheet")) {
      const pack = stringOption(args, "pack") ?? "soft-gradient-saas";
      if (!listStylePacks().includes(pack)) {
        throw new UsageError(
          `There is no style pack "${pack}". Available: ${listStylePacks().join(", ")}.`,
        );
      }
      const aspect = stringOption(args, "aspect") ?? "16:9";
      if (aspect !== "16:9" && aspect !== "9:16" && aspect !== "1:1") {
        throw new UsageError(`--aspect must be 16:9, 9:16 or 1:1, got "${aspect}".`);
      }
      const out = resolve(io.cwd, stringOption(args, "out") ?? `renders/components-${pack}.png`);
      const sheet = await renderComponentsSheet(
        {
          engine: deps.engine,
          runner: deps.runner,
          onProgress: progressSink(io, boolOption(args, "json")),
        },
        { pack, aspect, output: out, mode: boolOption(args, "master") ? "master" : "draft" },
      );
      return {
        ok: true,
        data: { sheet },
        text: [sheet.output, ...sheet.tiles.map((t) => `  ${t.label}`)].join("\n"),
      };
    }
    const themes = kitThemes();
    const components = COMPONENTS.map((name) => ({ name, ...(KINDS[name] ?? { summary: "" }) }));
    const text = [
      ...components.map(
        (c) => `${c.name.padEnd(14)}${c.summary}${c.kinds ? ` [${c.kinds.join(", ")}]` : ""}`,
      ),
      "",
      "Illustration kit (use name: theme/object):",
      ...ILLUSTRATION_THEMES.map((t) => `  ${t.padEnd(10)}${(themes[t] ?? []).join(", ")}`),
      "",
      `People poses: ${PERSON_POSES.join(", ")}.`,
    ].join("\n");
    return { ok: true, data: { components, illustrations: themes, poses: PERSON_POSES }, text };
  },
};

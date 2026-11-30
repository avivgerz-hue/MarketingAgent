import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIT } from "@marketingagent/scenes";
import { type Aspect, type Layer, PERSON_POSES, type VideoJson } from "@marketingagent/schema";
import { renderSheet, type SheetOutput } from "./probe.js";
import { initProject, loadProject } from "./project.js";
import type { Services } from "./render.js";

/**
 * The gallery of every component, as one film of still pages: type and shapes, devices, charts,
 * marketing cards, callouts, every object of the illustration kit, the people and the isometric
 * grid, and the shader backgrounds. `components --sheet` renders it in a pack, so an agent sees what
 * exists and how the pack draws it before it builds anything.
 */

const PAGE_SECONDS = 10;
/** When a page is settled, in seconds into it. */
const SETTLED = 9;

const bg = (extra: object = {}): Layer =>
  ({ id: "bg", component: "background", props: extra }) as Layer;
const grid = (col: number, span: number, row: number, rows: number) => ({
  box: { col, span, row, rows },
  overlap: true,
});
const label = (text: string): Layer =>
  ({
    id: "page-title",
    component: "text",
    props: { text, role: "label", color: "muted" },
    layout: {
      frame: "full",
      box: { col: 1, span: 12, row: 1, rows: 1 },
      align: "start",
      overlap: true,
    },
    in: { preset: "fade", at: 0 },
  }) as Layer;

export interface ComponentPage {
  id: string;
  name: string;
  layers: Layer[];
}

export function componentPages(): ComponentPage[] {
  const at = (n: number) => ({ preset: "fade" as const, at: 0.1 + n * 0.05 });
  const pages: ComponentPage[] = [];

  pages.push({
    id: "type",
    name: "Type and shapes",
    layers: [
      bg(),
      label("Type roles, a list, shapes, icons"),
      {
        id: "d",
        component: "title",
        props: { text: "Display", role: "display", fit: "shrink" },
        layout: grid(1, 6, 2, 3),
        in: at(0),
      },
      {
        id: "h",
        component: "text",
        props: { text: "Headline role", role: "headline", fit: "shrink" },
        layout: grid(1, 6, 5, 2),
        in: at(1),
      },
      {
        id: "s",
        component: "text",
        props: { text: "Subhead role", role: "subhead", fit: "shrink" },
        layout: grid(1, 6, 7, 1),
        in: at(2),
      },
      {
        id: "b",
        component: "text",
        props: {
          text: "Body role for the longer sentences a scene needs.",
          role: "body",
          maxLines: 2,
        },
        layout: grid(1, 6, 8, 2),
        in: at(3),
      },
      {
        id: "l",
        component: "list",
        props: {
          items: ["One list item", "Another one", "A third"],
          marker: "dot",
          role: "caption",
        },
        layout: grid(1, 6, 10, 3),
        in: at(4),
      },
      {
        id: "r",
        component: "shape",
        props: { kind: "rect", fill: "accent" },
        layout: grid(8, 2, 2, 2),
        in: at(5),
      },
      {
        id: "e",
        component: "shape",
        props: { kind: "ellipse", fill: "accent2" },
        layout: grid(10, 2, 2, 2),
        in: at(6),
      },
      {
        id: "bl",
        component: "shape",
        props: { kind: "blob", fill: "accent", seed: 4 },
        layout: grid(8, 2, 5, 3),
        in: at(7),
      },
      {
        id: "ln",
        component: "shape",
        props: { kind: "line", stroke: "ink" },
        layout: grid(10, 3, 5, 1),
        in: at(8),
      },
      {
        id: "i1",
        component: "icon",
        props: { name: "credit-card" },
        layout: grid(8, 1, 9, 1),
        in: at(9),
      },
      {
        id: "i2",
        component: "icon",
        props: { name: "chart-bar" },
        layout: grid(9, 1, 9, 1),
        in: at(10),
      },
      {
        id: "i3",
        component: "icon",
        props: { name: "target" },
        layout: grid(10, 1, 9, 1),
        in: at(11),
      },
      {
        id: "i4",
        component: "icon",
        props: { name: "star" },
        layout: grid(11, 1, 9, 1),
        in: at(12),
      },
    ] as Layer[],
  });

  pages.push({
    id: "devices",
    name: "Devices",
    layers: [
      bg(),
      label("Phone with a toast, laptop, browser, desktop app, terminal"),
      {
        id: "ph",
        component: "device",
        props: {
          kind: "phone",
          screen: "chart",
          toasts: [
            { t: 0.2, title: "Food is at 80 percent", text: "$62 left this month.", hold: 8 },
          ],
        },
        layout: grid(1, 3, 2, 10),
        in: at(0),
      },
      {
        id: "lp",
        component: "device",
        props: { kind: "laptop", screen: "dashboard" },
        layout: grid(4, 5, 2, 5),
        in: at(1),
      },
      {
        id: "br",
        component: "device",
        props: { kind: "browser", screen: "list", url: "app.example.com" },
        layout: grid(4, 5, 7, 5),
        in: at(2),
      },
      {
        id: "ds",
        component: "device",
        props: { kind: "desktop", title: "Nest", screen: "list" },
        layout: grid(9, 4, 2, 5),
        in: at(3),
      },
      {
        id: "tm",
        component: "device",
        props: { kind: "terminal", title: "zsh", screen: "terminal" },
        layout: grid(9, 4, 7, 5),
        in: at(4),
      },
    ] as Layer[],
  });

  const rows = [
    { month: "Jan", spend: 1200, save: 400 },
    { month: "Feb", spend: 980, save: 520 },
    { month: "Mar", spend: 1100, save: 610 },
    { month: "Apr", spend: 860, save: 740 },
  ];
  pages.push({
    id: "data",
    name: "Charts",
    layers: [
      bg(),
      label("Bar, line, donut"),
      {
        id: "c1",
        component: "chart",
        props: { kind: "bar", data: rows, label: "month", value: "spend", title: "Spend" },
        layout: grid(1, 4, 2, 9),
        in: at(0),
      },
      {
        id: "c2",
        component: "chart",
        props: { kind: "line", data: rows, label: "month", value: "save", title: "Saved" },
        layout: grid(5, 4, 2, 9),
        in: at(1),
      },
      {
        id: "c3",
        component: "chart",
        props: {
          kind: "donut",
          data: [
            { name: "Rent", value: 48 },
            { name: "Food", value: 22 },
            { name: "Fun", value: 12 },
            { name: "Saved", value: 18 },
          ],
          label: "name",
          value: "value",
          title: "Where it goes",
        },
        layout: grid(9, 4, 2, 9),
        in: at(2),
      },
    ] as Layer[],
  });

  pages.push({
    id: "cards-a",
    name: "Marketing cards: quote, pricing, badge",
    layers: [
      bg(),
      label("Quote, pricing, badge. A quote is always the user's own."),
      {
        id: "q",
        component: "card",
        props: {
          kind: "quote",
          quote: "It paid for itself in the first month.",
          author: "Dana Reyes",
          role: "Founder, Lumen",
        },
        layout: grid(1, 5, 2, 8),
        in: at(0),
      },
      {
        id: "p1",
        component: "card",
        props: {
          kind: "pricing",
          plan: "Starter",
          price: "$0",
          period: "/ month",
          features: ["3 budgets", "One account"],
        },
        layout: grid(6, 3, 2, 9),
        in: at(1),
      },
      {
        id: "p2",
        component: "card",
        props: {
          kind: "pricing",
          plan: "Pro",
          price: "$12",
          period: "/ month",
          features: ["Unlimited budgets", "Shared accounts", "CSV export"],
          highlight: true,
        },
        layout: grid(9, 4, 2, 9),
        in: at(2),
      },
      {
        id: "bd",
        component: "card",
        props: { kind: "badge", text: "New in 2.0", icon: "star" },
        layout: grid(1, 4, 11, 1),
        in: at(3),
      },
    ] as Layer[],
  });

  pages.push({
    id: "cards-b",
    name: "Marketing cards: features, stats, table",
    layers: [
      bg(),
      label("Feature grid, stat row, comparison table"),
      {
        id: "f",
        component: "card",
        props: {
          kind: "features",
          items: [
            { title: "Budgets", text: "A limit per category.", icon: "credit-card" },
            { title: "Goals", text: "Save for what matters.", icon: "target" },
            { title: "Reports", text: "See where it went.", icon: "chart-bar" },
          ],
        },
        layout: grid(1, 12, 2, 4),
        in: at(0),
      },
      {
        id: "st",
        component: "card",
        props: {
          kind: "stats",
          stats: [
            { value: "12k", label: "teams" },
            { value: "4.9", label: "app rating" },
            { value: "98%", label: "renew" },
          ],
        },
        layout: grid(1, 12, 7, 2),
        in: at(1),
      },
      {
        id: "tb",
        component: "card",
        props: {
          kind: "table",
          columns: ["", "Free", "Pro"],
          rows: [
            ["Budgets", "3", "Unlimited"],
            ["Shared", "No", "Yes"],
            ["Export", "No", "Yes"],
          ],
          highlight: true,
        },
        layout: grid(3, 8, 10, 3),
        in: at(2),
      },
    ] as Layer[],
  });

  pages.push({
    id: "cards-c",
    name: "Marketing cards: call to action, stepper",
    layers: [
      bg(),
      label("Call to action with URL, stepper"),
      {
        id: "cta",
        component: "card",
        props: {
          kind: "cta",
          headline: "Start budgeting today",
          button: "Get the app",
          url: "example.com/start",
        },
        layout: grid(2, 10, 2, 5),
        in: at(0),
      },
      {
        id: "sp",
        component: "card",
        props: { kind: "stepper", steps: ["Connect", "Categorize", "Save"], active: 1 },
        layout: grid(2, 10, 8, 3),
        in: at(1),
      },
    ] as Layer[],
  });

  pages.push({
    id: "callouts",
    name: "Callouts",
    layers: [
      bg(),
      label("Arrow, box, circle, underline, pointer, bracket, spotlight"),
      {
        id: "panel",
        component: "shape",
        props: { kind: "rect", fill: "surface", radius: 0.06 },
        layout: grid(1, 12, 2, 10),
        in: at(0),
      },
      {
        id: "t1",
        component: "text",
        props: { text: "Monthly balance", role: "headline", fit: "shrink" },
        layout: grid(2, 5, 3, 2),
        in: at(1),
      },
      {
        id: "t2",
        component: "text",
        props: { text: "$4,280", role: "display", fit: "shrink" },
        layout: grid(2, 5, 5, 3),
        in: at(1),
      },
      {
        id: "a",
        component: "callout",
        props: {
          kind: "arrow",
          from: { x: 0.85, y: 0.85 },
          to: { x: 0.55, y: 0.45 },
          curve: 0.35,
          label: "Up 12%",
        },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.4 },
      },
      {
        id: "c",
        component: "callout",
        props: { kind: "circle", at: { x: 0.3, y: 0.32 }, size: { w: 0.2, h: 0.14 } },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.5 },
      },
      {
        id: "u",
        component: "callout",
        props: { kind: "underline", at: { x: 0.28, y: 0.14 }, size: { w: 0.28, h: 0.04 } },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.6 },
      },
      {
        id: "bx",
        component: "callout",
        props: { kind: "box", at: { x: 0.8, y: 0.25 }, size: { w: 0.28, h: 0.2 }, label: "Goal" },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.7 },
      },
      {
        id: "pt",
        component: "callout",
        props: {
          kind: "pointer",
          from: { x: 0.12, y: 0.72 },
          to: { x: 0.3, y: 0.55 },
          label: "Spent less",
        },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.8 },
      },
      {
        id: "br",
        component: "callout",
        props: {
          kind: "bracket",
          from: { x: 0.45, y: 0.82 },
          to: { x: 0.95, y: 0.82 },
          label: "This quarter",
        },
        layout: grid(1, 12, 2, 10),
        in: { preset: "draw", at: 0.9 },
      },
    ] as Layer[],
  });

  const names = Object.keys(KIT);
  const perPage = 18;
  for (let page = 0; page * perPage < names.length; page += 1) {
    const slice = names.slice(page * perPage, (page + 1) * perPage);
    const first = slice[0]?.split("/")[0] ?? "";
    const last = slice[slice.length - 1]?.split("/")[0] ?? "";
    pages.push({
      id: `illustrations-${page + 1}`,
      name: `Illustration kit ${page + 1}`,
      layers: [
        bg(),
        label(`Illustration kit: ${first === last ? first : `${first} to ${last}`}`),
        ...slice.map(
          (name, i) =>
            ({
              id: `o${i}`,
              component: "illustration",
              props: { kind: "object", name },
              layout: {
                box: { col: 1 + (i % 6) * 2, span: 2, row: 2 + Math.floor(i / 6) * 3, rows: 2 },
                overlap: true,
              },
              in: at(i % 8),
            }) as Layer,
        ),
        ...slice.map(
          (name, i) =>
            ({
              id: `n${i}`,
              component: "text",
              props: { text: name.split("/")[1] ?? name, role: "caption", align: "center" },
              layout: {
                box: { col: 1 + (i % 6) * 2, span: 2, row: 4 + Math.floor(i / 6) * 3, rows: 1 },
                overlap: true,
              },
              in: at(i % 8),
            }) as Layer,
        ),
      ],
    });
  }

  pages.push({
    id: "people",
    name: "People and isometric grid",
    layers: [
      bg(),
      label("Twelve poses, and an isometric block builder"),
      ...PERSON_POSES.map(
        (pose, i) =>
          ({
            id: `p${i}`,
            component: "illustration",
            props: { kind: "person", pose },
            layout: {
              box: { col: 1 + (i % 6) * 2, span: 2, row: 2 + Math.floor(i / 6) * 3, rows: 3 },
              overlap: true,
            },
            in: at(i % 6),
          }) as Layer,
      ),
      {
        id: "iso",
        component: "illustration",
        props: {
          kind: "iso",
          blocks: [
            { x: 0, y: 0, w: 3, d: 3, h: 0.6 },
            { x: 0, y: 0, w: 1, d: 1, h: 2.4, color: "accent2" },
            { x: 1, y: 1, w: 1, d: 2, h: 1.4 },
            { x: 2, y: 0, w: 1, d: 1, h: 3.2, color: "ink" },
          ],
        },
        layout: grid(4, 4, 8, 5),
        in: at(7),
      } as Layer,
    ],
  });

  for (const shader of [
    "mesh",
    "flow",
    "aurora",
    "halftone",
    "scanlines",
    "grain",
    "paper",
    "particles",
  ]) {
    pages.push({
      id: `shader-${shader}`,
      name: `Shader: ${shader}`,
      layers: [
        bg({ shader, seed: 7 }),
        {
          id: "name",
          component: "title",
          props: { text: shader, role: "headline", align: "center" },
          layout: { box: { col: 3, span: 8, row: 5, rows: 3 }, align: "center", valign: "center" },
          in: { preset: "fade", at: 0 },
        } as Layer,
      ],
    });
  }
  return pages;
}

/** The gallery as a film: one still page per scene, hard cuts. */
export function componentsFilm(pack: string): { video: VideoJson; times: number[] } {
  const pages = componentPages();
  const video: VideoJson = {
    schema: 1,
    meta: {
      id: "components",
      title: "Components",
      fps: 30,
      aspects: ["16:9", "9:16", "1:1"],
      seed: 11,
    },
    style: { pack },
    scenes: pages.map((page) => ({
      id: page.id,
      name: page.name,
      duration: PAGE_SECONDS,
      choreography: { order: "off" as const },
      layers: page.layers,
    })),
  };
  return { video, times: pages.map((_, i) => i * PAGE_SECONDS + SETTLED) };
}

export interface ComponentsSheetRequest {
  pack: string;
  aspect: Aspect;
  output: string;
  mode?: "draft" | "master";
  /** Keep the generated project here instead of a temporary folder. */
  dir?: string;
}

export async function renderComponentsSheet(
  services: Services,
  request: ComponentsSheetRequest,
): Promise<SheetOutput> {
  const dir = request.dir ?? (await mkdtemp(join(tmpdir(), "ma-components-")));
  await initProject("components", dir);
  const { video, times } = componentsFilm(request.pack);
  await writeFile(join(dir, "video.json"), `${JSON.stringify(video, null, 2)}\n`);
  const project = await loadProject(dir);
  return renderSheet(project, services, {
    aspect: request.aspect,
    mode: request.mode ?? "draft",
    at: times,
    output: request.output,
  });
}

import { z } from "zod";
import type { DemoAction, DemoStepInput, ShareRect } from "./plan.js";

const Share = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).strict();

/** What `capture --flow` writes (assets/capture/<name>/manifest.json). */
export const FlowManifestSchema = z
  .object({
    version: z.literal(1),
    name: z.string(),
    url: z.string(),
    viewport: z.object({ width: z.number(), height: z.number() }).strict(),
    scale: z.number(),
    screens: z.array(z.string()).min(1),
    steps: z.array(
      z
        .object({
          index: z.number(),
          action: z.enum(["goto", "click", "hover", "type", "select", "press", "scroll", "wait"]),
          selector: z.string().optional(),
          label: z.string().optional(),
          name: z.string().optional(),
          callout: z.enum(["box", "underline", "spotlight", "pointer"]).optional(),
          zoom: z.union([z.number(), z.literal("none")]).optional(),
          hold: z.number().optional(),
          target: Share.optional(),
          context: Share.optional(),
          before: z.number(),
          after: z.number(),
          text: z.string().optional(),
          value: z.string().optional(),
          key: z.string().optional(),
          element: z
            .object({
              tag: z.string(),
              text: z.string(),
              fontPx: z.number(),
              lineHeightPx: z.number(),
            })
            .optional(),
          typing: z
            .object({
              rect: Share,
              frames: z.array(
                z.object({
                  chars: z.number(),
                  file: z.string(),
                  caretX: z.number().nullable(),
                }),
              ),
            })
            .optional(),
          scroll: z
            .object({
              fromY: z.number(),
              toY: z.number(),
              pageHeight: z.number(),
              page: z.string().optional(),
            })
            .optional(),
          auto: z.boolean().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export type FlowManifestInput = z.infer<typeof FlowManifestSchema>;

export interface DemoFromCapture {
  screens: { id: string; src: string; page?: { src: string; height: number } }[];
  steps: DemoStepInput[];
  viewport: { width: number; height: number };
}

export interface StepOverride {
  label?: string;
  callout?: "box" | "underline" | "spotlight" | "pointer";
  zoom?: number | "none";
  hold?: number;
}

const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * A capture as demo steps. `dir` is the project folder that holds the manifest, so every image is
 * named from the project root. `range` keeps steps from..to (inclusive, by index) so one capture
 * can make several scenes. `touch` turns clicks into taps.
 */
export function manifestToDemo(
  manifest: FlowManifestInput,
  dir: string,
  options: {
    range?: [number, number] | undefined;
    touch?: boolean | undefined;
    overrides?: Record<string, StepOverride> | undefined;
  } = {},
): DemoFromCapture {
  const [from, to] = options.range ?? [0, manifest.steps.length - 1];
  const picked = manifest.steps.filter((s) => s.index >= from && s.index <= to);
  const file = (name: string) => `${dir}/${name}`;
  const screensUsed = new Set<number>();
  for (const s of picked) {
    screensUsed.add(s.before);
    screensUsed.add(s.after);
  }
  const screens = [...screensUsed]
    .sort((a, b) => a - b)
    .map((i) => {
      const scrollStep = picked.find((s) => s.before === i && s.scroll?.page);
      const page = scrollStep?.scroll?.page;
      return {
        id: `s${i}`,
        src: file(manifest.screens[i] as string),
        ...(page && scrollStep?.scroll
          ? {
              page: {
                src: file(page),
                height: Math.max(1.02, scrollStep.scroll.pageHeight / manifest.viewport.height),
              },
            }
          : {}),
      };
    });
  const steps: DemoStepInput[] = [];
  for (const s of picked) {
    if (s.action === "goto") continue;
    const action: DemoAction =
      s.action === "click" && options.touch
        ? "tap"
        : (s.action as Exclude<typeof s.action, "goto">);
    const over =
      options.overrides?.[String(s.index)] ?? (s.name ? options.overrides?.[s.name] : undefined);
    steps.push(
      clean({
        action,
        screen: `s${s.before}`,
        next: s.after !== s.before ? `s${s.after}` : undefined,
        target: s.target as ShareRect | undefined,
        context: s.context as ShareRect | undefined,
        label: over?.label ?? s.label,
        callout: over?.callout ?? s.callout,
        zoom: over?.zoom ?? s.zoom,
        hold: over?.hold ?? s.hold,
        text: s.text,
        key: s.key,
        typing: s.typing
          ? {
              rect: s.typing.rect,
              frames: s.typing.frames.map((f) => ({
                chars: f.chars,
                src: file(f.file),
                caretX: f.caretX,
              })),
            }
          : undefined,
        scroll: s.scroll
          ? {
              from: s.scroll.fromY / manifest.viewport.height,
              to: s.scroll.toY / manifest.viewport.height,
            }
          : undefined,
        fontPx: s.element?.fontPx,
      }) as DemoStepInput,
    );
  }
  return { screens, steps, viewport: manifest.viewport };
}

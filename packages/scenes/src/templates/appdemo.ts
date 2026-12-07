import type { Animation } from "@marketingagent/schema";
import { z } from "zod";
import { anim, background, box, clean, enter, L, layer, text, title, Words } from "./kit.js";
import { defineTemplate } from "./types.js";

const Rect = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0.005).max(1),
    h: z.number().min(0.005).max(1),
  })
  .strict()
  .describe("A region of the screenshot as shares of its width and height.");

const Step = z
  .object({
    target: Rect.describe("What this step is about. Zoom, cursor and ring all aim here."),
    label: Words("A short label on the highlight ring.", 40).optional(),
    click: z.boolean().optional().describe("The cursor clicks the target. Default: yes."),
    ring: z
      .boolean()
      .optional()
      .describe("Draw a highlight ring around the target. Default: yes when there is a label."),
    zoom: z
      .number()
      .min(1)
      .max(3.4)
      .optional()
      .describe("How far to zoom in. 1 stays wide. Default 2."),
    at: z
      .number()
      .min(0)
      .optional()
      .describe("Seconds after the scene starts. Default: 1.1 + 2.6 per step."),
    // biome-ignore lint/suspicious/noThenProperty: a step says what it leads `then` to; this is not a thenable.
    then: Words(
      "Name of a screenshot (in `screens`) that replaces this one after the click.",
      60,
    ).optional(),
  })
  .strict();

/** The manifest `capture` writes, so a scene can be built from a capture without copying numbers. */
const CaptureShot = z.object({
  name: z.string(),
  file: z.string(),
  steps: z
    .array(
      z
        .object({
          action: z.string(),
          selector: z.string().optional(),
          target: Rect.optional(),
          label: z.string().optional(),
        })
        .passthrough(),
    )
    .optional(),
});
const CaptureManifest = z.object({ shots: z.array(CaptureShot) });

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** One screenshot on a device, with a cursor, zooms and highlight rings that follow the steps. */
const appShot = defineTemplate({
  id: "app-shot",
  genre: "app-demo",
  title: "App shot",
  description:
    "A real screenshot in a device frame. A cursor glides to each target and clicks, the camera zooms in, rings highlight what matters.",
  use: "One scene per screen. Capture the screenshots with `capture` (it also reports where each element is, so you can pass `capture` and `shot` instead of numbers). Two or three steps per screen at most; the camera needs about two and a half seconds per step. Use a push or dissolve transition between screens.",
  params: z
    .object({
      src: z.string().optional().describe("The screenshot, in the project."),
      capture: z.string().optional().describe("A capture.json written by the `capture` command."),
      shot: z.string().optional().describe("Which shot of the capture to use."),
      device: z.enum(["browser", "laptop", "phone", "tablet"]).optional(),
      url: z.string().optional().describe("Address shown in the browser frame."),
      headline: Words("A short line above the device.", 80).optional(),
      steps: z.array(Step).max(5).optional(),
      screens: z
        .array(z.object({ name: z.string(), src: z.string() }).strict())
        .optional()
        .describe("Screenshots that follow, by name, for `then`."),
      hold: z
        .number()
        .min(0)
        .max(6)
        .optional()
        .describe("Seconds to rest after the last step. Default 1.4."),
    })
    .strict()
    .refine((v) => v.src || (v.capture && v.shot), "Give `src`, or `capture` and `shot`."),
  example: {
    src: "assets/shots/dashboard.png",
    device: "browser",
    url: "app.orbit.com",
    headline: "Plan the week in **one click**",
    steps: [{ target: { x: 0.62, y: 0.2, w: 0.3, h: 0.1 }, label: "Auto-plan", click: true }],
  },
  expand(p, scene) {
    let src = p.src ?? "";
    let steps = p.steps ?? [];
    if (p.capture && p.shot) {
      const manifest = CaptureManifest.parse(
        JSON.parse(Buffer.from(scene.read(p.capture)).toString("utf8")),
      );
      const shot = manifest.shots.find((s) => s.name === p.shot);
      if (!shot)
        throw new Error(
          `The capture has no shot "${p.shot}". Shots: ${manifest.shots.map((s) => s.name).join(", ")}.`,
        );
      src = shot.file;
      if (steps.length === 0) {
        steps = (shot.steps ?? [])
          .filter((s) => s.target)
          .slice(0, 3)
          .map((s) => ({
            target: s.target as z.infer<typeof Rect>,
            ...(s.label ? { label: s.label } : {}),
            click: s.action === "click",
          }));
      }
    }
    const kind = p.device ?? "browser";
    const hasHead = Boolean(p.headline);
    const zooms: { t: number; x: number; y: number; w: number; h: number; duration: number }[] = [];
    const cursor: { t: number; x: number; y: number; click?: boolean; hold: number }[] = [];
    const rings: {
      t: number;
      x: number;
      y: number;
      w: number;
      h: number;
      hold: number;
      label?: string;
    }[] = [];
    const screens: { t: number; src: string }[] = [];
    let end = 1;
    // The cursor starts out of the way, low and to the right.
    cursor.push({ t: 0.35, x: 0.9, y: 0.88, hold: 0.2 });
    steps.forEach((step, i) => {
      const t = step.at ?? 1.1 + i * 2.6;
      const cx = step.target.x + step.target.w / 2;
      const cy = step.target.y + step.target.h / 2;
      const zoom = step.zoom ?? 2;
      if (zoom > 1.05) {
        const w = clamp(1 / zoom, step.target.w * 1.3, 1);
        const h = clamp(1 / zoom, step.target.h * 1.3, 1);
        zooms.push({
          t: t - 0.55,
          x: clamp(cx - w / 2, 0, 1 - w),
          y: clamp(cy - h / 2, 0, 1 - h),
          w,
          h,
          duration: 0.95,
        });
      }
      cursor.push({ t, x: cx, y: cy, click: step.click !== false, hold: 0.7 });
      if (step.ring ?? Boolean(step.label)) {
        rings.push({
          t: t + 0.2,
          x: cx,
          y: cy,
          w: clamp(step.target.w * 1.15, 0.03, 1),
          h: clamp(step.target.h * 1.25, 0.03, 1),
          hold: 1.2,
          ...(step.label ? { label: step.label } : {}),
        });
      }
      if (step.then) {
        const next = p.screens?.find((s) => s.name === step.then);
        if (next) screens.push({ t: t + 0.35, src: next.src });
      }
      end = Math.max(end, t + 1.6);
    });
    if (zooms.length > 0) {
      const last = zooms[zooms.length - 1] as (typeof zooms)[number];
      zooms.push({ t: last.t + 0.95 + 1.5, x: 0, y: 0, w: 1, h: 1, duration: 0.8 });
      end = Math.max(end, last.t + 3.3);
    }
    end += p.hold ?? 1.4;
    const layers = [background("lift")];
    if (p.headline) {
      layers.push(
        title("headline", p.headline, {
          role: "headline",
          scale: 0.85,
          color: "ink",
          emphasis: "accent",
          fit: "fill",
          maxLines: 2,
          layout: L(box(1, 12, 1, 2), box(1, 12, 2, 2), undefined, { valign: "center" }),
          in: enter(0.1),
        }),
      );
    }
    const live: Animation[] = [
      anim("slide", 0, {
        unit: "block",
        enter: true,
        direction: "up",
        distance: 0.1,
        duration: 0.9,
        ease: "outExpo",
      }),
    ];
    const track = anim("track", 0, { unit: "items", duration: end });
    layers.push(
      layer(
        "device",
        "device",
        clean({
          kind,
          src,
          url: p.url,
          screens: screens.length ? screens : undefined,
          zooms: zooms.length ? zooms : undefined,
          cursor: steps.length ? cursor : undefined,
          rings: rings.length ? rings : undefined,
          fit: "cover",
          position: "top center",
        }),
        {
          // Wide: the action frame, because a demo is about the screen. Tall and square: the title
          // frame, below the headline.
          layout: {
            box: box(
              kind === "phone" ? 4 : 1,
              kind === "phone" ? 6 : 12,
              hasHead ? 3 : 1,
              hasHead ? 10 : 12,
            ),
            frame: "action",
            valign: "center",
            ...(hasHead ? { overlap: true } : {}),
            at: {
              "9:16": { frame: "action", box: box(1, 12, hasHead ? 4 : 2, hasHead ? 8 : 10) },
              "1:1": { frame: "title", box: box(1, 12, hasHead ? 4 : 2, hasHead ? 8 : 10) },
            },
          },
          in: track,
          during: live,
        },
      ),
    );
    void text;
    return { layers };
  },
});

export const APPDEMO_TEMPLATES = [appShot];

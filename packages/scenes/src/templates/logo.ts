import type { Animation } from "@marketingagent/schema";
import { z } from "zod";
import { bakeParts, parseSvgLogo } from "../logo-svg.js";
import {
  anim,
  background,
  box,
  clean,
  enter,
  inkOn,
  L,
  type LocalTime,
  layer,
  localTime,
  shift,
  ToneParam,
  text,
  Words,
} from "./kit.js";
import { defineTemplate, type TemplateScene } from "./types.js";

const STYLES = [
  "stroke",
  "assemble",
  "mask",
  "glitch",
  "turn",
  "particles",
  "sweep",
  "morph",
] as const;
type LogoStyle = (typeof STYLES)[number];

/** The path a morph ends on: the mark's own path data, or its parts as straight segments. */
function morphPathFor(
  p: { d?: string | undefined; src?: string | undefined },
  scene: TemplateScene,
): string | undefined {
  if (p.d) return p.d;
  if (!p.src || /\.(png|jpe?g|webp)$/i.test(p.src)) return undefined;
  const parsed = parseSvgLogo(Buffer.from(scene.read(p.src)).toString("utf8"));
  return bakeParts(parsed.parts) || undefined;
}

const MarkParams = {
  text: Words("The wordmark.", 30).optional(),
  d: z.string().optional().describe("The mark as SVG path data in a 0 to 100 box (M, L, Q, C, Z)."),
  src: z
    .string()
    .optional()
    .describe("The mark as an .svg file in the project. Its paths become the mark."),
  tagline: Words("A line under the logo.", 60).optional(),
  colors: z
    .enum(["ink", "file"])
    .optional()
    .describe(
      "ink draws the mark in the pack's ink (default); file keeps the colors in the SVG or image.",
    ),
};

/**
 * What plays at the downbeat. Every reveal is timed backwards from `at` so the logo is whole on
 * the beat: the mark arrives on the hit, the wordmark and tagline follow it.
 */
function revealFor(
  style: LogoStyle,
  at: LocalTime,
  hasText: boolean,
  hasMark: boolean,
  morphTo?: string,
): { in?: Animation; out?: Animation; during: Animation[] } {
  const before = (s: number) => shift(at, -s);
  const after = (s: number) => shift(at, s);
  const during: Animation[] = [];
  const word = (delay = 0.1): void => {
    if (hasText)
      during.push({
        preset: "rise",
        unit: "lines",
        enter: true,
        at: after(delay),
        duration: 0.5,
        mask: true,
      });
  };
  switch (style) {
    case "stroke":
      if (hasMark) {
        during.push(
          {
            preset: "draw",
            unit: "paths",
            enter: true,
            at: before(1.0),
            duration: 1.0,
            ease: "inOut",
            stagger: 0.12,
          },
          {
            preset: "fade",
            unit: "items",
            enter: true,
            scale: 0,
            to: { opacity: 1 },
            at: before(0.2),
            duration: 0.35,
          },
        );
      }
      word(0.05);
      return { during };
    case "assemble":
      if (hasMark)
        during.push({
          preset: "assemble",
          unit: "items",
          enter: true,
          at: before(0.95),
          duration: 0.8,
          stagger: 0.05,
          ease: "outExpo",
        });
      if (hasText)
        during.push({
          preset: "pop",
          unit: "chars",
          enter: true,
          at: after(0.05),
          duration: 0.4,
          stagger: 0.03,
        });
      return { during };
    case "mask":
      if (hasMark)
        during.push({
          preset: "wipe",
          unit: "items",
          enter: true,
          direction: "right",
          at: before(0.55),
          duration: 0.6,
          ease: "outExpo",
        });
      word(0.15);
      return { during };
    case "sweep":
      if (hasMark)
        during.push(
          {
            preset: "pop",
            unit: "items",
            enter: true,
            at: before(0.35),
            duration: 0.45,
            ease: "outExpo",
          },
          // The band of light crosses the mark and lands past its edge on the beat.
          {
            preset: "assemble",
            unit: "labels",
            enter: true,
            at: before(0.1),
            duration: 1.0,
            ease: "inOut",
          },
        );
      word(0.2);
      return { during };
    case "morph":
      if (hasMark && morphTo)
        during.push(
          {
            preset: "reshape",
            unit: "paths",
            enter: true,
            path: morphTo,
            at: before(0.95),
            duration: 0.9,
            ease: "inOut",
          },
          // The exact vector mark takes over from the sampled shape once it has formed.
          {
            preset: "fade",
            unit: "labels",
            enter: true,
            scale: 0,
            to: { opacity: 1 },
            at: before(0.08),
            duration: 0.12,
          },
        );
      word(0.1);
      return { during };
    case "glitch":
      during.push({
        preset: "glitch",
        unit: "items",
        enter: true,
        at: before(0.6),
        duration: 0.6,
        stagger: 0.08,
      });
      return { during };
    case "turn":
      return { in: anim("turn", before(0.9), { duration: 0.9, ease: "outExpo" }), during };
    case "particles":
      during.push(
        {
          preset: "assemble",
          unit: "items",
          enter: true,
          at: before(1.5),
          duration: 0.9,
          stagger: 0.0009,
          ease: "outExpo",
        },
        // Once the particles have gathered, the solid mark and wordmark take their place.
        {
          preset: "fade",
          unit: "labels",
          enter: true,
          scale: 0,
          to: { opacity: 1 },
          at: after(0.05),
          duration: 0.5,
        },
      );
      // All the particles leave together: the pack's item stagger times 37 pieces runs past the scene.
      return {
        during,
        out: anim("fade", after(0.1), { unit: "items", duration: 0.5, stagger: 0 }),
      };
  }
}

/** Logo reveal: six ways in, always landing on the downbeat. */
const logoReveal = defineTemplate({
  id: "logo-reveal",
  genre: "logo-sting",
  title: "Logo reveal",
  description:
    "A logo revealed six possible ways (stroke draw, shape assemble, mask, glitch, 3D turn, particle form), landing on a musical downbeat.",
  use: "The whole sting, or the last scene of a longer film. Give `at` the downbeat of the music (for example { bar: 1 }) so the reveal lands on the hit. `stroke` is elegant, `assemble` is playful, `mask` is corporate, `glitch` is tech, `turn` is solid, `particles` is magical. Give a mark (`d` or `src`), a wordmark (`text`) or both.",
  params: z
    .object({
      style: z.enum(STYLES),
      ...MarkParams,
      at: localTime.optional().describe("When the logo lands: the downbeat. Default 1.2 seconds."),
      flash: z.boolean().optional().describe("A soft flash on the downbeat. Default: yes."),
      tone: ToneParam,
    })
    .strict()
    .refine(
      (v) => v.text || v.d || v.src,
      "Give a wordmark (`text`), a mark (`d` or `src`), or both.",
    ),
  example: {
    style: "stroke",
    text: "Orbit",
    d: "M 50 8 A 42 42 0 1 1 49.9 8 M 50 30 A 20 20 0 1 0 50.1 30",
    tagline: "Plan less. Do more.",
    at: 1.4,
  },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    const at: LocalTime = p.at ?? 1.2;
    const hasMark = Boolean(p.d || p.src);
    const plan = revealFor(
      p.style,
      at,
      Boolean(p.text),
      hasMark,
      p.style === "morph" ? morphPathFor(p, scene) : undefined,
    );
    const layers = [background(p.tone)];
    if (p.flash !== false) {
      layers.push(
        layer(
          "flash",
          "shape",
          { kind: "rect", fill: p.tone === "ink" ? "ground" : "ink", opacity: 0.16 },
          {
            layout: L(box(1, 12, 1, 12), box(1, 12, 1, 12), undefined, {
              frame: "full",
              overlap: true,
            }),
            in: anim("fade", at, { duration: 0.04, unit: "block", to: { opacity: 0.16 } }),
            out: anim("fade", shift(at, 0.04), { duration: 0.4, unit: "block", scale: 0.16 }),
          },
        ),
      );
    }
    layers.push(
      layer(
        "logo",
        "logo",
        clean({
          style: p.style,
          text: p.text,
          d: p.d,
          src: p.src,
          colors: p.colors,
          tagline: p.tagline,
          fill: p.tone === "accent" || p.tone === "accent2" || p.tone === "ink" ? "ground" : "ink",
          stroke:
            p.tone === "accent" || p.tone === "accent2" || p.tone === "ink" ? "ground" : "accent",
        }),
        {
          layout: L(box(2, 10, 3, 7), box(1, 12, 4, 5), undefined, {
            valign: "center",
            align: "center",
          }),
          ...(plan.in ? { in: plan.in } : {}),
          ...(plan.out ? { out: plan.out } : {}),
          during: [
            ...plan.during,
            ...(p.tagline
              ? [
                  {
                    preset: "rise" as const,
                    unit: "notes" as const,
                    enter: true,
                    at: shift(at, 0.5),
                    duration: 0.5,
                  },
                ]
              : []),
          ],
        },
      ),
    );
    void ink;
    return { layers };
  },
});

/** Logo outro: the logo as the last thing on screen, with where to go next. */
const logoOutro = defineTemplate({
  id: "logo-outro",
  genre: "logo-sting",
  title: "Logo outro",
  description: "The closing logo with a line and a URL, holding, then leaving the way it came in.",
  use: "The last scene of a film. The logo is already there; it holds for most of the scene and then reverses its reveal in the last second. Use the same `style` as the opening sting.",
  params: z
    .object({
      style: z.enum(STYLES),
      ...MarkParams,
      url: Words("Where to go. A short URL.", 40).optional(),
      leave: z.number().min(0.4).max(2).optional().describe("Seconds the exit takes. Default 0.9."),
      tone: ToneParam,
    })
    .strict()
    .refine(
      (v) => v.text || v.d || v.src,
      "Give a wordmark (`text`), a mark (`d` or `src`), or both.",
    ),
  example: {
    style: "stroke",
    text: "Orbit",
    d: "M 50 8 A 42 42 0 1 1 49.9 8",
    url: "orbit.app",
    tone: "ground",
  },
  expand(p, scene) {
    const ink = inkOn(p.tone);
    // A short outro (a three second sting) shortens its exit and brings the URL in sooner, so
    // nothing is still arriving when it leaves.
    const length = scene.seconds ?? 5;
    const leave = Math.min(p.leave ?? 0.9, Math.max(0.4, length * 0.4));
    const exitAt: LocalTime = { fromEnd: leave + 0.05 };
    const urlAt = Math.max(0.3, Math.min(0.7, length - leave - 0.05 - 0.6));
    const hasMark = Boolean(p.d || p.src);
    const out: Animation =
      !hasMark && (p.style === "stroke" || p.style === "assemble" || p.style === "mask")
        ? { preset: "fade", unit: "block", at: exitAt, duration: leave }
        : p.style === "stroke"
          ? { preset: "draw", unit: "paths", at: exitAt, duration: leave, ease: "inOut" }
          : p.style === "assemble" || p.style === "particles"
            ? {
                preset: "assemble",
                unit: "items",
                at: exitAt,
                duration: leave,
                ease: "in",
                stagger: p.style === "particles" ? 0.001 : 0.04,
              }
            : p.style === "sweep" || p.style === "morph"
              ? { preset: "fade", unit: "block", at: exitAt, duration: leave }
              : p.style === "glitch"
                ? { preset: "glitch", unit: "items", at: exitAt, duration: leave }
                : p.style === "turn"
                  ? { preset: "turn", unit: "block", at: exitAt, duration: leave, ease: "in" }
                  : {
                      preset: "wipe",
                      unit: "items",
                      direction: "right",
                      at: exitAt,
                      duration: leave,
                      ease: "in",
                    };
    const layers = [
      background(p.tone),
      layer(
        "logo",
        "logo",
        clean({
          style: p.style,
          text: p.text,
          d: p.d,
          src: p.src,
          colors: p.colors,
          tagline: p.tagline,
          fill: p.tone === "accent" || p.tone === "accent2" || p.tone === "ink" ? "ground" : "ink",
          stroke:
            p.tone === "accent" || p.tone === "accent2" || p.tone === "ink" ? "ground" : "accent",
        }),
        {
          layout: L(box(2, 10, 3, 6), box(1, 12, 4, 5), undefined, {
            valign: "center",
            align: "center",
          }),
          in: anim("fade", 0, { duration: 0.35, unit: "block" }),
          out,
        },
      ),
    ];
    if (p.url) {
      layers.push(
        text("url", p.url, {
          role: "headline",
          scale: 0.8,
          color: ink.color,
          align: "center",
          fit: "fill",
          maxLines: 1,
          layout: L(box(3, 8, 9, 2), box(1, 12, 9, 1), undefined, { valign: "center" }),
          in: enter(urlAt),
          ...(length >= 2 ? { out: anim("fade", exitAt, { duration: 0.4, unit: "lines" }) } : {}),
        }),
      );
    }
    return { layers };
  },
});

const madeWith = defineTemplate({
  id: "made-with",
  genre: "logo-sting",
  title: "Made with end card",
  description:
    "A small closing credit: Made with, and the tool's name, with where to find it. Off by default; the repo command adds it.",
  use: "The very last scene, one to two seconds, after the call to action. Leave it out of client work unless the client agrees.",
  params: z
    .object({
      label: Words("The small line above the name. Default: Made with.", 24).optional(),
      name: Words("The tool's name.", 30),
      url: Words("Where to find it. A short URL.", 48).optional(),
      tone: ToneParam,
    })
    .strict(),
  example: { name: "Orbit", url: "github.com/you/orbit" },
  expand(p) {
    const ink = inkOn(p.tone);
    const layers = [
      background(p.tone),
      text("label", p.label ?? "Made with", {
        role: "caption",
        color: ink.muted,
        align: "center",
        maxLines: 1,
        layout: L(box(4, 6, 4, 1), box(2, 10, 5, 1), undefined, { valign: "end", social: true }),
        in: enter(0.1),
      }),
      text("name", p.name, {
        role: "headline",
        scale: 1.5,
        color: ink.color,
        align: "center",
        fit: "fill",
        maxLines: 1,
        layout: L(box(3, 8, 5, 2), box(1, 12, 6, 2), undefined, { valign: "center", social: true }),
        in: enter(0.25),
      }),
    ];
    if (p.url) {
      layers.push(
        text("url", p.url, {
          role: "caption",
          color: ink.muted,
          align: "center",
          maxLines: 1,
          layout: L(box(3, 8, 7, 1), box(1, 12, 8, 1), undefined, {
            valign: "start",
            social: true,
          }),
          in: enter(0.45),
        }),
      );
    }
    return { layers };
  },
});

export const LOGO_TEMPLATES = [logoReveal, logoOutro, madeWith];

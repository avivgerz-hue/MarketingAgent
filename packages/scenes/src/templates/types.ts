import type { Camera, Layer } from "@marketingagent/schema";
import type { z } from "zod";

export const GENRES = [
  "product-launch",
  "app-demo",
  "explainer",
  "kinetic-type",
  "vertical-short",
  "data-story",
  "logo-sting",
  "code-walkthrough",
  "trailer",
  "comedy",
  "invitation",
] as const;
export type Genre = (typeof GENRES)[number];

/** What a template builds: the layers of one scene, and optionally its camera. */
export interface TemplateOutput {
  layers: Layer[];
  camera?: Camera | undefined;
  /** How long the scene needs. Used when the scene gives neither `duration` nor `end`. */
  duration?: number | undefined;
}

export interface TemplateScene {
  id: string;
  /**
   * The scene's length in seconds when the scene states one. Templates that build in steps pace
   * the steps over it, so a long scene keeps unfolding instead of freezing (R1).
   */
  seconds?: number | undefined;
  /**
   * False when the film burns in no captions (no voice, or captions switched off), so a template may
   * use the rows it would otherwise keep free for them. Unset means assume captions.
   */
  captions?: boolean | undefined;
  /** Reads a project file, or throws when it does not exist. For templates that size themselves to code or data. */
  read: (path: string) => Uint8Array;
}

/**
 * A scene template. It turns a handful of parameters into the layers of one scene, with the
 * layout for every aspect ratio already solved by hand and the choreography already timed.
 * Templates never name a font, a size or a hex color: they use roles and color tokens, so every
 * style pack dresses them in its own look.
 */
export interface Template<S extends z.ZodType = z.ZodType> {
  id: string;
  genre: Genre;
  title: string;
  /** One sentence: what the scene is. */
  description: string;
  /** When a director picks it, and what to watch for. */
  use: string;
  params: S;
  /** A complete, valid set of params. Used by `templates show`, the docs and the tests. */
  example: z.input<S>;
  expand(params: z.output<S>, scene: TemplateScene): TemplateOutput;
}

/** Keeps the type of the params while storing templates in one list. */
export function defineTemplate<S extends z.ZodType>(template: Template<S>): Template {
  return template as unknown as Template;
}

import type { Layer, Scene, VideoJson } from "@marketingagent/schema";
import { toJSONSchema } from "zod";
import type { Diagnostic } from "../types.js";
import { APPDEMO_TEMPLATES } from "./appdemo.js";
import { CODE_TEMPLATES } from "./code.js";
import { COMEDY_TEMPLATES } from "./comedy.js";
import { DATA_TEMPLATES } from "./data.js";
import { EXPLAINER_TEMPLATES } from "./explainer.js";
import { INVITATION_TEMPLATES } from "./invitation.js";
import { KINETIC_TEMPLATES } from "./kinetic.js";
import { LOGO_TEMPLATES } from "./logo.js";
import { MARKETING_TEMPLATES } from "./marketing.js";
import { SOCIAL_TEMPLATES } from "./social.js";
import { TRAILER_TEMPLATES } from "./trailer.js";
import { GENRES, type Genre, type Template } from "./types.js";
import { VERTICAL_TEMPLATES } from "./vertical.js";
import { WHITEBOARD_TEMPLATES } from "./whiteboard.js";

export { GENRES, type Genre, type Template };

const ALL: Template[] = [
  ...MARKETING_TEMPLATES,
  ...APPDEMO_TEMPLATES,
  ...EXPLAINER_TEMPLATES,
  ...KINETIC_TEMPLATES,
  ...VERTICAL_TEMPLATES,
  ...DATA_TEMPLATES,
  ...LOGO_TEMPLATES,
  ...CODE_TEMPLATES,
  ...TRAILER_TEMPLATES,
  ...COMEDY_TEMPLATES,
  ...WHITEBOARD_TEMPLATES,
  ...INVITATION_TEMPLATES,
  ...SOCIAL_TEMPLATES,
];

/** Registers more templates. Each genre file adds its own at import time. */
export function registerTemplates(list: Template[]): void {
  for (const template of list) {
    if (ALL.some((t) => t.id === template.id))
      throw new Error(`Template "${template.id}" is registered twice.`);
    ALL.push(template);
  }
}

export function listTemplates(genre?: Genre): Template[] {
  return ALL.filter((t) => !genre || t.genre === genre).sort(
    (a, b) => a.genre.localeCompare(b.genre) || a.id.localeCompare(b.id),
  );
}

export function getTemplate(id: string): Template | undefined {
  return ALL.find((t) => t.id === id);
}

export interface TemplateInfo {
  id: string;
  genre: Genre;
  title: string;
  description: string;
  use: string;
  params: unknown;
  example: unknown;
}

/** What `templates show` prints: the params as JSON Schema, and a working example. */
export function describeTemplate(template: Template): TemplateInfo {
  return {
    id: template.id,
    genre: template.genre,
    title: template.title,
    description: template.description,
    use: template.use,
    params: toJSONSchema(template.params, { io: "input", unrepresentable: "any" }),
    example: template.example,
  };
}

const nearest = (id: string): string[] => {
  const score = (a: string, b: string) => {
    const aw = new Set(a.split("-"));
    return b.split("-").filter((w) => aw.has(w)).length;
  };
  return ALL.map((t) => ({ id: t.id, s: score(id, t.id) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((x) => x.id);
};

export interface Expanded {
  video: VideoJson;
  diagnostics: Diagnostic[];
}

/**
 * Replaces every template scene with the layers its template builds. Scene fields the author
 * wrote (timing, transitions, camera) always win over the template's own. A scene whose params
 * are wrong becomes an empty scene and reports an error naming the field.
 */
export function expandVideo(video: VideoJson, read?: (path: string) => Uint8Array): Expanded {
  const diagnostics: Diagnostic[] = [];
  if (!video.scenes.some((s) => s.template)) return { video, diagnostics };
  const scenes = video.scenes.map((scene): Scene => {
    if (!scene.template) return scene;
    const { template: id, params, layers: _layers, ...rest } = scene;
    const fail = (code: string, message: string, fix?: string): Scene => {
      diagnostics.push({
        severity: "error",
        code,
        scene: scene.id,
        message,
        ...(fix ? { fix } : {}),
      });
      return { ...rest, layers: [{ id: "bg", component: "background", props: {} } as Layer] };
    };
    const template = getTemplate(id as string);
    if (!template) {
      const close = nearest(id as string);
      return fail(
        "unknown-template",
        `Scene "${scene.id}" uses the template "${id}", which does not exist.`,
        close.length > 0
          ? `Did you mean ${close.join(", ")}? Run \`templates list\` for all of them.`
          : "Run `templates list` for all of them.",
      );
    }
    const parsed = template.params.safeParse(params ?? {});
    if (!parsed.success) {
      const lines = parsed.error.issues.map(
        (i) => `${i.path.length > 0 ? i.path.join(".") : "params"}: ${i.message}`,
      );
      return fail(
        "bad-template-params",
        `The params of scene "${scene.id}" (template ${template.id}) are not valid: ${lines.slice(0, 4).join("; ")}.`,
        `Run \`templates show ${template.id}\` for the params and a working example.`,
      );
    }
    try {
      const out = template.expand(parsed.data, {
        id: scene.id,
        ...(typeof rest.duration === "number" ? { seconds: rest.duration } : {}),
        captions: video.captions?.enabled ?? Boolean(video.audio?.voice),
        read:
          read ??
          (() => {
            throw new Error("No project files are available here.");
          }),
      });
      return {
        ...rest,
        ...((rest.camera ?? out.camera) ? { camera: rest.camera ?? out.camera } : {}),
        ...(out.duration !== undefined && rest.duration === undefined && rest.end === undefined
          ? { duration: out.duration }
          : {}),
        layers: out.layers,
      };
    } catch (error) {
      return fail(
        "template-failed",
        `The template ${template.id} could not build scene "${scene.id}": ${(error as Error).message}`,
      );
    }
  });
  return { video: { ...video, scenes }, diagnostics };
}

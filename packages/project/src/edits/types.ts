import type { StylePack, VideoJson } from "@marketingagent/schema";

/** Generated files that a change makes out of date. */
export type Stale = "voice" | "music" | "sfx" | "captions" | "mix";

export type EditCategory =
  | "pace"
  | "tone"
  | "type"
  | "color"
  | "style"
  | "format"
  | "audio"
  | "captions"
  | "copy"
  | "camera"
  | "finish"
  | "structure";

/** What an entry can look at while it plans. Everything is read only. */
export interface EditContext {
  /** The style pack as the film resolves it now, overrides and mix included. */
  style: StylePack;
  /** Every pack that can be named. */
  packs: { id: string; name: string }[];
  /** The scenes as they play: id, start and length in seconds, templates expanded. */
  timeline(video: VideoJson): { id: string; start: number; duration: number }[];
  /** Whether a template accepts these params. */
  templateAccepts(templateId: string, params: Record<string, unknown>): boolean;
  /** The weights a bundled font family can be set to, lightest first. */
  fontWeights(family: string): number[];
  /** The style pack as another video would resolve it. */
  styleOf(video: VideoJson): StylePack;
}

/** What a request was understood to mean. */
export interface EditArgs {
  /** The request as typed (original case), for quoted text. */
  raw: string;
  /** The request, lower case and tidied, which the patterns matched. */
  text: string;
  match: RegExpMatchArray;
}

export interface EditPlan {
  video: VideoJson;
  /**
   * Which scenes may change content hash. "none": the picture is untouched (sound, captions,
   * transitions, grade). "all": a look or format change that every scene shows. A list: only these.
   * `edit` refuses a result where another scene's hash moved.
   */
  scope: "none" | "all" | string[];
  stale: Stale[];
  notes: string[];
}

export interface EditEntry {
  id: string;
  title: string;
  category: EditCategory;
  /** What it changes, in one sentence for references/edits.md. */
  does: string;
  /** Requests that must work. Each one is a test. */
  examples: string[];
  /** Requests to run in the tests instead of `examples`, when an example names words no test film has. */
  tryOn?: string[];
  /** Tested against the lower case request. */
  patterns: RegExp[];
  /** A second look after a pattern matched: false hands the request to the next entry. */
  accepts?(args: EditArgs, ctx: EditContext, video: VideoJson): boolean;
  plan(video: VideoJson, args: EditArgs, ctx: EditContext): EditPlan;
}

export class EditRefusal extends Error {
  override name = "EditRefusal";
  constructor(
    message: string,
    readonly fix?: string,
  ) {
    super(message);
  }
}

import type { PlanAnimation, ScenePlan } from "@marketingagent/motion";
import type { Canvas, Diagnostic, FontFile } from "@marketingagent/scenes";
import type {
  Aspect,
  ResolvedScene,
  ResolvedTiming,
  ResolvedTransition,
  StylePack,
  VideoJson,
} from "@marketingagent/schema";
import type { CaptionCue, CaptionFile } from "./captions.js";

export type { Diagnostic };

export interface CompileOptions {
  video: VideoJson;
  aspect: Aspect;
  /** Short side in pixels: 540 for draft, 1080 for master, 2160 for 4K. */
  shortSide: number;
  fps: number;
  /** Reads a project file by relative path, for images. */
  readAsset: (path: string) => Uint8Array;
  /** Caption cues for this aspect, from `captions`. Without them the film has no burned in captions. */
  captions?: CaptionFile | undefined;
  /** Master finishing pass: depth of field is baked into the markup. Part of every cache key. */
  finish?: boolean | undefined;
  /** Platforms whose interface areas to keep clear on 9:16: tiktok, reels, shorts. */
  platforms?: string[] | undefined;
}

export interface Mount {
  /** Unique on the render page. It is the composition id, the host id and the timeline key. */
  id: string;
  /** Seconds into the scene at which this mount's first frame sits. */
  offsetSec: number;
  /** Seconds the mount is visible for. */
  durationSec: number;
}

export interface CompiledScene {
  index: number;
  id: string;
  timing: ResolvedScene;
  /** Changes whenever anything that affects this scene's pixels changes. */
  hash: string;
  fonts: FontFile[];
  /** The text of the composition file for a mount of this scene. */
  composition(mount: Mount): string;
  /** The animation plan for a mount, for inspection and tests. */
  plan(mount: Mount): ScenePlan;
  /** Scene-local seconds where something visibly moves, as [from, to] pairs. */
  moving: [number, number][];
  /** Problems found while building this scene, in this aspect. */
  diagnostics: Diagnostic[];
  /** Moments worth looking at in a contact sheet, in seconds into the scene. */
  highlights: { settled: number };
}

export interface CompiledFilm {
  video: VideoJson;
  aspect: Aspect;
  canvas: Canvas;
  fps: number;
  style: StylePack;
  timing: ResolvedTiming;
  scenes: CompiledScene[];
  /** The caption overlay: one scene across the whole film, mounted on top of every segment. */
  captions?: CompiledScene;
  /** The cues the overlay was built from, to know which segments they touch. */
  captionCues?: CaptionCue[];
  diagnostics: Diagnostic[];
  /** Files every render project needs: fonts, images, the motion runtime. Keyed by project path. */
  assets: Map<string, Uint8Array>;
  /** Hash of everything shared by every scene: compiler, runtime and fonts. */
  fingerprint: string;
}

export interface TransitionInfo extends ResolvedTransition {
  fromIndex: number;
  toIndex: number;
}

export type { PlanAnimation };

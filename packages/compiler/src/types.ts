import type { PlanAnimation, ScenePlan, Unit } from "@marketingagent/motion";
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
import type { ChoreoSummary } from "./choreography.js";
import type { MagicPlan } from "./magic.js";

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

/** What the compiler knows about one layer of a scene, for the checks that read motion and geometry. */
export interface LayerInfo {
  id: string;
  component: string;
  /** The text role for text layers. */
  role?: string | undefined;
  /** The rectangle the visible content covers, in canvas pixels. */
  ink: { x: number; y: number; w: number; h: number };
  background: boolean;
  /** The author marked it as the focal element. */
  focus: boolean;
  /** Layers that may overlap others on purpose. */
  overlap: boolean;
  /** Words a viewer has to read. */
  readWords: number;
  /** For text layers: the words, the color they are set in, and their size in pixels. */
  text?:
    | {
        value: string;
        color: string;
        sizePx: number;
        role: string;
        lines: { text: string; width: number }[];
      }
    | undefined;
  /** How many of each unit the layer has. */
  counts: Partial<Record<Unit, number>>;
  /** Scene-local seconds when the layer first shows and when it is gone. */
  from: number;
  to: number;
  /** Whether the layer is fixed to the screen (a caption, a progress bar). */
  fixed: boolean;
  /** The layer's own box, where its element sits (the ink is inside it). */
  box: { x: number; y: number; w: number; h: number };
  /** The key that ties it to a layer of the next or previous scene for a magic move. */
  key?: string | undefined;
  /** What a morph needs to blend: the kind of shape, its fill, its corner radius in pixels. */
  paint?:
    | {
        kind?: string | undefined;
        fill?: string | undefined;
        color?: string | undefined;
        radius?: number | undefined;
      }
    | undefined;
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
  /** Every layer with its geometry, text and timing. */
  layers: LayerInfo[];
  /** Problems found while building this scene, in this aspect. */
  diagnostics: Diagnostic[];
  /** Moments worth looking at in a contact sheet, in seconds into the scene. */
  highlights: { settled: number };
  /** What the choreographer decided for this scene, when it had anything to decide. */
  choreography?: ChoreoSummary | undefined;
}

/** A motivated transition with what it needs to render: the compiled carrier layer, a focus point, an edge. */
export interface CompiledMagic extends Omit<MagicPlan, "carrier"> {
  scene?: CompiledScene | undefined;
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
  /** Motivated transitions (magic move, zoom into, carry), by transition index. */
  magic?: CompiledMagic[];
  /** Hash of everything shared by every scene: compiler, runtime and fonts. */
  fingerprint: string;
}

export interface TransitionInfo extends ResolvedTransition {
  fromIndex: number;
  toIndex: number;
}

export type { PlanAnimation };

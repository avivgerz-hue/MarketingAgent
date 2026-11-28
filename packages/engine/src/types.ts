import type { BrowserCandidate } from "./browser.js";
import type { MediaInfo } from "./media.js";

/** draft: fast and small, for iteration. standard: good enough to watch. high: the master. */
export type Quality = "draft" | "standard" | "high";
export type OutputFormat = "mp4" | "webm" | "gif";

/**
 * Progress, as data. Every long operation reports through a sink of these, and the command line
 * prints each one as a line of JSON when asked, so an agent can follow a render without scraping text.
 */
export type ProgressEvent =
  | { type: "progress"; phase: string; done?: number; total?: number; pct?: number }
  | { type: "stage"; stage: string; message?: string; [key: string]: unknown }
  | { type: "log"; message: string };

export type ProgressSink = (event: ProgressEvent) => void;

export interface RenderOptions {
  /** Absolute or relative path of the file to write. Parent folders are created. */
  output: string;
  quality?: Quality | undefined;
  /** Frames per second. The composition's own rate is used when omitted. */
  fps?: number | undefined;
  format?: OutputFormat | undefined;
  /** Parallel browser workers. "auto" lets the engine decide from CPU and memory. */
  workers?: number | "auto" | undefined;
  /** Render only this slice of the film, in seconds. */
  startSec?: number | undefined;
  endSec?: number | undefined;
  /** Fail the render on engine lint errors. Defaults to true. */
  strict?: boolean | undefined;
  timeoutMs?: number | undefined;
  onProgress?: ProgressSink | undefined;
}

export interface RenderResult {
  engine: string;
  engineVersion: string;
  output: string;
  wallMs: number;
  media: MediaInfo;
}

export interface FramesOptions {
  /** Folder for the PNG frames. It is emptied first. */
  outDir: string;
  startSec?: number | undefined;
  endSec?: number | undefined;
  fps?: number | undefined;
  workers?: number | "auto" | undefined;
  strict?: boolean | undefined;
  timeoutMs?: number | undefined;
  onProgress?: ProgressSink | undefined;
}

export interface FramesResult {
  dir: string;
  /** printf style pattern of the frame files, for example frame_%06d.png. */
  pattern: string;
  /** Number in the file name of the first frame. */
  firstIndex: number;
  frameCount: number;
  wallMs: number;
  engineVersion: string;
}

export interface StillOptions {
  atSec: number;
  fps: number;
  /** PNG file to write. */
  output: string;
  timeoutMs?: number | undefined;
  onProgress?: ProgressSink | undefined;
}

export interface StillResult {
  output: string;
  atSec: number;
  wallMs: number;
}

export interface SnapshotOptions {
  /** Moments to capture, in seconds. */
  atSec: readonly number[];
  /** Directory for the PNGs. A unique folder inside the project is used when omitted. */
  outDir?: string | undefined;
  timeoutMs?: number | undefined;
}

export interface SnapshotResult {
  frames: { timeSec: number; path: string }[];
  contactSheet?: string | undefined;
}

export type FindingSeverity = "error" | "warning" | "info";

export interface EngineLintFinding {
  code: string;
  severity: FindingSeverity;
  message: string;
  file?: string | undefined;
  line?: number | undefined;
  fixHint?: string | undefined;
}

export interface EngineLintReport {
  engine: string;
  ok: boolean;
  errorCount: number;
  warningCount: number;
  findings: EngineLintFinding[];
}

export interface AuditFinding {
  section: "runtime" | "layout" | "contrast" | "lint";
  severity: "error" | "warning";
  code: string;
  message: string;
  timeSec?: number | undefined;
  selector?: string | undefined;
}

/** A second opinion from a real browser: layout overflow, runtime errors and text contrast. */
export interface AuditReport {
  ok: boolean;
  errors: AuditFinding[];
  warnings: AuditFinding[];
}

export interface EngineProbe {
  id: string;
  name: string;
  /** Version of the engine software, when it can be determined. */
  version?: string | undefined;
  available: boolean;
  /** Human readable reasons the engine cannot be used. Empty when available. */
  issues: string[];
  browser?: BrowserCandidate | undefined;
}

/**
 * The seam between MarketingAgent and whatever turns an HTML composition into frames.
 * HyperFrames is the first implementation. A Playwright plus FFmpeg renderer must be
 * able to replace it without touching any caller.
 */
export interface RenderEngine {
  readonly id: string;
  readonly name: string;
  probe(): Promise<EngineProbe>;
  /** A string that changes when anything that could change pixels in the engine changes. */
  fingerprint(): Promise<string>;
  lint(projectDir: string): Promise<EngineLintReport>;
  audit(projectDir: string, atSec: readonly number[]): Promise<AuditReport>;
  snapshot(projectDir: string, options: SnapshotOptions): Promise<SnapshotResult>;
  /** Renders a range of the composition to numbered PNG frames. */
  renderFrames(projectDir: string, options: FramesOptions): Promise<FramesResult>;
  /** Renders the composition, or a range of it, to a video file. */
  renderVideo(projectDir: string, options: RenderOptions): Promise<RenderResult>;
  /** Renders one frame to a PNG. It is the same frame renderFrames would produce. */
  renderStill(projectDir: string, options: StillOptions): Promise<StillResult>;
}

export type EngineErrorCode =
  | "not-installed"
  | "no-browser"
  | "invalid-project"
  | "render-failed"
  | "snapshot-failed"
  | "lint-failed"
  | "audit-failed"
  | "frame-count"
  | "timeout";

export class EngineError extends Error {
  override name = "EngineError";
  constructor(
    readonly code: EngineErrorCode,
    message: string,
    readonly details?: string,
  ) {
    super(message);
  }
}

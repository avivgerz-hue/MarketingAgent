import type { BrowserCandidate } from "./browser.js";
import type { MediaInfo } from "./media.js";

/** draft: fast and small, for iteration. standard: good enough to watch. high: the master. */
export type Quality = "draft" | "standard" | "high";
export type OutputFormat = "mp4" | "webm" | "gif";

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
}

export interface RenderResult {
  engine: string;
  engineVersion: string;
  output: string;
  wallMs: number;
  media: MediaInfo;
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
  lint(projectDir: string): Promise<EngineLintReport>;
  snapshot(projectDir: string, options: SnapshotOptions): Promise<SnapshotResult>;
  render(projectDir: string, options: RenderOptions): Promise<RenderResult>;
}

export type EngineErrorCode =
  | "not-installed"
  | "no-browser"
  | "invalid-project"
  | "render-failed"
  | "snapshot-failed"
  | "lint-failed"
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

import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { findBrowser } from "./browser.js";
import { describeError, type Runner, type RunResult, run, tail } from "./exec.js";
import { probeMedia } from "./media.js";
import {
  type AuditFinding,
  type AuditReport,
  EngineError,
  type EngineLintFinding,
  type EngineLintReport,
  type EngineProbe,
  type FindingSeverity,
  type FramesOptions,
  type FramesResult,
  type ProgressEvent,
  type ProgressSink,
  type Quality,
  type RenderEngine,
  type RenderOptions,
  type RenderResult,
  type SnapshotOptions,
  type SnapshotResult,
  type StillOptions,
  type StillResult,
} from "./types.js";

/** Maps our quality names to HyperFrames' own preset names. */
const QUALITY_PRESET: Record<Quality, string> = {
  draft: "draft",
  standard: "looks",
  high: "delivery",
};

/** The HyperFrames release this repo is tested against. Kept equal to package.json by a test. */
export const PINNED_ENGINE_VERSION = "0.9.104";

const MIN_RENDER_TIMEOUT_MS = 20 * 60_000;
/** Allowance per frame when the film is long: a weak machine with one worker captures about one frame a second. */
const RENDER_MS_PER_FRAME = 1500;

/**
 * How long a render may run before it is stopped. A fixed limit killed long masters (3168 frames
 * on one worker needs about 21 minutes), so the limit grows with the number of frames.
 */
export function renderTimeoutMs(options: {
  fps?: number | undefined;
  startSec?: number | undefined;
  endSec?: number | undefined;
  timeoutMs?: number | undefined;
}): number {
  if (options.timeoutMs !== undefined) return options.timeoutMs;
  const fps = options.fps ?? 30;
  const span = (options.endSec ?? 0) - (options.startSec ?? 0);
  const frames = span > 0 ? Math.ceil(span * fps) : 0;
  return Math.max(MIN_RENDER_TIMEOUT_MS, frames * RENDER_MS_PER_FRAME);
}

export interface HyperFramesEngineOptions {
  runner?: Runner | undefined;
  /** Path to the HyperFrames CLI entry file. Resolved from node_modules when omitted. */
  binPath?: string | undefined;
  /** Chrome or Chromium executable. Detected when omitted. */
  browserPath?: string | undefined;
  /** Environment the engine runs in. Defaults to process.env. */
  env?: NodeJS.ProcessEnv | undefined;
}

interface ResolvedBin {
  binPath: string;
  version: string;
}

/**
 * Environment for every HyperFrames call. Rule 1 (free forever, local, no network at
 * render time) means nothing may phone home, check for updates or reach a cloud service.
 */
export function engineEnvironment(
  base: NodeJS.ProcessEnv,
  browserPath: string | undefined,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...base,
    HYPERFRAMES_NO_TELEMETRY: "1",
    DO_NOT_TRACK: "1",
    HYPERFRAMES_NO_UPDATE_CHECK: "1",
    HYPERFRAMES_SKIP_SKILLS: "1",
  };
  delete env.HYPERFRAMES_API_KEY;
  if (browserPath) {
    env.HYPERFRAMES_BROWSER_PATH = browserPath;
    env.PUPPETEER_EXECUTABLE_PATH = browserPath;
  }
  return env;
}

function resolveBin(override: string | undefined): ResolvedBin | undefined {
  try {
    if (override) {
      return {
        binPath: override,
        version: readPackageVersion(dirname(dirname(override))) ?? "unknown",
      };
    }
    const require = createRequire(import.meta.url);
    const packageJson = require.resolve("hyperframes/package.json");
    const root = dirname(packageJson);
    const binPath = join(root, "bin", "hyperframes.mjs");
    if (!existsSync(binPath)) return undefined;
    return { binPath, version: readPackageVersion(root) ?? "unknown" };
  } catch {
    return undefined;
  }
}

function readPackageVersion(root: string): string | undefined {
  try {
    const parsed = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      version?: string;
    };
    return parsed.version;
  } catch {
    return undefined;
  }
}

/** Parses the JSON document a command printed, even when log lines surround it. */
export function parseJsonOutput<T>(text: string): T | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) return undefined;
    try {
      return JSON.parse(trimmed.slice(start, end + 1)) as T;
    } catch {
      return undefined;
    }
  }
}

interface RawLintFinding {
  code?: string;
  severity?: string;
  message?: string;
  file?: string;
  line?: number;
  fixHint?: string;
}

interface RawLintReport {
  findings?: RawLintFinding[];
}

function toSeverity(value: string | undefined): FindingSeverity {
  return value === "error" || value === "warning" ? value : "info";
}

interface RawIssue {
  severity?: string;
  code?: string;
  message?: string;
  time?: number;
  selector?: string;
}

type RawCheck = Partial<
  Record<"lint" | "runtime" | "layout" | "contrast", { findings?: RawIssue[]; issues?: RawIssue[] }>
>;

/** HyperFrames prints `@hf-progress {...}` lines. Turn them into progress events. */
export function parseProgressLine(line: string): ProgressEvent | undefined {
  const marker = "@hf-progress ";
  const at = line.indexOf(marker);
  if (at === -1) return undefined;
  try {
    const raw = JSON.parse(line.slice(at + marker.length)) as {
      code?: string;
      done?: number;
      total?: number;
      pct?: number;
    };
    if (!raw.code) return undefined;
    return {
      type: "progress",
      phase: raw.code,
      ...(raw.done !== undefined ? { done: raw.done } : {}),
      ...(raw.total !== undefined ? { total: raw.total } : {}),
      ...(raw.pct !== undefined ? { pct: raw.pct } : {}),
    };
  } catch {
    return undefined;
  }
}

function relayProgress(line: string, sink: ProgressSink): void {
  const event = parseProgressLine(line);
  if (event) sink(event);
}

export class HyperFramesEngine implements RenderEngine {
  readonly id = "hyperframes";
  readonly name = "HyperFrames";

  private readonly runner: Runner;
  private readonly binOverride: string | undefined;
  private readonly browserOverride: string | undefined;
  private readonly baseEnv: NodeJS.ProcessEnv;
  private fingerprintCache: string | undefined;

  constructor(options: HyperFramesEngineOptions = {}) {
    this.runner = options.runner ?? run;
    this.binOverride = options.binPath;
    this.browserOverride = options.browserPath;
    this.baseEnv = options.env ?? process.env;
  }

  async probe(): Promise<EngineProbe> {
    const issues: string[] = [];
    const bin = resolveBin(this.binOverride);
    if (!bin) issues.push("The hyperframes package is not installed. Run `pnpm install`.");

    const browser = this.browserOverride
      ? { path: this.browserOverride, source: "option" }
      : findBrowser();
    if (!browser) issues.push("No Chrome or Chromium was found.");

    return {
      id: this.id,
      name: this.name,
      version: bin?.version,
      available: issues.length === 0,
      issues,
      browser,
    };
  }

  async lint(projectDir: string): Promise<EngineLintReport> {
    const result = await this.exec(projectDir, ["lint", "--json"], 120_000);
    const parsed = parseJsonOutput<RawLintReport>(result.stdout);
    if (!parsed?.findings) {
      throw new EngineError(
        "lint-failed",
        "HyperFrames lint did not return a report.",
        tail(`${result.stdout}\n${result.stderr}`),
      );
    }
    const findings: EngineLintFinding[] = parsed.findings.map((f) => ({
      code: f.code ?? "unknown",
      severity: toSeverity(f.severity),
      message: f.message ?? "",
      file: f.file,
      line: f.line,
      fixHint: f.fixHint,
    }));
    const errorCount = findings.filter((f) => f.severity === "error").length;
    const warningCount = findings.filter((f) => f.severity === "warning").length;
    return { engine: this.id, ok: errorCount === 0, errorCount, warningCount, findings };
  }

  async snapshot(projectDir: string, options: SnapshotOptions): Promise<SnapshotResult> {
    if (options.atSec.length === 0) {
      throw new EngineError("snapshot-failed", "snapshot needs at least one time");
    }
    const args = ["snapshot", "--json", "--no-end", "--at", options.atSec.join(",")];
    if (options.outDir) args.push("--output", resolve(options.outDir));
    const result = await this.exec(projectDir, args, options.timeoutMs ?? 180_000);
    const parsed = parseJsonOutput<{
      frames?: { path: string; time: number }[];
      contactSheets?: string[];
    }>(result.stdout);
    if (result.code !== 0 || !parsed?.frames) {
      throw new EngineError(
        "snapshot-failed",
        "HyperFrames could not capture the requested frames.",
        tail(`${result.stdout}\n${result.stderr}`),
      );
    }
    return {
      frames: parsed.frames.map((f) => ({ timeSec: f.time, path: f.path })),
      contactSheet: parsed.contactSheets?.[0],
    };
  }

  async renderVideo(projectDir: string, options: RenderOptions): Promise<RenderResult> {
    const bin = this.requireBin();
    const output = resolve(options.output);
    await mkdir(dirname(output), { recursive: true });

    const args = [
      "render",
      "--output",
      output,
      "--quality",
      QUALITY_PRESET[options.quality ?? "standard"],
    ];
    if (options.fps !== undefined) args.push("--fps", String(options.fps));
    if (options.format) args.push("--format", options.format);
    if (options.workers !== undefined) args.push("--workers", String(options.workers));
    if (options.startSec !== undefined) args.push("--start", String(options.startSec));
    if (options.endSec !== undefined) args.push("--end", String(options.endSec));
    if (options.strict ?? true) args.push("--strict");

    const started = Date.now();
    const result = await this.exec(projectDir, args, renderTimeoutMs(options), options.onProgress);
    if (result.timedOut) {
      throw new EngineError("timeout", "The render timed out.", tail(result.stderr));
    }
    if (result.code !== 0 || !existsSync(output)) {
      throw new EngineError(
        "render-failed",
        "HyperFrames could not render the project.",
        tail(`${result.stdout}\n${result.stderr}`, 20),
      );
    }
    const media = await probeMedia(output, this.runner);
    return {
      engine: this.id,
      engineVersion: bin.version,
      output,
      wallMs: Date.now() - started,
      media,
    };
  }

  async renderFrames(projectDir: string, options: FramesOptions): Promise<FramesResult> {
    const bin = this.requireBin();
    const outDir = resolve(options.outDir);
    await rm(outDir, { recursive: true, force: true });
    await mkdir(dirname(outDir), { recursive: true });

    const args = ["render", "--format", "png-sequence", "--output", outDir];
    if (options.fps !== undefined) args.push("--fps", String(options.fps));
    if (options.workers !== undefined) args.push("--workers", String(options.workers));
    if (options.startSec !== undefined) args.push("--start", String(options.startSec));
    if (options.endSec !== undefined) args.push("--end", String(options.endSec));
    if (options.strict ?? true) args.push("--strict");

    const started = Date.now();
    const result = await this.exec(projectDir, args, renderTimeoutMs(options), options.onProgress);
    if (result.timedOut)
      throw new EngineError("timeout", "The render timed out.", tail(result.stderr));
    const files = existsSync(outDir)
      ? (await readdir(outDir)).filter((name) => /^frame_\d+\.png$/.test(name)).sort()
      : [];
    if (result.code !== 0 || files.length === 0) {
      throw new EngineError(
        "render-failed",
        "HyperFrames could not render the frames.",
        tail(`${result.stdout}\n${result.stderr}`, 20),
      );
    }
    if (
      options.fps !== undefined &&
      options.startSec !== undefined &&
      options.endSec !== undefined
    ) {
      const expected = Math.round((options.endSec - options.startSec) * options.fps);
      if (files.length !== expected) {
        throw new EngineError(
          "frame-count",
          `Expected ${expected} frames for ${options.startSec} s to ${options.endSec} s at ${options.fps} fps, but the engine produced ${files.length}.`,
        );
      }
    }
    const first = Number(/frame_(\d+)\.png/.exec(files[0] ?? "")?.[1] ?? 1);
    return {
      dir: outDir,
      pattern: "frame_%06d.png",
      firstIndex: first,
      frameCount: files.length,
      wallMs: Date.now() - started,
      engineVersion: bin.version,
    };
  }

  async renderStill(projectDir: string, options: StillOptions): Promise<StillResult> {
    const output = resolve(options.output);
    const scratch = `${output}.frames`;
    const started = Date.now();
    try {
      const frames = await this.renderFrames(projectDir, {
        outDir: scratch,
        startSec: options.atSec,
        endSec: options.atSec + 1 / options.fps,
        fps: options.fps,
        workers: 1,
        timeoutMs: options.timeoutMs,
        onProgress: options.onProgress,
      });
      await mkdir(dirname(output), { recursive: true });
      await copyFile(join(frames.dir, "frame_000001.png"), output);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
    return { output, atSec: options.atSec, wallMs: Date.now() - started };
  }

  async fingerprint(): Promise<string> {
    if (this.fingerprintCache) return this.fingerprintCache;
    const bin = resolveBin(this.binOverride);
    const browser = this.browserOverride ?? findBrowser()?.path;
    let chrome = "unknown";
    if (browser) {
      const result = await this.runner(browser, ["--version"], { timeoutMs: 20_000 });
      chrome = result.stdout.trim() || "unknown";
    }
    this.fingerprintCache = `${this.id}@${bin?.version ?? "none"}; ${chrome}`;
    return this.fingerprintCache;
  }

  async audit(projectDir: string, atSec: readonly number[]): Promise<AuditReport> {
    const args = ["check", "--json", "--no-cache", "--at", atSec.join(",")];
    const result = await this.exec(projectDir, args, 240_000);
    const parsed = parseJsonOutput<RawCheck>(result.stdout);
    if (!parsed) {
      throw new EngineError(
        "audit-failed",
        "The layout audit did not return a report.",
        tail(`${result.stdout}\n${result.stderr}`),
      );
    }
    const errors: AuditFinding[] = [];
    const warnings: AuditFinding[] = [];
    for (const section of ["lint", "runtime", "layout", "contrast"] as const) {
      const part = parsed[section];
      for (const issue of part?.findings ?? part?.issues ?? []) {
        if (issue.severity !== "error" && issue.severity !== "warning") continue;
        const finding: AuditFinding = {
          section,
          severity: issue.severity,
          code: issue.code ?? "unknown",
          message: issue.message ?? "",
          timeSec: issue.time,
          selector: issue.selector,
        };
        (issue.severity === "error" ? errors : warnings).push(finding);
      }
    }
    return { ok: errors.length === 0, errors, warnings };
  }

  private requireBin(): ResolvedBin {
    const bin = resolveBin(this.binOverride);
    if (!bin) {
      throw new EngineError("not-installed", "The hyperframes package is not installed.");
    }
    return bin;
  }

  private async exec(
    projectDir: string,
    args: string[],
    timeoutMs: number,
    onProgress?: ProgressSink,
  ): Promise<RunResult> {
    const bin = this.requireBin();
    const dir = resolve(projectDir);
    if (!existsSync(join(dir, "index.html"))) {
      throw new EngineError(
        "invalid-project",
        `No index.html in ${dir}. Is this a project folder?`,
      );
    }
    const browser = this.browserOverride ?? findBrowser()?.path;
    if (!browser) {
      throw new EngineError(
        "no-browser",
        "No Chrome or Chromium was found. Run `marketingagent doctor` for install steps.",
      );
    }
    try {
      return await this.runner(process.execPath, [bin.binPath, ...args], {
        cwd: dir,
        env: engineEnvironment(this.baseEnv, browser),
        timeoutMs,
        onLine: onProgress ? (line) => relayProgress(line, onProgress) : undefined,
      });
    } catch (error) {
      throw new EngineError("render-failed", describeError(error));
    }
  }
}

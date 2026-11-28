import { cpus, totalmem } from "node:os";
import { type BrowserDeps, browserCandidates, defaultBrowserDeps } from "./browser.js";
import { type Runner, run, tail } from "./exec.js";
import { HyperFramesEngine, PINNED_ENGINE_VERSION } from "./hyperframes.js";
import { PRODUCT } from "./product.js";
import type { EngineProbe } from "./types.js";

export type CheckStatus = "ok" | "warn" | "fail" | "info";

export interface DoctorCheck {
  id: string;
  label: string;
  status: CheckStatus;
  /** A failing required check makes the whole report not ok. */
  required: boolean;
  detail: string;
  version?: string | undefined;
  /** Commands or steps that fix the problem, for the current platform. */
  fix?: string[] | undefined;
}

export interface DoctorReport {
  ok: boolean;
  platform: NodeJS.Platform;
  arch: string;
  checks: DoctorCheck[];
  summary: { ok: number; warn: number; fail: number };
}

export interface Hardware {
  cores: number;
  totalMemBytes: number;
}

export interface DoctorOptions {
  runner?: Runner | undefined;
  platform?: NodeJS.Platform | undefined;
  arch?: string | undefined;
  nodeVersion?: string | undefined;
  hardware?: Hardware | undefined;
  browserDeps?: BrowserDeps | undefined;
  probeEngine?: (() => Promise<EngineProbe>) | undefined;
}

export const MIN_NODE_MAJOR = 22;
export const MIN_PYTHON = { major: 3, minor: 11 } as const;
export const MIN_FFMPEG_MAJOR = 5;

export type Version = [number, number, number];

export function parseVersion(text: string): Version | undefined {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

export function versionAtLeast(version: Version, min: { major: number; minor?: number }): boolean {
  if (version[0] !== min.major) return version[0] > min.major;
  return version[1] >= (min.minor ?? 0);
}

/** How many parallel browser workers this machine can carry without thrashing. */
export function recommendWorkers(hardware: Hardware): number {
  const gigabytes = hardware.totalMemBytes / 1024 ** 3;
  const byCpu = hardware.cores - 1;
  const byMemory = Math.floor(gigabytes / 1.5);
  return Math.max(1, Math.min(byCpu, byMemory, 6));
}

type FixTable = Partial<Record<NodeJS.Platform, string[]>> & { default: string[] };

function fixFor(table: FixTable, platform: NodeJS.Platform): string[] {
  return table[platform] ?? table.default;
}

const FIX = {
  node: {
    darwin: ["brew install node@22", "or install nvm, then: nvm install 22"],
    win32: [
      "winget install OpenJS.NodeJS.LTS",
      "or download Node 22 or newer from https://nodejs.org",
    ],
    default: [
      "Install nvm (https://github.com/nvm-sh/nvm), then: nvm install 22",
      "or use your package manager to install Node 22 or newer",
    ],
  },
  pnpm: {
    default: [
      "corepack enable",
      "corepack prepare pnpm@10.28.0 --activate",
      "or: npm install -g pnpm@10.28.0",
    ],
  },
  browser: {
    darwin: ["brew install --cask google-chrome"],
    win32: ["winget install Google.Chrome"],
    default: [
      "sudo apt-get install -y chromium (Debian, Ubuntu) or install Google Chrome",
      "Already installed somewhere unusual? Set CHROME_PATH to the executable.",
    ],
  },
  ffmpeg: {
    darwin: ["brew install ffmpeg"],
    win32: ["winget install Gyan.FFmpeg", "then open a new terminal so PATH updates"],
    default: ["sudo apt-get install -y ffmpeg", "or use your distribution's package manager"],
  },
  python: {
    default: [
      "uv python install 3.11",
      "Python is only needed for local voice and music (optional).",
    ],
  },
  uv: {
    darwin: ["brew install uv"],
    win32: ['powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"'],
    default: ["curl -LsSf https://astral.sh/uv/install.sh | sh"],
  },
  install: { default: ["Run `pnpm install` in the MarketingAgent repository."] },
} satisfies Record<string, FixTable>;

async function versionOf(
  runner: Runner,
  command: string,
  args: string[],
): Promise<{ ok: boolean; text: string }> {
  const result = await runner(command, args, { timeoutMs: 20_000 });
  const ok = !result.spawnError && result.code === 0;
  return { ok, text: `${result.stdout}\n${result.stderr}`.trim() };
}

export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
  const runner = options.runner ?? run;
  const platform = options.platform ?? process.platform;
  const hardware = options.hardware ?? { cores: cpus().length, totalMemBytes: totalmem() };
  const checks: DoctorCheck[] = [];

  checks.push(checkNode(options.nodeVersion ?? process.versions.node, platform));
  checks.push(await checkPnpm(runner, platform));
  checks.push(checkBrowser(options.browserDeps, platform));
  checks.push(...(await checkFfmpeg(runner, platform)));
  checks.push(await checkEngine(options.probeEngine));
  checks.push(...(await checkPython(runner, platform)));
  checks.push(checkHardware(hardware));

  const summary = { ok: 0, warn: 0, fail: 0 };
  for (const check of checks) {
    if (check.status === "ok") summary.ok += 1;
    else if (check.status === "warn") summary.warn += 1;
    else if (check.status === "fail") summary.fail += 1;
  }
  return {
    ok: checks.every((check) => !(check.required && check.status === "fail")),
    platform,
    arch: options.arch ?? process.arch,
    checks,
    summary,
  };
}

function checkNode(version: string, platform: NodeJS.Platform): DoctorCheck {
  const parsed = parseVersion(version);
  const good = parsed ? versionAtLeast(parsed, { major: MIN_NODE_MAJOR }) : false;
  return {
    id: "node",
    label: "Node.js",
    status: good ? "ok" : "fail",
    required: true,
    version,
    detail: good
      ? `Node ${version}`
      : `Node ${version} is too old. ${PRODUCT.name} needs Node ${MIN_NODE_MAJOR} or newer.`,
    fix: good ? undefined : fixFor(FIX.node, platform),
  };
}

async function checkPnpm(runner: Runner, platform: NodeJS.Platform): Promise<DoctorCheck> {
  const command = platform === "win32" ? "pnpm.cmd" : "pnpm";
  const result = await versionOf(runner, command, ["--version"]);
  const version = result.ok ? parseVersion(result.text) : undefined;
  if (!version) {
    return {
      id: "pnpm",
      label: "pnpm",
      status: "warn",
      required: false,
      detail: "pnpm was not found. It is only needed to develop or build this repository.",
      fix: fixFor(FIX.pnpm, platform),
    };
  }
  return {
    id: "pnpm",
    label: "pnpm",
    status: "ok",
    required: false,
    version: version.join("."),
    detail: `pnpm ${version.join(".")}`,
  };
}

function checkBrowser(deps: BrowserDeps | undefined, platform: NodeJS.Platform): DoctorCheck {
  const candidates = browserCandidates(deps ?? defaultBrowserDeps());
  const best = candidates[0];
  if (!best) {
    return {
      id: "browser",
      label: "Chrome or Chromium",
      status: "fail",
      required: true,
      detail: "No Chrome or Chromium was found. Rendering needs one.",
      fix: fixFor(FIX.browser, platform),
    };
  }
  return {
    id: "browser",
    label: "Chrome or Chromium",
    status: "ok",
    required: true,
    detail: `${best.path} (found via ${best.source})`,
  };
}

async function checkFfmpeg(runner: Runner, platform: NodeJS.Platform): Promise<DoctorCheck[]> {
  const out: DoctorCheck[] = [];
  for (const tool of ["ffmpeg", "ffprobe"] as const) {
    const result = await versionOf(runner, tool, ["-version"]);
    const first = result.text.split(/\r?\n/)[0] ?? "";
    const version = result.ok ? parseVersion(first) : undefined;
    if (!result.ok) {
      out.push({
        id: tool,
        label: tool === "ffmpeg" ? "FFmpeg" : "FFprobe",
        status: "fail",
        required: true,
        detail: `${tool} was not found on PATH.`,
        fix: fixFor(FIX.ffmpeg, platform),
      });
      continue;
    }
    if (!version) {
      out.push({
        id: tool,
        label: tool === "ffmpeg" ? "FFmpeg" : "FFprobe",
        status: "warn",
        required: true,
        detail: `${tool} runs but its version could not be read: ${tail(first, 1)}`,
      });
      continue;
    }
    const tooOld = version[0] < MIN_FFMPEG_MAJOR;
    out.push({
      id: tool,
      label: tool === "ffmpeg" ? "FFmpeg" : "FFprobe",
      status: tooOld ? "fail" : "ok",
      required: true,
      version: version.join("."),
      detail: tooOld
        ? `${tool} ${version.join(".")} is too old. Version ${MIN_FFMPEG_MAJOR} or newer is needed.`
        : `${tool} ${version.join(".")}`,
      fix: tooOld ? fixFor(FIX.ffmpeg, platform) : undefined,
    });
  }
  return out;
}

async function checkEngine(probe: DoctorOptions["probeEngine"]): Promise<DoctorCheck> {
  const result = await (probe ?? (() => new HyperFramesEngine().probe()))();
  if (!result.version) {
    return {
      id: "engine",
      label: "Render engine (HyperFrames)",
      status: "fail",
      required: true,
      detail: "The HyperFrames render engine is not installed.",
      fix: FIX.install.default,
    };
  }
  const pinned = result.version === PINNED_ENGINE_VERSION;
  return {
    id: "engine",
    label: "Render engine (HyperFrames)",
    status: pinned ? "ok" : "warn",
    required: true,
    version: result.version,
    detail: pinned
      ? `HyperFrames ${result.version}`
      : `HyperFrames ${result.version} is installed but ${PINNED_ENGINE_VERSION} is what this release is tested with.`,
    fix: pinned ? undefined : FIX.install.default,
  };
}

async function checkPython(runner: Runner, platform: NodeJS.Platform): Promise<DoctorCheck[]> {
  const candidates: [string, string[]][] = [
    ["python3.12", ["--version"]],
    ["python3.11", ["--version"]],
    ["python3", ["--version"]],
    ["python", ["--version"]],
    ...(platform === "win32" ? ([["py", ["-3", "--version"]]] as [string, string[]][]) : []),
  ];
  let python: DoctorCheck | undefined;
  let seen: string | undefined;
  for (const [command, args] of candidates) {
    const result = await versionOf(runner, command, args);
    const version = result.ok ? parseVersion(result.text) : undefined;
    if (!version) continue;
    seen ??= `${command} ${version.join(".")}`;
    if (versionAtLeast(version, MIN_PYTHON)) {
      python = {
        id: "python",
        label: "Python",
        status: "ok",
        required: false,
        version: version.join("."),
        detail: `${command} ${version.join(".")} (for local voice and music)`,
      };
      break;
    }
  }
  python ??= {
    id: "python",
    label: "Python",
    status: "warn",
    required: false,
    detail: seen
      ? `Found ${seen}, but local voice and music need Python ${MIN_PYTHON.major}.${MIN_PYTHON.minor} or newer.`
      : "Python was not found. It is only needed for local voice and music.",
    fix: fixFor(FIX.python, platform),
  };

  const uvResult = await versionOf(runner, "uv", ["--version"]);
  const uvVersion = uvResult.ok ? parseVersion(uvResult.text) : undefined;
  const uv: DoctorCheck = uvVersion
    ? {
        id: "uv",
        label: "uv",
        status: "ok",
        required: false,
        version: uvVersion.join("."),
        detail: `uv ${uvVersion.join(".")} (manages the Python audio tools)`,
      }
    : {
        id: "uv",
        label: "uv",
        status: "warn",
        required: false,
        detail: "uv was not found. It installs the optional Python audio tools.",
        fix: fixFor(FIX.uv, platform),
      };
  return [python, uv];
}

function checkHardware(hardware: Hardware): DoctorCheck {
  const gigabytes = hardware.totalMemBytes / 1024 ** 3;
  const workers = recommendWorkers(hardware);
  const weak = hardware.cores < 2 || gigabytes < 3;
  return {
    id: "hardware",
    label: "Hardware",
    status: weak ? "warn" : "info",
    required: false,
    detail: `${hardware.cores} CPU cores, ${gigabytes.toFixed(1)} GB memory. Recommended render workers: ${workers}. No GPU is required.`,
    fix: weak
      ? ["Rendering will work but slowly. Use --quality draft while iterating and --workers 1."]
      : undefined,
  };
}

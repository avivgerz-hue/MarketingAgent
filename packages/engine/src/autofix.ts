import type { DoctorReport } from "./doctor.js";
import { type Runner, run } from "./exec.js";

export interface FixStep {
  /** The doctor check this step is for. */
  check: string;
  label: string;
  command: string;
  args: string[];
}

export interface FixSkip {
  check: string;
  reason: string;
}

export interface FixPlan {
  steps: FixStep[];
  skipped: FixSkip[];
}

export interface FixEnvironment {
  platform: NodeJS.Platform;
  /** True when running as root (or an administrator), so system package installs can work. */
  root: boolean;
  /** Commands found on PATH, for example "brew", "winget", "apt-get", "corepack". */
  available: ReadonlySet<string>;
}

const PNPM_VERSION = "10.28.0";

/**
 * Turns a doctor report into the commands that can fix it without asking anything. Only package
 * manager installs and corepack are used. Node itself is never replaced, and nothing needing a
 * password is attempted: those lines are reported as skipped, with the manual fix from doctor.
 */
export function planFixes(report: DoctorReport, env: FixEnvironment): FixPlan {
  const steps: FixStep[] = [];
  const skipped: FixSkip[] = [];
  const planned = new Set<string>();

  const systemInstall = (
    check: string,
    label: string,
    pkg: { apt: string; brew: string[]; winget: string },
  ) => {
    const key = `${label}`;
    if (planned.has(key)) return;
    planned.add(key);
    if (env.platform === "darwin") {
      if (!env.available.has("brew"))
        return void skipped.push({ check, reason: "Homebrew is not installed (https://brew.sh)." });
      steps.push({ check, label, command: "brew", args: ["install", ...pkg.brew] });
    } else if (env.platform === "win32") {
      if (!env.available.has("winget"))
        return void skipped.push({ check, reason: "winget is not available." });
      steps.push({
        check,
        label,
        command: "winget",
        args: [
          "install",
          "--id",
          pkg.winget,
          "-e",
          "--accept-source-agreements",
          "--accept-package-agreements",
        ],
      });
    } else if (env.available.has("apt-get") && env.root) {
      steps.push({ check, label, command: "apt-get", args: ["install", "-y", pkg.apt] });
    } else if (env.available.has("apt-get")) {
      skipped.push({
        check,
        reason: `Needs administrator rights: run \`sudo apt-get install -y ${pkg.apt}\`.`,
      });
    } else {
      skipped.push({ check, reason: "Install it with your distribution's package manager." });
    }
  };

  for (const check of report.checks) {
    if (check.status !== "fail" && !(check.status === "warn" && check.id === "pnpm")) continue;
    switch (check.id) {
      case "ffmpeg":
      case "ffprobe":
        systemInstall(check.id, "FFmpeg", {
          apt: "ffmpeg",
          brew: ["ffmpeg"],
          winget: "Gyan.FFmpeg",
        });
        break;
      case "browser":
        systemInstall(check.id, "Chromium", {
          apt: "chromium",
          brew: ["--cask", "google-chrome"],
          winget: "Google.Chrome",
        });
        break;
      case "pnpm":
        if (env.available.has("corepack"))
          steps.push({
            check: "pnpm",
            label: "pnpm",
            command: "corepack",
            args: ["prepare", `pnpm@${PNPM_VERSION}`, "--activate"],
          });
        else
          skipped.push({ check: "pnpm", reason: `Run \`npm install -g pnpm@${PNPM_VERSION}\`.` });
        break;
      case "node":
        skipped.push({
          check: "node",
          reason:
            "Node is never replaced automatically. Install Node 22 or newer (see the fix lines above).",
        });
        break;
      default:
        skipped.push({ check: check.id, reason: "No automatic fix. See the fix lines above." });
    }
  }
  return { steps, skipped };
}

/** Which of these commands can be run here. */
export async function findCommands(
  names: readonly string[],
  runner: Runner = run,
  platform: NodeJS.Platform = process.platform,
): Promise<Set<string>> {
  const finder = platform === "win32" ? ["where", [] as string[]] : ["sh", ["-c"]];
  const found = new Set<string>();
  await Promise.all(
    names.map(async (name) => {
      const result =
        platform === "win32"
          ? await runner("where", [name], { timeoutMs: 10_000 })
          : await runner(finder[0] as string, [...(finder[1] as string[]), `command -v ${name}`], {
              timeoutMs: 10_000,
            });
      if (!result.spawnError && result.code === 0) found.add(name);
    }),
  );
  return found;
}

export interface FixResult {
  step: FixStep;
  ok: boolean;
  /** The end of the tool's output when it failed. */
  detail: string;
}

export async function applyFixes(plan: FixPlan, runner: Runner = run): Promise<FixResult[]> {
  const results: FixResult[] = [];
  for (const step of plan.steps) {
    const out = await runner(step.command, step.args, { timeoutMs: 15 * 60_000 });
    const ok = !out.spawnError && out.code === 0;
    results.push({
      step,
      ok,
      detail: ok ? "" : `${out.stderr || out.stdout}`.trim().split(/\r?\n/).slice(-3).join("\n"),
    });
  }
  return results;
}

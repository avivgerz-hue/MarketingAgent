import { describe, expect, it } from "vitest";
import { type DoctorReport, planFixes } from "../src/index.js";

function report(
  checks: { id: string; status: "ok" | "warn" | "fail" }[],
  platform: NodeJS.Platform,
): DoctorReport {
  return {
    ok: !checks.some((c) => c.status === "fail"),
    platform,
    arch: "x64",
    summary: { ok: 0, warn: 0, fail: 0 },
    checks: checks.map((c) => ({ ...c, label: c.id, required: true, detail: "" })),
  };
}
const env = (platform: NodeJS.Platform, root: boolean, ...have: string[]) => ({
  platform,
  root,
  available: new Set(have),
});

describe("planFixes", () => {
  const missing = [
    { id: "ffmpeg", status: "fail" as const },
    { id: "ffprobe", status: "fail" as const },
    { id: "browser", status: "fail" as const },
  ];
  it("installs FFmpeg once and a browser with brew on macOS", () => {
    const plan = planFixes(report(missing, "darwin"), env("darwin", false, "brew"));
    expect(plan.steps.map((s) => [s.command, ...s.args])).toEqual([
      ["brew", "install", "ffmpeg"],
      ["brew", "install", "--cask", "google-chrome"],
    ]);
  });
  it("uses winget on Windows and says so when it is missing", () => {
    const plan = planFixes(report(missing, "win32"), env("win32", false, "winget"));
    expect(plan.steps.map((s) => s.args[2])).toEqual(["Gyan.FFmpeg", "Google.Chrome"]);
    expect(planFixes(report(missing, "win32"), env("win32", false)).skipped).toHaveLength(2);
  });
  it("runs apt-get only as root, otherwise tells the user the exact sudo line", () => {
    expect(planFixes(report(missing, "linux"), env("linux", true, "apt-get")).steps).toHaveLength(
      2,
    );
    const plan = planFixes(report(missing, "linux"), env("linux", false, "apt-get"));
    expect(plan.steps).toEqual([]);
    expect(plan.skipped[0]?.reason).toContain("sudo apt-get install -y ffmpeg");
  });
  it("never replaces Node and activates pnpm through corepack", () => {
    const plan = planFixes(
      report(
        [
          { id: "node", status: "fail" },
          { id: "pnpm", status: "warn" },
        ],
        "linux",
      ),
      env("linux", true, "corepack"),
    );
    expect(plan.steps).toEqual([
      {
        check: "pnpm",
        label: "pnpm",
        command: "corepack",
        args: ["prepare", "pnpm@10.28.0", "--activate"],
      },
    ]);
    expect(plan.skipped[0]?.check).toBe("node");
  });
  it("does nothing for a healthy machine", () => {
    expect(
      planFixes(report([{ id: "node", status: "ok" }], "linux"), env("linux", true)).steps,
    ).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  type BrowserDeps,
  type DoctorOptions,
  parseVersion,
  type Runner,
  type RunResult,
  recommendWorkers,
  runDoctor,
  versionAtLeast,
} from "../src/index.js";

const ok = (stdout: string): RunResult => ({
  command: "",
  args: [],
  code: 0,
  signal: null,
  stdout,
  stderr: "",
  durationMs: 1,
  timedOut: false,
});
const missing: RunResult = { ...ok(""), code: null, spawnError: "spawn ENOENT" };

function fakeRunner(tools: Record<string, string>): Runner {
  return async (command) => {
    const text = tools[command];
    return text === undefined ? missing : ok(text);
  };
}

const GOOD_TOOLS = {
  pnpm: "10.28.0",
  "pnpm.cmd": "10.28.0",
  ffmpeg: "ffmpeg version 6.1.1-3ubuntu5 Copyright",
  ffprobe: "ffprobe version 6.1.1-3ubuntu5 Copyright",
  "python3.12": "Python 3.12.3",
  uv: "uv 0.11.32",
};

const browserDeps = (present: boolean): BrowserDeps => ({
  env: { CHROME_PATH: "/x/chrome" },
  platform: "linux",
  isExecutable: (path) => present && path === "/x/chrome",
  listDir: () => [],
  home: "/h",
});

const base = (overrides: Partial<DoctorOptions> = {}): DoctorOptions => ({
  runner: fakeRunner(GOOD_TOOLS),
  platform: "linux",
  nodeVersion: "22.4.0",
  hardware: { cores: 8, totalMemBytes: 16 * 1024 ** 3 },
  browserDeps: browserDeps(true),
  probeEngine: async () => ({
    id: "hyperframes",
    name: "HyperFrames",
    version: "0.9.104",
    available: true,
    issues: [],
  }),
  ...overrides,
});

const byId = (report: Awaited<ReturnType<typeof runDoctor>>, id: string) => {
  const check = report.checks.find((c) => c.id === id);
  if (!check) throw new Error(`no check ${id}`);
  return check;
};

describe("doctor", () => {
  it("is ok when everything is present", async () => {
    const report = await runDoctor(base());
    expect(report.ok).toBe(true);
    expect(report.summary.fail).toBe(0);
    expect(report.checks.map((c) => c.id)).toEqual([
      "node",
      "pnpm",
      "browser",
      "ffmpeg",
      "ffprobe",
      "engine",
      "python",
      "uv",
      "hardware",
    ]);
  });

  it("fails on old Node with install steps for the platform", async () => {
    const linux = await runDoctor(base({ nodeVersion: "20.11.0" }));
    expect(linux.ok).toBe(false);
    expect(byId(linux, "node").status).toBe("fail");
    expect(byId(linux, "node").fix?.join(" ")).toContain("nvm");
    const mac = await runDoctor(base({ nodeVersion: "20.11.0", platform: "darwin" }));
    expect(byId(mac, "node").fix?.join(" ")).toContain("brew");
    const win = await runDoctor(base({ nodeVersion: "20.11.0", platform: "win32" }));
    expect(byId(win, "node").fix?.join(" ")).toContain("winget");
  });

  it("fails when Chrome is missing, with a fix", async () => {
    const report = await runDoctor(base({ browserDeps: browserDeps(false) }));
    expect(report.ok).toBe(false);
    expect(byId(report, "browser").status).toBe("fail");
    expect(byId(report, "browser").fix?.length).toBeGreaterThan(0);
  });

  it("fails when FFmpeg is missing or too old", async () => {
    const gone = await runDoctor(
      base({ runner: fakeRunner({ ...GOOD_TOOLS, ffmpeg: undefined as never }) }),
    );
    expect(byId(gone, "ffmpeg").status).toBe("fail");
    expect(gone.ok).toBe(false);
    const old = await runDoctor(
      base({ runner: fakeRunner({ ...GOOD_TOOLS, ffmpeg: "ffmpeg version 4.2.7" }) }),
    );
    expect(byId(old, "ffmpeg").status).toBe("fail");
    expect(byId(old, "ffmpeg").detail).toContain("too old");
  });

  it("only warns when Python, uv or pnpm are missing, because they are optional", async () => {
    const report = await runDoctor(
      base({ runner: fakeRunner({ ffmpeg: GOOD_TOOLS.ffmpeg, ffprobe: GOOD_TOOLS.ffprobe }) }),
    );
    expect(report.ok).toBe(true);
    expect(byId(report, "python").status).toBe("warn");
    expect(byId(report, "uv").status).toBe("warn");
    expect(byId(report, "pnpm").status).toBe("warn");
    expect(byId(report, "uv").fix?.[0]).toContain("astral.sh");
  });

  it("warns when Python is too old and says what it found", async () => {
    const report = await runDoctor(
      base({
        runner: fakeRunner({
          ...GOOD_TOOLS,
          "python3.12": undefined as never,
          python3: "Python 3.9.2",
        }),
      }),
    );
    expect(byId(report, "python").status).toBe("warn");
    expect(byId(report, "python").detail).toContain("3.9.2");
  });

  it("fails when the engine is not installed and warns on a different version", async () => {
    const none = await runDoctor(
      base({ probeEngine: async () => ({ id: "h", name: "H", available: false, issues: ["x"] }) }),
    );
    expect(byId(none, "engine").status).toBe("fail");
    const other = await runDoctor(
      base({
        probeEngine: async () => ({
          id: "h",
          name: "H",
          version: "0.1.0",
          available: true,
          issues: [],
        }),
      }),
    );
    expect(byId(other, "engine").status).toBe("warn");
    expect(other.ok).toBe(true);
  });

  it("warns on weak hardware and recommends one worker", async () => {
    const report = await runDoctor(base({ hardware: { cores: 1, totalMemBytes: 2 * 1024 ** 3 } }));
    expect(byId(report, "hardware").status).toBe("warn");
    expect(byId(report, "hardware").detail).toContain("workers: 1");
    expect(report.ok).toBe(true);
  });
});

describe("helpers", () => {
  it("parses versions out of noisy text", () => {
    expect(parseVersion("ffmpeg version n7.0.1-static")).toEqual([7, 0, 1]);
    expect(parseVersion("Python 3.11")).toEqual([3, 11, 0]);
    expect(parseVersion("nothing here")).toBeUndefined();
  });

  it("compares versions", () => {
    expect(versionAtLeast([22, 0, 0], { major: 22 })).toBe(true);
    expect(versionAtLeast([20, 9, 0], { major: 22 })).toBe(false);
    expect(versionAtLeast([3, 10, 9], { major: 3, minor: 11 })).toBe(false);
    expect(versionAtLeast([4, 0, 0], { major: 3, minor: 11 })).toBe(true);
  });

  it("recommends workers from cores and memory, never fewer than 1 or more than 6", () => {
    expect(recommendWorkers({ cores: 1, totalMemBytes: 1 * 1024 ** 3 })).toBe(1);
    expect(recommendWorkers({ cores: 4, totalMemBytes: 16 * 1024 ** 3 })).toBe(3);
    expect(recommendWorkers({ cores: 4, totalMemBytes: 3 * 1024 ** 3 })).toBe(2);
    expect(recommendWorkers({ cores: 64, totalMemBytes: 256 * 1024 ** 3 })).toBe(6);
  });
});

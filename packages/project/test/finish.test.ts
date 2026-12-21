import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunResult } from "@marketingagent/engine";
import { loadStylePack } from "@marketingagent/scenes";
import type { StylePack } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import {
  buildFinishGraph,
  encodeClip,
  finishStill,
  gradePath,
  makeGridVideo,
} from "../src/index.js";

const ok: RunResult = {
  code: 0,
  stdout: "",
  stderr: "",
  signal: null,
  timedOut: false,
} as RunResult;
function recorder() {
  const calls: string[][] = [];
  const runner = async (_cmd: string, args: readonly string[]) => {
    calls.push([...args]);
    return ok;
  };
  return { calls, runner: runner as never };
}

const input = (pack: StylePack, extra = {}) => ({
  pack,
  width: 1920,
  height: 1080,
  fps: 30,
  seed: 7,
  ...extra,
});

describe("finishing graph", () => {
  it("screens light in RGB, never on YUV color planes", () => {
    const g = buildFinishGraph(input(loadStylePack("cinematic-dark")))?.graph ?? "";
    expect(g.indexOf("format=gbrp")).toBeGreaterThanOrEqual(0);
    expect(g.indexOf("format=gbrp")).toBeLessThan(g.indexOf("blend=all_mode=screen"));
    expect(g.lastIndexOf("blend=all_mode=screen")).toBeLessThan(g.indexOf("format=yuv444p"));
    expect(g).not.toContain("format=rgb24");
    const swiss = buildFinishGraph(input(loadStylePack("swiss-minimal")))?.graph ?? "";
    expect(swiss).not.toContain("format=gbrp");
  });

  it("turns on exactly what the pack asks for, in the right order", () => {
    const cinematic = buildFinishGraph(input(loadStylePack("cinematic-dark")));
    expect(cinematic?.stages.map((s) => s.split(" ")[0])).toEqual([
      "grade",
      "bloom",
      "flare",
      "aberration",
      "light",
      "vignette",
      "gate",
      "grain",
    ]);
    const g = cinematic?.graph ?? "";
    expect(g.indexOf("lut3d")).toBeLessThan(g.indexOf("blend=all_mode=addition"));
    expect(g.indexOf("blend=all_mode=screen")).toBeLessThan(g.indexOf("vignette="));
    expect(g.indexOf("vignette=")).toBeLessThan(g.indexOf("noise="));
    expect(g).toMatch(/\[out\]$/);
    const swiss = buildFinishGraph(input(loadStylePack("swiss-minimal")));
    expect(swiss?.stages.map((s) => s.split(" ")[0])).toEqual(["grade", "grain"]);
  });

  it("is deterministic and carries a fixed noise seed", () => {
    const pack = loadStylePack("retro-synthwave");
    expect(buildFinishGraph(input(pack))?.graph).toBe(buildFinishGraph(input(pack))?.graph);
    expect(buildFinishGraph(input(pack))?.graph).toMatch(/all_seed=8/);
    expect(buildFinishGraph(input(pack, { seed: 12 }))?.graph).toMatch(/all_seed=13/);
  });

  it("returns nothing when every effect is off", () => {
    const pack = loadStylePack("swiss-minimal");
    const off = {
      ...pack,
      finish: { ...pack.finish, grain: 0, vignette: 0, aberration: 0, leaks: 0, grade: 0 },
    };
    expect(buildFinishGraph(input(off))).toBeUndefined();
  });

  it("a still starts its light leaks at the frame's own time and is written as rgb", () => {
    const pack = loadStylePack("retro-synthwave");
    const still = buildFinishGraph(input(pack, { startSec: 4.5, pixelFormat: "rgb24" }));
    expect(still?.graph).toContain("(T+4.5)");
    expect(still?.graph).toMatch(/format=rgb24\[out\]$/);
  });

  it("every pack has a generated grade table", () => {
    expect(gradePath(loadStylePack("whiteboard-sketch"))?.replace(/\\/g, "/")).toMatch(
      /whiteboard-sketch\/grade\.cube$/,
    );
  });
});

describe("encoding", () => {
  it("encodes plain frames without any blending", async () => {
    const { calls, runner } = recorder();
    await encodeClip("/f", 5, 30, 30, join(tmpdir(), "ma-finish-test", "o.mp4"), runner);
    const args = calls[0] ?? [];
    expect(args).toContain("-framerate");
    expect(args[args.indexOf("-framerate") + 1]).toBe("30");
    expect(args).not.toContain("-vf");
    expect(args[args.indexOf("-frames:v") + 1]).toBe("30");
  });

  it("blends sub-frames into numbered images first, then encodes them at the real rate", async () => {
    const { calls, runner } = recorder();
    await encodeClip("/f", 10, 24, 30, join(tmpdir(), "ma-finish-test", "o.mp4"), runner, {
      subframes: 4,
      window: 2,
    });
    expect(calls).toHaveLength(2);
    const [blend, encode] = [calls[0] ?? [], calls[1] ?? []];
    expect(blend[blend.indexOf("-framerate") + 1]).toBe("120");
    expect(blend[blend.indexOf("-start_number") + 1]).toBe("10");
    // The filter reads only this clip's sub-frames, so frames of the next clip never leak in.
    expect(blend[blend.indexOf("-vf") + 1]).toBe(
      "trim=end_frame=96,tmix=frames=2,select='eq(mod(n,4),1)'",
    );
    expect(blend).toContain("passthrough");
    expect(encode[encode.indexOf("-framerate") + 1]).toBe("30");
    expect(encode[encode.indexOf("-frames:v") + 1]).toBe("24");
    expect(encode).not.toContain("-vf");
  });

  it("finishes a still in place", async () => {
    const { calls, runner } = recorder();
    await finishStill("/tmp/x/a.png", "[0:v]null[out]", runner).catch(() => undefined);
    expect(calls[0]).toContain("-filter_complex");
  });
});

describe("grid video", () => {
  it("lays cells out in rows and columns with a header", async () => {
    const { calls, runner } = recorder();
    const size = await makeGridVideo(
      Array.from({ length: 12 }, (_, i) => ({
        file: `/v${i}.mp4`,
        label: `Style ${i}`,
        labelBackground: "#112233",
        labelColor: "#ffffff",
      })),
      join(tmpdir(), "ma-finish-test", "grid.mp4"),
      {
        columns: 4,
        cellWidth: 464,
        gap: 12,
        labelHeight: 40,
        headerHeight: 132,
        title: "One prompt",
        fps: 30,
        durationSec: 10,
        fontFile: "/f.ttf",
        background: "#0f0f10",
        titleColor: "#ffffff",
      },
      runner,
    );
    expect(size).toEqual({ width: 4 * (464 + 12), height: 3 * (262 + 40 + 12) + 132 });
    const graph = (calls[0] ?? [])[(calls[0] ?? []).indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("xstack=inputs=12");
    expect(graph).toContain("0_0|476_0|952_0|1428_0|0_314");
    expect(graph).toContain("One prompt");
    expect(graph.match(/drawtext/g)?.length).toBe(13);
    expect(calls[0]?.filter((a) => a === "-i")).toHaveLength(12);
  });
});

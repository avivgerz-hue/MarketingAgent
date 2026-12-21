import type { VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { compileFilm, hasErrors } from "../src/index.js";
import { film } from "./fixtures.js";

describe("clip footage", () => {
  const video: VideoJson = {
    ...film(),
    scenes: [
      {
        id: "a",
        duration: 2,
        layers: [
          {
            id: "footage",
            component: "clip",
            props: { dir: "assets/clips/x", count: 12, fps: 12 },
          },
        ],
      },
    ],
  };

  it("is played by the runtime: the plan drives every frame, so it is never a frozen still", () => {
    const result = compileFilm({
      video,
      aspect: "16:9",
      shortSide: 540,
      fps: 30,
      readAsset: () => new Uint8Array([1]),
    });
    expect(hasErrors(result.diagnostics)).toBe(false);
    const plan = JSON.stringify(result.scenes[0]?.plan({ id: "a", offsetSec: 0, durationSec: 2 }));
    expect(plan).toContain('"preset":"track"');
    expect(plan).toContain("[data-kf]");
  });
});

describe("clip camera", () => {
  const zoomed = (): VideoJson => ({
    ...film(),
    scenes: [
      {
        id: "a",
        duration: 2,
        layers: [
          {
            id: "footage",
            component: "clip",
            props: {
              dir: "assets/clips/x",
              count: 6,
              fps: 6,
              aspect: 1.7778,
              window: true,
              zooms: [{ t: 0.5, x: 0.6, y: 0, w: 0.4, h: 0.4 }],
            },
          },
        ],
      },
    ],
  });
  const size = (aspect: "16:9" | "9:16") => {
    const result = compileFilm({
      video: zoomed(),
      aspect,
      shortSide: 540,
      fps: 30,
      readAsset: () => new Uint8Array([1]),
    });
    expect(hasErrors(result.diagnostics)).toBe(false);
    const html = result.scenes[0]?.composition({ id: "a", offsetSec: 0, durationSec: 2 }) ?? "";
    const frame = html.match(/width:([\d.]+)px;height:([\d.]+)px;background-image/);
    return { w: Number(frame?.[1]), h: Number(frame?.[2]) };
  };

  it("keeps the recording's shape on a wide and on a tall frame", () => {
    for (const aspect of ["16:9", "9:16"] as const) {
      const picture = size(aspect);
      expect(picture.w / picture.h).toBeCloseTo(1.7778, 2);
    }
  });
});

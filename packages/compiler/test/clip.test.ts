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

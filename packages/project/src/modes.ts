import type { VideoJson } from "@marketingagent/schema";

export const RENDER_MODES = ["animatic", "draft", "master", "master-4k"] as const;
export type RenderMode = (typeof RENDER_MODES)[number];

export interface ModeSettings {
  mode: RenderMode;
  /** Pixels of the short side. */
  shortSide: number;
  fps: number;
  /** x264 quality for the final encode. Lower is better. */
  crf: number;
  preset: "veryfast" | "fast" | "medium" | "slow";
  /** Ceiling for the delivery file's bitrate in megabits per second. Film grain is incompressible, so without a cap a finished master can be ten times bigger than it needs to be. */
  maxrateMbps: number;
}

export class ModeError extends Error {
  override name = "ModeError";
}

/**
 * Draft is for iterating: 540p at 15 fps. Master is the delivery: 1080p at the film's own frame
 * rate (30 unless the film says 60). master-4k is the same at 2160p.
 */
export function modeSettings(
  mode: RenderMode,
  video: VideoJson,
  fpsOverride?: number,
): ModeSettings {
  if (
    fpsOverride !== undefined &&
    !(Number.isInteger(fpsOverride) && fpsOverride >= 1 && fpsOverride <= 120)
  ) {
    throw new ModeError(`--fps must be a whole number from 1 to 120, got ${fpsOverride}.`);
  }
  switch (mode) {
    case "animatic":
      return {
        mode,
        shortSide: 270,
        fps: fpsOverride ?? 10,
        crf: 30,
        preset: "veryfast",
        maxrateMbps: 4,
      };
    case "draft":
      return {
        mode,
        shortSide: 540,
        fps: fpsOverride ?? 15,
        crf: 26,
        preset: "veryfast",
        maxrateMbps: 8,
      };
    case "master":
      return {
        mode,
        shortSide: 1080,
        fps: fpsOverride ?? video.meta.fps,
        crf: 17,
        preset: "medium",
        maxrateMbps: 18,
      };
    case "master-4k":
      return {
        mode,
        shortSide: 2160,
        fps: fpsOverride ?? video.meta.fps,
        crf: 18,
        preset: "fast",
        maxrateMbps: 50,
      };
  }
}

export function parseMode(raw: string | undefined, fallback: RenderMode = "draft"): RenderMode {
  if (raw === undefined) return fallback;
  if ((RENDER_MODES as readonly string[]).includes(raw)) return raw as RenderMode;
  throw new ModeError(`The mode must be one of ${RENDER_MODES.join(", ")}, got "${raw}".`);
}

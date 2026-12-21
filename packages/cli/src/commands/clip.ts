import { mkdir, mkdtemp, readdir, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { PRODUCT, probeMedia, type Runner, tail } from "@marketingagent/engine";
import { changes, planZooms, trimIdle } from "@marketingagent/project";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

/** A clip layer holds at most this many frames (the schema says the same). */
const MAX_FRAMES = 600;
/** How many frames may be read when the still stretches are going to be cut out. */
const MAX_BEFORE_TRIM = 1800;
/** Width of the small grayscale copy the analysis reads. */
const SMALL = 160;

const frameName = (n: number) => `${String(n).padStart(4, "0")}.jpg`;

async function ffmpeg(runner: Runner, args: string[]): Promise<void> {
  const result = await runner("ffmpeg", ["-y", "-v", "error", ...args], { timeoutMs: 300_000 });
  if (result.spawnError) throw new UsageError(`ffmpeg could not start: ${result.spawnError}`);
  if (result.code !== 0) throw new UsageError(`ffmpeg failed: ${tail(result.stderr)}`);
}

/** The cut frames as small grayscale pictures, to see where they change. */
async function grayFrames(runner: Runner, dir: string, count: number, aspect: number) {
  const height = Math.max(2, Math.round(SMALL / aspect / 2) * 2);
  const tmp = await mkdtemp(join(tmpdir(), "ma-clip-"));
  try {
    const raw = join(tmp, "frames.gray");
    await ffmpeg(runner, [
      "-i",
      join(dir, "%04d.jpg"),
      "-vf",
      `scale=${SMALL}:${height},format=gray`,
      "-f",
      "rawvideo",
      raw,
    ]);
    return { width: SMALL, height, count, data: new Uint8Array(await readFile(raw)) };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** `clip`: cuts a piece of a real video into numbered frames that a `clip` layer plays by time. */
export const clipCommand: Command = {
  name: "clip",
  summary:
    "Cut a piece of a real video into numbered frames, ready for a clip layer: real footage inside a film, played by time so the render stays the same every run. It can cut out the still stretches of a screen recording and plan a camera that follows the action.",
  usage: `${PRODUCT.cli} clip <video> --out assets/clips/<name> [--from <s>] [--to <s>] [--fps 30] [--width <px>] [--trim-idle] [--auto-zoom] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    out: {
      type: "string",
      value: "<dir>",
      description: "Folder inside the project for the frames, for example assets/clips/demo.",
    },
    from: { type: "string", value: "<s>", description: "Start second. Default 0." },
    to: { type: "string", value: "<s>", description: "End second. Default: the end of the video." },
    fps: { type: "string", value: "<n>", description: "Frames per second to keep. Default 30." },
    width: {
      type: "string",
      value: "<px>",
      description:
        "Frame width, never wider than the video. Default 1280, or 1920 with --auto-zoom.",
    },
    "trim-idle": {
      type: "boolean",
      description: "Cut stretches where nothing happens down to 0.4 seconds.",
    },
    "auto-zoom": {
      type: "boolean",
      description: "Plan camera moves that go to where the recording changes.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const video = resolve(io.cwd, args.positionals[0] ?? "");
    const outRaw = stringOption(args, "out");
    if (!outRaw) throw new UsageError(`clip needs --out, for example --out assets/clips/demo.`);
    const out = resolve(io.cwd, outRaw);
    const info = await probeMedia(video, deps.runner);
    if (!info.video) throw new UsageError(`${video} has no picture to cut.`);
    const trim = boolOption(args, "trim-idle");
    const zoom = boolOption(args, "auto-zoom");
    const from = numberOption(args, "from") ?? 0;
    const to = Math.min(numberOption(args, "to") ?? info.durationSec, info.durationSec);
    const fps = numberOption(args, "fps") ?? 30;
    const width = Math.min(numberOption(args, "width") ?? (zoom ? 1920 : 1280), info.video.width);
    const aspect = Number((info.video.width / info.video.height).toFixed(4));
    if (!(to > from)) throw new UsageError(`--to (${to}) must be after --from (${from}).`);
    if (fps < 1 || fps > 60) throw new UsageError("--fps must be between 1 and 60.");
    const count = Math.floor((to - from) * fps);
    if (count < 2) throw new UsageError("That is fewer than two frames. Widen --from and --to.");
    const limit = trim ? MAX_BEFORE_TRIM : MAX_FRAMES;
    if (count > limit) {
      throw new UsageError(
        `That is ${count} frames. ${
          trim
            ? `With --trim-idle at most ${limit} are read`
            : `A clip layer holds at most ${limit}`
        }: shorten it or lower --fps.`,
      );
    }
    await mkdir(out, { recursive: true });
    for (const old of await readdir(out)) if (/^\d{4}\.jpg$/.test(old)) await rm(resolve(out, old));
    await ffmpeg(deps.runner, [
      "-ss",
      String(from),
      "-t",
      String(to - from),
      "-i",
      video,
      "-vf",
      `fps=${fps},scale=${2 * Math.round(width / 2)}:-2`,
      "-frames:v",
      String(count),
      "-q:v",
      "3",
      resolve(out, "%04d.jpg"),
    ]);
    const extracted = (await readdir(out)).filter((f) => /^\d{4}\.jpg$/.test(f)).length;

    let made = extracted;
    let activity = trim || zoom ? changes(await grayFrames(deps.runner, out, made, aspect)) : [];
    if (trim) {
      const keep = trimIdle(activity, fps);
      if (keep.length > MAX_FRAMES) {
        throw new UsageError(
          `${keep.length} frames are left after cutting the still stretches, and a clip layer holds at most ${MAX_FRAMES}: shorten it or lower --fps.`,
        );
      }
      // Ascending order: a kept frame only ever moves down, onto one already moved or dropped.
      for (const [to_, from_] of keep.entries()) {
        if (to_ !== from_)
          await rename(resolve(out, frameName(from_ + 1)), resolve(out, frameName(to_ + 1)));
      }
      for (let n = keep.length + 1; n <= extracted; n += 1) {
        await rm(resolve(out, frameName(n)), { force: true });
      }
      activity = keep.map((i) => activity[i]);
      made = keep.length;
    }
    const zooms = zoom ? planZooms(activity, fps) : [];

    const dir = relative(io.cwd, out) || ".";
    const props = { dir, count: made, fps, aspect, ...(zooms.length ? { zooms } : {}) };
    const layer = { component: "clip", props };
    const cut = (extracted - made) / fps;
    return {
      ok: true,
      data: {
        dir,
        count: made,
        fps,
        seconds: Number((made / fps).toFixed(2)),
        trimmedSeconds: Number(cut.toFixed(2)),
        zooms: zooms.length,
        layer,
      },
      text: [
        `${made} frames, ${(made / fps).toFixed(2)} s, in ${dir}`,
        ...(trim ? [`Cut ${cut.toFixed(2)} s where nothing happened.`] : []),
        ...(zoom
          ? [
              zooms.length
                ? `Planned ${zooms.length} camera moves.`
                : "No camera moves: the changes are small enough or spread over the whole screen.",
            ]
          : []),
        `Use: ${JSON.stringify(layer)}`,
        `Give the scene a duration of at least ${(made / fps).toFixed(1)} s. The footage holds on its last frame. Keep the folder out of git.`,
      ].join("\n"),
    };
  },
};

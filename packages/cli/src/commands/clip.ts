import { mkdir, readdir, rm } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { PRODUCT, probeMedia, tail } from "@marketingagent/engine";
import {
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

/** `clip`: cuts a piece of a real video into numbered frames that a `clip` layer plays by time. */
export const clipCommand: Command = {
  name: "clip",
  summary:
    "Cut a piece of a real video into numbered frames, ready for a clip layer: real footage inside a film, played by time so the render stays the same every run.",
  usage: `${PRODUCT.cli} clip <video> --out assets/clips/<name> [--from <s>] [--to <s>] [--fps 24] [--width 960] [--json]`,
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
    fps: { type: "string", value: "<n>", description: "Frames per second to keep. Default 24." },
    width: { type: "string", value: "<px>", description: "Frame width. Default 960." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const video = resolve(io.cwd, args.positionals[0] ?? "");
    const outRaw = stringOption(args, "out");
    if (!outRaw) throw new UsageError(`clip needs --out, for example --out assets/clips/demo.`);
    const out = resolve(io.cwd, outRaw);
    const info = await probeMedia(video, deps.runner);
    const from = numberOption(args, "from") ?? 0;
    const to = Math.min(numberOption(args, "to") ?? info.durationSec, info.durationSec);
    const fps = numberOption(args, "fps") ?? 24;
    const width = numberOption(args, "width") ?? 960;
    if (!(to > from)) throw new UsageError(`--to (${to}) must be after --from (${from}).`);
    if (fps < 1 || fps > 60) throw new UsageError("--fps must be between 1 and 60.");
    const count = Math.floor((to - from) * fps);
    if (count < 2) throw new UsageError("That is fewer than two frames. Widen --from and --to.");
    if (count > 600) {
      throw new UsageError(
        `That is ${count} frames. A clip layer holds at most 600: shorten it or lower --fps.`,
      );
    }
    await mkdir(out, { recursive: true });
    for (const old of await readdir(out)) if (/^\d{4}\.jpg$/.test(old)) await rm(resolve(out, old));
    const result = await deps.runner(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-ss",
        String(from),
        "-t",
        String(to - from),
        "-i",
        video,
        "-vf",
        `fps=${fps},scale=${Math.round(width)}:-2`,
        "-frames:v",
        String(count),
        "-q:v",
        "3",
        resolve(out, "%04d.jpg"),
      ],
      { timeoutMs: 300_000 },
    );
    if (result.spawnError) throw new UsageError(`ffmpeg could not start: ${result.spawnError}`);
    if (result.code !== 0) throw new UsageError(`ffmpeg failed: ${tail(result.stderr)}`);
    const made = (await readdir(out)).filter((f) => /^\d{4}\.jpg$/.test(f)).length;
    const dir = relative(io.cwd, out) || ".";
    const layer = { component: "clip", props: { dir, count: made, fps } };
    return {
      ok: true,
      data: { dir, count: made, fps, seconds: Number((made / fps).toFixed(2)), layer },
      text: [
        `${made} frames, ${(made / fps).toFixed(2)} s, in ${dir}`,
        `Use: ${JSON.stringify(layer)}`,
        "The footage holds on its last frame. Frames are about 40 KB each: keep the folder out of git.",
      ].join("\n"),
    };
  },
};

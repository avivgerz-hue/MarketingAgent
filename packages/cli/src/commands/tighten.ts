import { mkdir } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { PRODUCT, probeMedia, tail } from "@marketingagent/engine";
import { keepSpans, MAX_PIECES, parseSilences, tightenFilter } from "@marketingagent/project";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";

const AUDIO_ONLY = new Set([".wav", ".mp3", ".m4a", ".flac", ".ogg", ".opus"]);

/** `tighten`: cuts the pauses out of a recording of someone talking. */
export const tightenCommand: Command = {
  name: "tighten",
  summary:
    "Edit a real recording: cut the pauses out of someone talking, level the voice, and crop to 9:16 if asked. The original file is never changed.",
  usage: `${PRODUCT.cli} tighten <video|audio> --out <file> [--threshold -35] [--min-silence 0.6] [--pad 0.12] [--vertical] [--loudness -14] [--dry-run] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    out: { type: "string", value: "<file>", description: "Where to write the edit." },
    threshold: {
      type: "string",
      value: "<dB>",
      description: "Quieter than this is silence. Default -35. Raise it for a noisy room.",
    },
    "min-silence": {
      type: "string",
      value: "<s>",
      description: "Only pauses at least this long are cut. Default 0.6.",
    },
    pad: {
      type: "string",
      value: "<s>",
      description: "Air kept on each side of the speech. Default 0.12.",
    },
    vertical: { type: "boolean", description: "Center crop to 9:16 at 1080 by 1920." },
    loudness: {
      type: "string",
      value: "<LUFS>",
      description: "Target loudness. Default -14. Use 0 to leave the level alone.",
    },
    "dry-run": { type: "boolean", description: "Say what would be cut and write nothing." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const input = resolve(io.cwd, args.positionals[0] ?? "");
    const dry = boolOption(args, "dry-run");
    const outRaw = stringOption(args, "out");
    if (!dry && !outRaw)
      throw new UsageError("tighten needs --out <file>, or --dry-run to see the cuts.");
    const out = outRaw ? resolve(io.cwd, outRaw) : undefined;
    if (out === input) throw new UsageError("--out must not be the input. The original is kept.");
    const threshold = numberOption(args, "threshold") ?? -35;
    const minSilence = numberOption(args, "min-silence") ?? 0.6;
    const pad = numberOption(args, "pad") ?? 0.12;
    const loudness = numberOption(args, "loudness") ?? -14;
    if (threshold >= 0 || threshold < -90)
      throw new UsageError("--threshold is between -90 and 0.");
    if (minSilence < 0.1 || minSilence > 10)
      throw new UsageError("--min-silence is between 0.1 and 10.");
    if (pad < 0 || pad * 2 >= minSilence)
      throw new UsageError("--pad must be less than half of --min-silence.");
    if (loudness !== 0 && (loudness < -70 || loudness > -5))
      throw new UsageError("--loudness is between -70 and -5, or 0.");

    const info = await probeMedia(input, deps.runner);
    if (!info.audio) throw new UsageError(`${input} has no sound, so there are no pauses to find.`);
    const video = info.video !== undefined && !AUDIO_ONLY.has(extname(input).toLowerCase());
    const vertical = boolOption(args, "vertical");
    if (vertical && !video) throw new UsageError("--vertical needs a video.");

    const heard = await deps.runner(
      "ffmpeg",
      [
        "-hide_banner",
        "-nostats",
        "-i",
        input,
        "-vn",
        "-af",
        `silencedetect=noise=${threshold}dB:d=${minSilence}`,
        "-f",
        "null",
        "-",
      ],
      { timeoutMs: 600_000 },
    );
    if (heard.spawnError) throw new UsageError(`ffmpeg could not start: ${heard.spawnError}`);
    if (heard.code !== 0) throw new UsageError(`ffmpeg failed: ${tail(heard.stderr)}`);

    const duration = info.durationSec;
    const silences = parseSilences(heard.stderr, duration);
    const keep = keepSpans(silences, duration, pad);
    if (keep.length === 0)
      throw new UsageError(
        `All of it is quieter than ${threshold} dB. Lower --threshold, for example --threshold -50.`,
      );
    if (keep.length > MAX_PIECES)
      throw new UsageError(
        `That is ${keep.length} pieces, more than ${MAX_PIECES}. Raise --min-silence.`,
      );
    const kept = keep.reduce((sum, k) => sum + (k.end - k.start), 0);
    const removed = Math.max(0, duration - kept);
    const data = {
      input,
      ...(out ? { out } : {}),
      seconds: Number(duration.toFixed(2)),
      keptSeconds: Number(kept.toFixed(2)),
      removedSeconds: Number(removed.toFixed(2)),
      cuts: silences.length,
      pieces: keep,
    };
    const said = `${duration.toFixed(2)} s in, ${kept.toFixed(2)} s kept, ${removed.toFixed(2)} s of pauses in ${silences.length} places.`;
    if (dry || !out) return { ok: true, data, text: `${said}\nNothing was written (--dry-run).` };

    await mkdir(dirname(out), { recursive: true });
    const filter = tightenFilter(keep, {
      video,
      vertical,
      ...(loudness !== 0 ? { loudness } : {}),
    });
    const made = await deps.runner(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        input,
        "-filter_complex",
        filter,
        ...(video
          ? [
              "-map",
              "[v]",
              "-c:v",
              "libx264",
              "-crf",
              "18",
              "-preset",
              "medium",
              "-pix_fmt",
              "yuv420p",
            ]
          : []),
        "-map",
        "[a]",
        ...(AUDIO_ONLY.has(extname(out).toLowerCase()) ? [] : ["-c:a", "aac", "-b:a", "192k"]),
        "-movflags",
        "+faststart",
        out,
      ],
      { timeoutMs: 1_800_000 },
    );
    if (made.spawnError) throw new UsageError(`ffmpeg could not start: ${made.spawnError}`);
    if (made.code !== 0) throw new UsageError(`ffmpeg failed: ${tail(made.stderr)}`);
    const result = await probeMedia(out, deps.runner);
    return {
      ok: true,
      data: { ...data, outSeconds: Number(result.durationSec.toFixed(2)) },
      text: `${said}\nWrote ${out} (${result.durationSec.toFixed(2)} s). Listen to the cuts, or look: ${PRODUCT.cli} frames ${out} --sheet sheet.png`,
    };
  },
};

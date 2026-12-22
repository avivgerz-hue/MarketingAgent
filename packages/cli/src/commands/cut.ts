import { copyFile, link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { PRODUCT, probeMedia, tail } from "@marketingagent/engine";
import {
  CutError,
  type CutPlan,
  captionCues,
  encodePng,
  overlayBox,
  overlayFrames,
  overlayShapes,
  paintShapes,
  planCut,
  type Shape,
  type Transcript,
  toSrt,
} from "@marketingagent/project";
import { resolveStyle } from "@marketingagent/scenes";
import {
  boolOption,
  type Command,
  type CommandResult,
  type Deps,
  type IO,
  numberOption,
  type ParsedArgs,
  stringOption,
  UsageError,
} from "../types.js";
import { callAudio } from "./project-api.js";

const AUDIO_ONLY = new Set([".wav", ".mp3", ".m4a", ".flac", ".ogg", ".opus"]);
const SIZES = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as const;
type Aspect = keyof typeof SIZES;
/** Long enough to hide the click of a cut, too short to hear as a fade. */
const FADE = 0.012;
const MAX_PIECES = 600;

async function ffmpeg(deps: Deps, args: string[], cwd?: string): Promise<string> {
  const made = await deps.runner("ffmpeg", ["-hide_banner", "-y", ...args], {
    timeoutMs: 1_800_000,
    ...(cwd ? { cwd } : {}),
  });
  if (made.spawnError) throw new UsageError(`ffmpeg could not start: ${made.spawnError}`);
  if (made.code !== 0) throw new UsageError(`ffmpeg failed: ${tail(made.stderr)}`);
  return made.stderr;
}

/** "0.4,L3=0.2": where the crop looks, for the whole film and for single lines. */
export function parseFocus(spec: string | undefined): { all: number; lines: Map<string, number> } {
  const out = { all: 0.5, lines: new Map<string, number>() };
  for (const item of (spec ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const m = /^(?:(L\d+)=)?(\d*\.?\d+)$/.exec(item);
    const value = Number(m?.[2]);
    if (!m || value < 0 || value > 1)
      throw new UsageError(
        `--focus takes a number from 0 (left) to 1 (right), and L3=0.2 for one line. Not "${item}".`,
      );
    if (m[1]) out.lines.set(m[1], value);
    else out.all = value;
  }
  return out;
}

export interface Framing {
  size?: readonly [number, number] | undefined;
  focus: number;
  /** Above 1, the picture is pushed in, which hides a jump cut. */
  zoom: number;
  fps: number;
}

export function frameFilter({ size, focus, zoom, fps }: Framing): string {
  const rate = `fps=${fps}`;
  if (!size) {
    if (zoom === 1) return `${rate},scale='trunc(iw/2)*2':'trunc(ih/2)*2',setsar=1`;
    // Push in, then back to the source's own size.
    return `${rate},crop=w='trunc(iw/${zoom}/2)*2':h='trunc(ih/${zoom}/2)*2':x='(iw-ow)*${focus}':y='(ih-oh)*0.4',scale='trunc(iw*${zoom}/2)*2':'trunc(ih*${zoom}/2)*2',setsar=1`;
  }
  const [w, h] = size;
  const zw = Math.round((w * zoom) / 2) * 2;
  const zh = Math.round((h * zoom) / 2) * 2;
  return `${rate},scale=${zw}:${zh}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${w}:${h}:x='(iw-${w})*${focus}':y='(ih-${h})*0.4',setsar=1`;
}

/**
 * One transparent picture per frame of the film, in `dir`. Frames that look the same share one file.
 * Returns where on the picture they go.
 */
async function writeOverlay(
  dir: string,
  shapes: Shape[],
  canvas: { width: number; height: number },
  fps: number,
  seconds: number,
): Promise<{ x: number; y: number }> {
  await mkdir(dir);
  const box = overlayBox(shapes, canvas);
  const painted = new Map<Shape[], string>();
  for (const [n, state] of overlayFrames(shapes, fps, seconds).entries()) {
    const frame = join(dir, `f${String(n).padStart(6, "0")}.png`);
    const same = painted.get(state);
    if (same) {
      // Some disks have no hard links.
      await link(same, frame).catch(() => copyFile(same, frame));
    } else {
      await writeFile(frame, encodePng(paintShapes(state, box)));
      painted.set(state, frame);
    }
  }
  return box;
}

async function loudnessFilter(
  deps: Deps,
  inputs: string[],
  graph: string,
  label: string,
  target: number,
): Promise<string> {
  const base = `loudnorm=I=${target}:TP=-1.5:LRA=11`;
  const log = await ffmpeg(deps, [
    ...inputs,
    "-filter_complex",
    `${graph}[${label}]${base}:print_format=json[m]`,
    "-map",
    "[m]",
    "-f",
    "null",
    "-",
  ]);
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(log)?.[0];
  if (!json) return `${base},aresample=48000`;
  const m = JSON.parse(json) as Record<string, string>;
  if (
    ![m.input_i, m.input_tp, m.input_lra, m.input_thresh].every((v) => Number.isFinite(Number(v)))
  )
    return `${base},aresample=48000`;
  return `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;
}

async function readTranscript(path: string): Promise<Transcript> {
  let data: Transcript;
  try {
    data = JSON.parse(await readFile(path, "utf8")) as Transcript;
  } catch (error) {
    throw new UsageError(
      `Could not read the transcript ${path}: ${error instanceof Error ? error.message : error}`,
    );
  }
  if (!Array.isArray(data.words) || !Array.isArray(data.lines) || !Array.isArray(data.sounds))
    throw new UsageError(`${path} is not a transcript. Make one: ${PRODUCT.cli} transcribe`);
  return data;
}

async function makeMusic(
  args: ParsedArgs,
  io: IO,
  deps: Deps,
  seconds: number,
  work: string,
): Promise<string | undefined> {
  const file = stringOption(args, "music");
  const mood = stringOption(args, "music-mood");
  if (file && mood) throw new UsageError("Give --music or --music-mood, not both.");
  if (file) return resolve(io.cwd, file);
  if (!mood) return undefined;
  const out = join(work, "music.wav");
  await callAudio(
    { paths: { work } },
    "music",
    { mood, duration: seconds, out },
    { engine: deps.engine, runner: deps.runner },
  );
  return out;
}

/** `cut`: edits a recording by its transcript. */
export const cutCommand: Command = {
  name: "cut",
  summary:
    "Edit a recording by its words: keep or drop lines, remove fillers and long pauses, reorder highlights, crop to 9:16, burn captions in a style pack, add music. The original is never changed.",
  usage: `${PRODUCT.cli} cut <video|audio> --transcript <t.json> --out <file> [--keep L3,L7-L9] [--drop w12,L4,s1] [--fillers] [--max-pause 0.5] [--pad 0.12] [--aspect 9:16|1:1|16:9] [--focus 0.5,L3=0.2] [--punch 1.12] [--captions <pack>] [--title "Name|Role"] [--music <file>|--music-mood <mood>] [--loudness -14] [--dry-run] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    transcript: {
      type: "string",
      value: "<file>",
      description: "The transcript of this recording, from the transcribe command.",
    },
    out: { type: "string", value: "<file>", description: "Where to write the edit." },
    keep: {
      type: "string",
      value: "<list>",
      description: "Only these lines (L3), words (w12) or ranges, in the order written.",
    },
    drop: { type: "string", value: "<list>", description: "Remove these lines, words or sounds." },
    fillers: {
      type: "boolean",
      description: "Remove um and uh, and voice sounds that belong to no word.",
    },
    "max-pause": {
      type: "string",
      value: "<s>",
      description: "Longer pauses are shortened. Default 0.5.",
    },
    pad: { type: "string", value: "<s>", description: "Air kept around each cut. Default 0.12." },
    aspect: {
      type: "string",
      value: "<16:9|9:16|1:1>",
      description: "Crop to this shape at 1080p. Default: the source's own shape.",
    },
    focus: {
      type: "string",
      value: "<0-1>",
      description: "Where the crop looks, left to right. 0.5,L3=0.2 sets one line apart.",
    },
    punch: {
      type: "string",
      value: "<zoom>",
      description: "Push in on every other piece (1.05 to 1.3), to hide jump cuts.",
    },
    captions: {
      type: "string",
      value: "<pack>",
      description: "Burn in captions in this style pack's type and colors. Also writes an .srt.",
    },
    title: {
      type: "string",
      value: "<Name|Role>",
      description: "A name plate for the first seconds. Uses the captions pack.",
    },
    music: { type: "string", value: "<file>", description: "Music under the voice, ducked." },
    "music-mood": {
      type: "string",
      value: "<mood>",
      description: "Compose music of the right length in this mood (see music --list).",
    },
    loudness: {
      type: "string",
      value: "<LUFS>",
      description: "Target loudness. Default -14. Use 0 to leave the level alone.",
    },
    "dry-run": { type: "boolean", description: "Say what the edit would be and write nothing." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const input = resolve(io.cwd, args.positionals[0] ?? "");
    const dry = boolOption(args, "dry-run");
    const outRaw = stringOption(args, "out");
    const transcriptRaw = stringOption(args, "transcript");
    if (!transcriptRaw)
      throw new UsageError(
        `cut needs --transcript <file>. Make one: ${PRODUCT.cli} transcribe <recording> --out t.json`,
      );
    if (!dry && !outRaw)
      throw new UsageError("cut needs --out <file>, or --dry-run to see the edit.");
    const out = outRaw ? resolve(io.cwd, outRaw) : undefined;
    if (out === input) throw new UsageError("--out must not be the input. The original is kept.");
    const maxPause = numberOption(args, "max-pause") ?? 0.5;
    const pad = numberOption(args, "pad") ?? 0.12;
    const loudness = numberOption(args, "loudness") ?? -14;
    const punch = numberOption(args, "punch") ?? 1;
    const aspect = stringOption(args, "aspect") as Aspect | undefined;
    const pack = stringOption(args, "captions");
    const title = stringOption(args, "title");
    if (maxPause < 0.15 || maxPause > 10)
      throw new UsageError("--max-pause is between 0.15 and 10.");
    if (pad < 0 || pad * 2 > maxPause)
      throw new UsageError("--pad must be no more than half of --max-pause.");
    if (loudness !== 0 && (loudness < -70 || loudness > -5))
      throw new UsageError("--loudness is between -70 and -5, or 0.");
    if (punch !== 1 && (punch < 1.05 || punch > 1.3))
      throw new UsageError("--punch is between 1.05 and 1.3.");
    if (aspect && !(aspect in SIZES)) throw new UsageError("--aspect is 16:9, 9:16 or 1:1.");
    const focus = parseFocus(stringOption(args, "focus"));
    const style = resolveStyle(pack ?? "swiss-minimal");

    const info = await probeMedia(input, deps.runner);
    if (!info.audio)
      throw new UsageError(`${input} has no sound, so there are no words to cut by.`);
    const video = info.video !== undefined && !AUDIO_ONLY.has(extname(input).toLowerCase());
    if (!video && (aspect || pack || title || punch !== 1))
      throw new UsageError("--aspect, --captions, --title and --punch need a video.");
    const transcript = await readTranscript(resolve(io.cwd, transcriptRaw));
    if (Math.abs(transcript.duration - info.durationSec) > 0.5)
      throw new UsageError(
        `This transcript is of a ${transcript.duration.toFixed(1)} s recording, but the file is ${info.durationSec.toFixed(1)} s. Transcribe this file.`,
      );
    const fps = video ? Math.min(60, Math.max(1, Math.round(info.video?.fps || 30))) : 0;

    // A line with its own focus needs its own piece.
    const splitBefore = new Set<number>();
    for (const line of transcript.lines) {
      const before = transcript.lines.find((l) => l.last === line.first - 1);
      const mine = focus.lines.get(line.id) ?? focus.all;
      if (before && (focus.lines.get(before.id) ?? focus.all) !== mine)
        splitBefore.add(line.first - 1);
    }
    let plan: CutPlan;
    try {
      plan = planCut(transcript, {
        keep: stringOption(args, "keep"),
        drop: stringOption(args, "drop"),
        fillers: boolOption(args, "fillers"),
        maxPause,
        pad,
        fps,
        splitBefore,
      });
    } catch (error) {
      if (error instanceof CutError) throw new UsageError(error.message);
      throw error;
    }
    if (plan.pieces.length === 0) throw new UsageError("Nothing is left to keep.");
    if (plan.pieces.length > MAX_PIECES)
      throw new UsageError(`That is ${plan.pieces.length} cuts. Raise --max-pause.`);

    const script = plan.words.map((w) => w.text).join(" ");
    const data = {
      input,
      ...(out ? { out } : {}),
      sourceSeconds: Number(info.durationSec.toFixed(2)),
      seconds: Number(plan.seconds.toFixed(2)),
      pieces: plan.pieces.map((p) => ({ start: p.start, end: p.end, at: p.at })),
      droppedWords: plan.droppedWords,
      droppedSounds: plan.droppedSounds,
      script,
    };
    const said = `${info.durationSec.toFixed(2)} s in, ${plan.seconds.toFixed(2)} s out, ${plan.pieces.length} pieces, ${plan.droppedWords} words dropped.`;
    if (dry || !out)
      return { ok: true, data, text: `${said}\n\n${script}\n\nNothing was written (--dry-run).` };

    await mkdir(dirname(out), { recursive: true });
    const work = await mkdtemp(join(dirname(out), ".cut-"));
    try {
      const lineOf = (word: number) =>
        transcript.lines.find((l) => word + 1 >= l.first && word + 1 <= l.last)?.id ?? "";
      const list: string[] = [];
      for (const [n, piece] of plan.pieces.entries()) {
        const length = Number((piece.end - piece.start).toFixed(3));
        const file = `p${String(n).padStart(4, "0")}.mkv`;
        const framing: Framing = {
          size: aspect ? SIZES[aspect] : undefined,
          focus: focus.lines.get(lineOf(piece.words[0] ?? 0)) ?? focus.all,
          zoom: n % 2 === 1 ? punch : 1,
          fps,
        };
        await ffmpeg(deps, [
          "-v",
          "error",
          "-ss",
          String(piece.start),
          "-i",
          input,
          "-t",
          String(length),
          ...(video
            ? [
                "-map",
                "0:v:0",
                "-vf",
                frameFilter(framing),
                "-c:v",
                "libx264",
                "-crf",
                "12",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
              ]
            : []),
          "-map",
          "0:a:0",
          "-af",
          `afade=t=in:d=${FADE},afade=t=out:st=${Math.max(0, length - FADE).toFixed(3)}:d=${FADE},aresample=48000`,
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          join(work, file),
        ]);
        list.push(`file '${file}'`);
        io.stderr.write(
          `${JSON.stringify({ type: "progress", stage: "cut", done: n + 1, total: plan.pieces.length })}\n`,
        );
      }
      await writeFile(join(work, "list.txt"), `${list.join("\n")}\n`);

      const stem = join(dirname(out), basename(out, extname(out)));
      const maxChars = aspect === "9:16" ? 18 : aspect === "1:1" ? 24 : 34;
      const cues = captionCues(plan.words, maxChars);
      const written: Record<string, string> = {};
      let overlay: { x: number; y: number } | undefined;
      if (video && (pack || title)) {
        const first = await probeMedia(join(work, "p0000.mkv"), deps.runner);
        const canvas = { width: first.video?.width ?? 0, height: first.video?.height ?? 0 };
        const [name, role] = (title ?? "").split("|").map((s) => s.trim());
        const shapes = overlayShapes({
          style,
          canvas,
          cues: pack ? cues : [],
          namePlate: name ? { title: name, subtitle: role || undefined } : undefined,
          seconds: plan.seconds,
        });
        if (shapes.length > 0)
          overlay = await writeOverlay(join(work, "overlay"), shapes, canvas, fps, plan.seconds);
      }
      const music = await makeMusic(args, io, deps, plan.seconds, work);
      written.srt = `${stem}.srt`;
      await writeFile(written.srt, toSrt(cues));
      const inputs = ["-f", "concat", "-safe", "0", "-i", join(work, "list.txt")];
      let graph = "";
      let audio = "0:a";
      if (music) {
        inputs.push("-stream_loop", "-1", "-i", music);
        const fadeOut = Math.max(0, plan.seconds - 1.5).toFixed(3);
        graph =
          `[0:a]asplit[voice][key];` +
          `[1:a]atrim=duration=${plan.seconds},aresample=48000,volume=-16dB,afade=t=out:st=${fadeOut}:d=1.5[bed];` +
          `[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=450[ducked];` +
          `[voice][ducked]amix=inputs=2:duration=first:normalize=0[mixed];`;
        audio = "mixed";
      }
      const level =
        loudness === 0 ? "anull" : await loudnessFilter(deps, inputs, graph, audio, loudness);
      let videoChain = video ? "[0:v]null[v];" : "";
      if (overlay) {
        const index = music ? 2 : 1;
        inputs.push("-framerate", String(fps), "-i", "overlay/f%06d.png");
        videoChain = `[0:v]fps=${fps}[base];[base][${index}:v]overlay=${overlay.x}:${overlay.y}:eof_action=pass[v];`;
      }
      await ffmpeg(
        deps,
        [
          "-v",
          "error",
          ...inputs,
          "-filter_complex",
          `${videoChain}${graph}[${audio}]${level}[a]`,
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
        // A "%" in the folder's name would be read as part of the frame pattern.
        work,
      );
      const result = await probeMedia(out, deps.runner);
      return {
        ok: true,
        data: { ...data, ...written, outSeconds: Number(result.durationSec.toFixed(2)) },
        text: `${said}\nWrote ${out} (${result.durationSec.toFixed(2)} s) and ${written.srt}.\nLook before you send it: ${PRODUCT.cli} frames ${out} --sheet sheet.png`,
      };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
};

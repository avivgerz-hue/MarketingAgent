import { dirname, join, resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import type { Transcript } from "@marketingagent/project";
import { type Command, type CommandResult, stringOption, UsageError } from "../types.js";
import { callAudio } from "./project-api.js";

/** `transcribe`: what a recording says, and when each word is said. */
export const transcribeCommand: Command = {
  name: "transcribe",
  summary:
    "Write the transcript of an English recording, with the time of every word, using a local speech model. The cut command edits by it.",
  usage: `${PRODUCT.cli} transcribe <video|audio> --out <transcript.json> [--lexicon <file>] [--json]`,
  positionals: [1, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    out: { type: "string", value: "<file>", description: "Where to write the transcript." },
    lexicon: {
      type: "string",
      value: "<file>",
      description: "How to say unusual names, so their words are timed well.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const input = resolve(io.cwd, args.positionals[0] ?? "");
    const outRaw = stringOption(args, "out");
    if (!outRaw) throw new UsageError("transcribe needs --out <file.json>.");
    const out = resolve(io.cwd, outRaw);
    if (out === input) throw new UsageError("--out must not be the input.");
    const lexicon = stringOption(args, "lexicon");
    const data = await callAudio<Transcript & { out: string }>(
      { paths: { work: join(dirname(out), ".marketingagent", "work") } },
      "transcribe",
      { file: input, out, ...(lexicon ? { lexicon: resolve(io.cwd, lexicon) } : {}) },
      {
        engine: deps.engine,
        runner: deps.runner,
        onProgress: (event) => io.stderr.write(`${JSON.stringify(event)}\n`),
      },
      [],
      // Recognition runs at about three times real time on four cores: allow for hours of tape.
      6 * 60 * 60 * 1000,
    );
    const lines = data.lines
      .map((l) => `${l.id.padEnd(5)} ${l.start.toFixed(1).padStart(7)}  ${l.text}`)
      .join("\n");
    const sounds = data.sounds.length
      ? `\nSounds with no words: ${data.sounds.map((s) => `${s.id} at ${s.start.toFixed(1)} s`).join(", ")}`
      : "";
    return {
      ok: true,
      data,
      text: `${lines}${sounds}\n\nWrote ${out}. Edit by it: ${PRODUCT.cli} cut ${args.positionals[0]} --transcript ${outRaw} --out edit.mp4 --fillers --dry-run`,
    };
  },
};

import { resolve } from "node:path";
import { PRODUCT, type ProgressEvent } from "@marketingagent/engine";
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
import {
  type Aspect,
  buildCaptions,
  buildMix,
  buildMusic,
  buildSfx,
  buildVoice,
  callAudio,
  editVideoJson,
  inspectAudio,
  loadProject,
  type Services,
  snapCuts,
} from "./project-api.js";
import { progressSink } from "./video.js";

const JSON_OPTION = {
  type: "boolean",
  description: "Print one JSON document. Progress goes to stderr as JSON lines.",
} as const;

function services(deps: Deps, io: IO, json: boolean): Services {
  const sink = progressSink(io, json);
  return {
    engine: deps.engine,
    runner: deps.runner,
    onProgress: (event: ProgressEvent) => {
      if (event.type === "stage" && event.stage === "audio") {
        if (json) io.stderr.write(`${JSON.stringify(event)}\n`);
        return;
      }
      sink(event);
    },
  };
}

function dirOf(args: ParsedArgs, io: IO): string {
  return resolve(io.cwd, args.positionals[0] ?? ".");
}

const f = (n: number, digits = 2) => n.toFixed(digits);

export const voiceCommand: Command = {
  name: "voice",
  summary:
    "Speak the script in video.json (audio.voice.lines) with the local voice, and put the word times in the markers.",
  usage: `${PRODUCT.cli} voice [project-dir] [--voice <id>] [--speed <n>] [--provider kokoro|chatterbox|recorded] [--list] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    list: { type: "boolean", description: "List the voices, with what each is good for." },
    voice: {
      type: "string",
      value: "<id>",
      description: "Use this voice for lines that name none.",
    },
    speed: { type: "string", value: "<0.5-2>", description: "Speaking speed. Default 1." },
    provider: {
      type: "string",
      value: "<name>",
      description:
        "kokoro (CPU, default), chatterbox (GPU), or recorded (your own audio/recorded/<line id>.mp3 files).",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const svc = services(deps, io, boolOption(args, "json"));
    if (boolOption(args, "list")) {
      const data = await callAudio<{ default: string; voices: Record<string, unknown>[] }>(
        { paths: { work: resolve(io.cwd, ".marketingagent/work") } },
        "voice",
        { list: true },
        svc,
      );
      const text = data.voices
        .map(
          (v) =>
            `${String(v.id).padEnd(12)} ${String(v.accent).padEnd(9)} ${String(v.gender).padEnd(7)} ${String(v.grade).padEnd(3)} ${String(v.character)}`,
        )
        .join("\n");
      return { ok: true, data, text: `${text}\n\nDefault: ${data.default}` };
    }
    const project = await loadProject(dirOf(args, io));
    const { result } = await buildVoice(project, svc, {
      ...(stringOption(args, "voice") ? { voice: stringOption(args, "voice") as string } : {}),
      ...(stringOption(args, "provider")
        ? { provider: stringOption(args, "provider") as string }
        : {}),
      ...(numberOption(args, "speed") !== undefined
        ? { speed: numberOption(args, "speed") as number }
        : {}),
    });
    const lines = [
      `${result.provider}: ${result.lines.length} lines, ${result.wordCount} words, ${f(result.duration)} s`,
      ...result.lines.map(
        (l) => `  ${l.id.padEnd(12)} ${f(l.start)} to ${f(l.end)} s${l.cached ? "  (cached)" : ""}`,
      ),
      `Wrote ${result.wav} and ${result.words}, and set markers.words in video.json.`,
    ];
    if (result.unknownWords.length > 0)
      lines.push(
        `Check the pronunciation of: ${result.unknownWords.join(", ")}. Add them to a lexicon file (audio.voice.lexicon) if they sound wrong.`,
      );
    lines.push(`Next: \`${PRODUCT.cli} captions\`, then build the scenes around markers.words.`);
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const captionsCommand: Command = {
  name: "captions",
  summary:
    "Make captions from the script and its word times: SRT, VTT, and word timed JSON that is burned into the film.",
  usage: `${PRODUCT.cli} captions [project-dir] [--aspect 16:9|9:16|1:1|all] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    aspect: {
      type: "string",
      value: "<aspect|all>",
      description: "Default: every aspect in meta.aspects.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadProject(dirOf(args, io));
    const raw = stringOption(args, "aspect");
    const aspects = raw === undefined || raw === "all" ? undefined : ([raw] as Aspect[]);
    const result = await buildCaptions(
      project,
      services(deps, io, boolOption(args, "json")),
      aspects,
    );
    const lines = Object.entries(result.aspects).flatMap(([aspect, info]) => [
      `${aspect}: ${info.cues} cues -> ${Object.values(info.files).join(", ")}`,
      ...info.warnings.map((w) => `  warning ${JSON.stringify(w)}`),
    ]);
    lines.push(
      "Burned in on the next render. Set video.captions.enabled to false to leave them out.",
    );
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const musicCommand: Command = {
  name: "music",
  summary:
    "Compose music for the exact length of the film, from audio.music (mood, energy). Writes the beat grid into the markers.",
  usage: `${PRODUCT.cli} music [project-dir] [--mood <name>] [--provider auto|procedural|acestep] [--bpm <n>] [--seed <n>] [--list] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    list: { type: "boolean", description: "List the moods and instruments." },
    mood: { type: "string", value: "<name>", description: "Overrides audio.music.mood." },
    provider: {
      type: "string",
      value: "<name>",
      description: "auto uses the GPU model when there is one.",
    },
    bpm: {
      type: "string",
      value: "<n>",
      description: "Target tempo. It is nudged so whole bars fit the film.",
    },
    seed: { type: "string", value: "<n>", description: "Another seed gives another arrangement." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const svc = services(deps, io, boolOption(args, "json"));
    if (boolOption(args, "list")) {
      const data = await callAudio<{
        moods: { id: string; label: string; bpm: number[]; keys: string[]; description: string }[];
      }>(
        { paths: { work: resolve(io.cwd, ".marketingagent/work") } },
        "music",
        { list: true },
        svc,
      );
      const text = data.moods
        .map((m) => `${m.id.padEnd(20)} ${String(m.bpm[1]).padStart(3)} bpm  ${m.description}`)
        .join("\n");
      return { ok: true, data, text };
    }
    const project = await loadProject(dirOf(args, io));
    const { result } = await buildMusic(project, svc, {
      ...(stringOption(args, "mood") ? { mood: stringOption(args, "mood") as string } : {}),
      ...(stringOption(args, "provider")
        ? { provider: stringOption(args, "provider") as string }
        : {}),
      ...(numberOption(args, "bpm") !== undefined
        ? { bpm: numberOption(args, "bpm") as number }
        : {}),
      ...(numberOption(args, "seed") !== undefined
        ? { seed: numberOption(args, "seed") as number }
        : {}),
    });
    const lines = [
      result.detected
        ? `Found ${result.beats} beats at ${f(result.bpm, 1)} bpm in ${result.wav}.`
        : `${result.provider}: ${f(result.bpm, 1)} bpm${result.key ? ` in ${result.key}` : ""}, ${result.bars ?? "?"} bars, ${f(result.seconds, 1)} s -> ${result.wav}`,
      ...result.sections.map(
        (s) =>
          `  ${s.label.padEnd(10)} ${f(s.start, 1)} to ${f(s.end, 1)} s  energy ${f(s.energy)}`,
      ),
      ...result.hits.map(
        (h) =>
          `  hit "${h.name}" moved ${Math.round(h.delta * 1000)} ms to the beat at ${f(h.snapped)} s`,
      ),
      ...(result.cues ?? []).map(
        (c) =>
          `  cue ${c.kind} "${c.name}" ${c.t === c.requested ? "at" : `moved ${Math.round((c.t - c.requested) * 1000)} ms to`} ${f(c.t)} s${c.end ? ` until ${f(c.end)} s` : ""}${c.auto ? " (from dense speech)" : ""}`,
      ),
      ...(result.stems && result.stems.length > 0
        ? [`  stems: ${result.stems.join(", ")} (the mix ducks each by role under the voice)`]
        : []),
      `markers.tempo and ${result.beats} beats are in video.json. Anchor scenes with {"beat": n} or {"bar": n}, then run \`${PRODUCT.cli} snap\`.`,
    ];
    if (result.fallbackReason) lines.push(`Note: ${result.fallbackReason}`);
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const snapCommand: Command = {
  name: "snap",
  summary: "Move scene cuts onto the nearest beat when it is within a small tolerance.",
  usage: `${PRODUCT.cli} snap [project-dir] [--tolerance <seconds>] [--dry-run] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    tolerance: {
      type: "string",
      value: "<seconds>",
      description: "Furthest a cut may move. Default 0.15.",
    },
    "dry-run": {
      type: "boolean",
      description: "Show what would move without changing video.json.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const dry = boolOption(args, "dry-run");
    const project = await loadProject(dirOf(args, io));
    const tolerance = numberOption(args, "tolerance") ?? 0.15;
    if (!(tolerance > 0 && tolerance <= 1))
      throw new UsageError("--tolerance must be between 0 and 1 second.");
    const { moves } = await snapCuts(project, tolerance, !dry);
    const lines = moves.map(
      (m) =>
        `${m.scene.padEnd(14)} ${m.cut === "transition" ? "mid transition" : "cut"} ${f(m.before)} -> ${f(m.after)} s (${m.deltaMs >= 0 ? "+" : ""}${m.deltaMs} ms)${m.moved ? (dry ? "  would move" : "  moved") : m.reason ? `  kept: ${m.reason}` : "  on the beat"}`,
    );
    if (moves.length === 0) lines.push("There are no cuts to snap: the film has one scene.");
    return { ok: true, data: { tolerance, moves }, text: lines.join("\n") };
  },
};

export const sfxCommand: Command = {
  name: "sfx",
  summary:
    "Place sound effects on the timeline: entrances, transitions, counters, typing and hits, under a density cap.",
  usage: `${PRODUCT.cli} sfx [project-dir] [--density off|sparse|normal|rich] [--seed <n>] [--list] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    list: { type: "boolean", description: "List the sounds the synthesizer can make." },
    density: { type: "string", value: "<level>", description: "How many events get a sound." },
    seed: { type: "string", value: "<n>", description: "Another seed gives other variations." },
    auto: {
      type: "boolean",
      description:
        "Spot sounds from the motion data: velocity, size, distance and position choose the sound, the pack's material colors it, every peak lands on its visual event. The default.",
    },
    classic: {
      type: "boolean",
      description: "The older placement by event kind only, without the motion data.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const svc = services(deps, io, boolOption(args, "json"));
    if (boolOption(args, "auto") && boolOption(args, "classic"))
      throw new UsageError("Choose --auto or --classic, not both.");
    if (boolOption(args, "list")) {
      const data = await callAudio<{ sounds: string[] }>(
        { paths: { work: resolve(io.cwd, ".marketingagent/work") } },
        "sfx",
        { list: true },
        svc,
      );
      return { ok: true, data, text: data.sounds.join("\n") };
    }
    const project = await loadProject(dirOf(args, io));
    const result = await buildSfx(project, svc, {
      ...(stringOption(args, "density")
        ? { density: stringOption(args, "density") as string }
        : {}),
      ...(numberOption(args, "seed") !== undefined
        ? { seed: numberOption(args, "seed") as number }
        : {}),
      ...(boolOption(args, "classic") ? { mode: "classic" as const } : {}),
      ...(boolOption(args, "auto") ? { mode: "auto" as const } : {}),
    });
    if (!result)
      return { ok: true, data: { skipped: true }, text: "Sound effects are off (density: off)." };
    const lines = [
      `${result.placed} sounds from ${result.events} events (${f(result.soundsPerSecond)} per second), ${result.dropped} dropped -> ${result.wav}`,
      ...(result.mode === "auto"
        ? [
            `  auto spotting, ${result.material} material, worst peak to picture offset ${f(result.worstSyncMs ?? 0, 3)} ms (plan: ${result.plan})`,
          ]
        : ["  classic placement"]),
      ...result.sounds.map(
        (s) => `  ${f(s.t).padStart(6)} s  ${s.sound.padEnd(11)} ${s.gainDb} dB  ${s.ref}`,
      ),
    ];
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const mixCommand: Command = {
  name: "mix",
  summary:
    "Mix voice, music and effects, duck the music under speech, and master to the loudness target. Measures the result.",
  usage: `${PRODUCT.cli} mix [project-dir] [--target social|streaming|broadcast|podcast] [--no-verify] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    target: {
      type: "string",
      value: "<name>",
      description: "Loudness target. social is -14 LUFS, -1 dBTP.",
    },
    "no-verify": {
      type: "boolean",
      description: "Skip the check that captions still line up with the mix.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadProject(dirOf(args, io));
    const result = await buildMix(project, services(deps, io, boolOption(args, "json")), {
      verify: !boolOption(args, "no-verify"),
      ...(stringOption(args, "target") ? { target: stringOption(args, "target") as string } : {}),
    });
    const report = result.report as {
      target: { lufs: number; truePeakDb: number };
      measured: {
        integratedLufs: number;
        truePeakDb: number;
        loudnessRange: number;
        clippedSamples: number;
      };
      balance?: { voiceToMusicDb?: number; musicDuckDb?: number };
    };
    const sync = result.sync as
      | { driftMeanAbsMs?: number; rawMeanAbsMs: number; aligned: number; words: number }
      | undefined;
    const lines = [
      `${result.file}: ${f(report.measured.integratedLufs, 1)} LUFS (target ${report.target.lufs}), true peak ${f(report.measured.truePeakDb, 1)} dBTP (limit ${report.target.truePeakDb}), range ${f(report.measured.loudnessRange, 1)} LU, ${report.measured.clippedSamples} clipped samples`,
      ...(report.balance?.voiceToMusicDb !== undefined
        ? [
            `voice sits ${f(report.balance.voiceToMusicDb, 1)} dB over the music while speaking; music ducks ${f(report.balance.musicDuckDb ?? 0, 1)} dB`,
          ]
        : []),
      ...(sync
        ? [
            `sync: ${sync.aligned} of ${sync.words} words re-aligned in the mix, drift ${f(sync.driftMeanAbsMs ?? sync.rawMeanAbsMs, 0)} ms on average`,
          ]
        : []),
      result.passed ? "Passed." : "Did not pass: see the report in audio/mix.report.json.",
    ];
    return {
      ok: result.passed,
      data: result,
      text: lines.join("\n"),
      ...(result.passed
        ? {}
        : {
            error: {
              code: "mix-failed",
              message: "The mix is outside the loudness or sync limits.",
            },
          }),
    };
  },
};

export const inspectCommand: Command = {
  name: "inspect",
  summary:
    "Draw a spectrogram and waveform of an audio file and print its loudness, peaks and balance. Look at it before you trust a mix.",
  usage: `${PRODUCT.cli} inspect <audio-file> [--out <file.png>] [--json]`,
  positionals: [1, 1],
  options: {
    json: JSON_OPTION,
    out: { type: "string", value: "<file.png>", description: "Where to write the picture." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const svc = services(deps, io, boolOption(args, "json"));
    const project = {
      paths: { work: resolve(io.cwd, ".marketingagent/work"), root: io.cwd },
    } as never;
    const out = stringOption(args, "out");
    const result = await inspectAudio(
      project,
      svc,
      resolve(io.cwd, args.positionals[0] ?? ""),
      out ? resolve(io.cwd, out) : undefined,
    );
    const r = result as {
      image: string;
      integratedLufs: number;
      truePeakDb: number;
      clippedSamples: number;
      spectralBalance: Record<string, number>;
      loudnessRangeDb: number;
    };
    const lines = [
      `${r.image}`,
      `${f(r.integratedLufs, 1)} LUFS, true peak ${f(r.truePeakDb, 1)} dBTP, range ${f(r.loudnessRangeDb, 1)} LU, ${r.clippedSamples} clipped samples`,
      `balance: ${Object.entries(r.spectralBalance)
        .map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`)
        .join(", ")}`,
    ];
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const lexiconCommand: Command = {
  name: "lexicon",
  summary:
    "Say how a word is pronounced: list the project's lexicon, add or remove a word, or check how every word of the script will be said.",
  usage: `${PRODUCT.cli} lexicon [project-dir] [--add <word> (--say "<respelling>" | --ipa "<phonemes>")] [--remove <word>] [--check] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    add: { type: "string", value: "<word>", description: "Add or replace this word." },
    say: {
      type: "string",
      value: "<words>",
      description: 'A respelling in ordinary words: "stree kly".',
    },
    ipa: {
      type: "string",
      value: "<phonemes>",
      description: "Kokoro phoneme symbols, for the exact sound.",
    },
    remove: { type: "string", value: "<word>", description: "Remove this word." },
    check: {
      type: "boolean",
      description: "Say, for every word of the script, how it is pronounced and from what.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadProject(dirOf(args, io));
    const svc = services(deps, io, boolOption(args, "json"));
    const file = project.video.audio?.voice?.lexicon ?? "audio/lexicon.json";
    const add = stringOption(args, "add");
    const remove = stringOption(args, "remove");
    if (add && !stringOption(args, "say") && !stringOption(args, "ipa"))
      throw new UsageError('lexicon --add needs --say "respelling" or --ipa "phonemes".');
    const lines = (project.video.audio?.voice?.lines ?? []).map((l) => l.text);
    const result = await callAudio<{
      lexicon: string;
      entries: Record<string, unknown>;
      words?: { word: string; source: string; phonemes: string }[];
      needCheck?: string[];
    }>(
      project,
      "lexicon",
      {
        lexicon: resolve(project.paths.root, file),
        action: add ? "add" : remove ? "remove" : boolOption(args, "check") ? "check" : "list",
        ...(add
          ? { word: add, say: stringOption(args, "say"), ipa: stringOption(args, "ipa") }
          : {}),
        ...(remove ? { word: remove } : {}),
        ...(boolOption(args, "check") ? { lines } : {}),
      },
      svc,
    );
    if (add && !project.video.audio?.voice?.lexicon) {
      await editVideoJson(project, (raw) => {
        const audio = (raw.audio as Record<string, Record<string, unknown>> | undefined) ?? {};
        if (audio.voice) audio.voice.lexicon = file;
        raw.audio = audio;
      });
    }
    const entries = Object.entries(result.entries).map(([w, v]) => `  ${w}: ${JSON.stringify(v)}`);
    const out = [
      `${file}: ${entries.length} entr${entries.length === 1 ? "y" : "ies"}`,
      ...entries,
      ...(result.words
        ? [
            "How the script will be said:",
            ...result.words.map(
              (w) => `  ${w.word.padEnd(14)} ${w.source.padEnd(28)} ${w.phonemes}`,
            ),
            ...(result.needCheck && result.needCheck.length > 0
              ? [
                  `Check these by ear or by rewriting them: ${result.needCheck.join(", ")}. Fix with \`lexicon --add <word> --say "..."\`.`,
                ]
              : []),
          ]
        : []),
    ];
    return { ok: true, data: result, text: out.join("\n") };
  },
};

export const AUDIO_COMMANDS: readonly Command[] = [
  voiceCommand,
  captionsCommand,
  musicCommand,
  snapCommand,
  sfxCommand,
  mixCommand,
  inspectCommand,
  lexiconCommand,
];

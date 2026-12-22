import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMotion,
  type CompiledFilm,
  compileFilm,
  type SpotEvent,
  sfxEvents,
  spotEvents,
} from "@marketingagent/compiler";
import type { AudioDeep } from "@marketingagent/critique";
import { PRODUCT, type RunResult, run } from "@marketingagent/engine";
import { expandVideo, loadGenre, resolveStyle } from "@marketingagent/scenes";
import { type Aspect, parseVideo, resolveTiming, type VideoJson } from "@marketingagent/schema";
import { modeSettings } from "./modes.js";
import { type Project, ProjectError, toPosix } from "./project.js";
import { captionsPath, type Services } from "./render.js";
import { punchlineHits, punchlineTiming, timePunchlines } from "./voice-timing.js";

/**
 * Voice, captions, music, sound effects and the mix are done by a small Python project (audio/).
 * This file is the bridge: it writes a JSON request, runs the tool, and reads one JSON answer.
 * Everything is driven from video.json, so an agent edits one file and runs one command per step.
 */

export class AudioToolError extends Error {
  override name = "AudioToolError";
  constructor(
    readonly code: string,
    message: string,
    readonly fix?: string | null,
  ) {
    super(message);
  }
}

export function audioHome(): string {
  const override = process.env.MARKETINGAGENT_AUDIO_DIR;
  if (override) return resolve(override);
  return fileURLToPath(new URL("../../../audio", import.meta.url));
}

interface Invocation {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export function audioInvocation(
  sub: string,
  requestFile: string | undefined,
  extra: string[] = [],
): Invocation {
  const home = audioHome();
  const tail = [
    "-m",
    "marketingagent_audio",
    sub,
    "--json",
    ...(requestFile ? ["--request", requestFile] : []),
    ...extra,
  ];
  const python = process.env.MARKETINGAGENT_AUDIO_PYTHON;
  if (python) {
    return {
      command: python,
      args: tail,
      cwd: home,
      env: { ...process.env, PYTHONPATH: home },
    };
  }
  return {
    command: "uv",
    args: ["run", "--frozen", "--project", home, "python", ...tail],
    cwd: home,
    env: { ...process.env, UV_PROJECT_ENVIRONMENT: process.env.UV_PROJECT_ENVIRONMENT ?? "" },
  };
}

function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  if (!out.UV_PROJECT_ENVIRONMENT) delete out.UV_PROJECT_ENVIRONMENT;
  return out;
}

export async function callAudio<T>(
  project: Project | { paths: { work: string } },
  sub: string,
  request: Record<string, unknown>,
  services: Services,
  extra: string[] = [],
  timeoutMs = 30 * 60 * 1000,
): Promise<T> {
  const runner = services.runner ?? run;
  const dir = join(project.paths.work, "audio");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${sub}.request.json`);
  await writeFile(file, `${JSON.stringify(request, null, 2)}\n`);
  const inv = audioInvocation(sub, file, extra);
  const result: RunResult = await runner(inv.command, inv.args, {
    cwd: inv.cwd,
    env: cleanEnv(inv.env),
    timeoutMs,
    onLine: (line, stream) => {
      if (stream !== "stderr" || !line.startsWith("{")) return;
      try {
        const event = JSON.parse(line) as Record<string, unknown>;
        if (event.type === "progress")
          services.onProgress?.({ type: "stage", stage: "audio", command: sub, detail: event });
      } catch {
        /* a line that is not JSON is just noise from a library */
      }
    },
  });
  if (result.spawnError) {
    const uv = inv.command === "uv";
    throw new AudioToolError(
      uv ? "uv-missing" : "python-missing",
      `Could not start ${inv.command}: ${result.spawnError}`,
      uv
        ? "Install uv (https://docs.astral.sh/uv/), then run `marketingagent doctor`."
        : "Check MARKETINGAGENT_AUDIO_PYTHON points at a Python 3.12 with the audio tools.",
    );
  }
  const text = result.stdout.trim().split("\n").filter(Boolean).pop() ?? "";
  let parsed: { ok: boolean; data?: T; error?: { code: string; message: string; fix?: string } };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AudioToolError(
      "audio-crashed",
      `The audio tool did not answer (exit ${result.code}). ${result.stderr.trim().split("\n").slice(-3).join(" ")}`,
      "Run `marketingagent doctor` to check the audio tools are installed.",
    );
  }
  if (!parsed.ok || parsed.data === undefined) {
    throw new AudioToolError(
      parsed.error?.code ?? "audio-error",
      parsed.error?.message ?? "The audio tool failed.",
      parsed.error?.fix ?? null,
    );
  }
  return parsed.data;
}

// ---- video.json edits -----------------------------------------------------------------------

/** Changes video.json on disk and returns the re-validated project. Keeps the file readable. */
export async function editVideoJson(
  project: Project,
  change: (raw: Record<string, unknown>) => void,
): Promise<Project> {
  const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8")) as Record<
    string,
    unknown
  >;
  change(raw);
  const parsed = parseVideo(raw);
  if (!parsed.ok) {
    throw new ProjectError(
      "invalid-video",
      `An audio step would make video.json invalid: ${parsed.issues.map((i) => i.message).join("; ")}`,
      parsed.issues,
    );
  }
  await writeFile(project.paths.videoJson, `${JSON.stringify(raw, null, 2)}\n`);
  return { ...project, video: parsed.video };
}

const abs = (project: Project, rel: string) => resolve(project.paths.root, rel);
const rel = (project: Project, path: string) =>
  isAbsolute(path) ? toPosix(relative(project.paths.root, path)) : toPosix(path);

function need<T>(value: T | undefined, what: string, fix: string): T {
  if (value === undefined) throw new ProjectError("usage", `${what} ${fix}`);
  return value;
}

export function filmDuration(project: Project): number {
  const { video } = expandVideo(project.video, project.readAsset);
  return resolveTiming(video, video.meta.fps).duration;
}

// ---- voice ---------------------------------------------------------------------------------

interface VoiceResult {
  provider: string;
  wav: string;
  words: string;
  wordCount: number;
  duration: number;
  lines: { id: string; start: number; end: number; cached: boolean; unknownWords: string[] }[];
  unknownWords: string[];
  skippedSymbols: string[];
}

export interface VoiceStepResult {
  wav: string;
  words: string;
  wordCount: number;
  duration: number;
  lines: VoiceResult["lines"];
  unknownWords: string[];
  provider: string;
}

/** The style pack in force, for the voice, music mood and sound set it suggests. */
function packOf(project: Project) {
  const { pack, overrides, mix } = project.video.style;
  return resolveStyle(pack, overrides, mix);
}

export async function buildVoice(
  project: Project,
  services: Services,
  overrides: { voice?: string; provider?: string; speed?: number } = {},
): Promise<{ project: Project; result: VoiceStepResult }> {
  const voice = need(
    project.video.audio?.voice,
    "video.json has no audio.voice.",
    `Add {"audio": {"voice": {"lines": [{"id": "hook", "text": "..."}]}}} and run \`${PRODUCT.cli} voice\` again.`,
  );
  // A genre that says how a joke is timed puts that timing around every punchline line.
  const genre = project.video.meta.genre ? loadGenre(project.video.meta.genre) : undefined;
  const joke = genre?.timing ? punchlineTiming(genre.timing) : undefined;
  const lines = joke ? timePunchlines(voice.lines, joke, voice.gap ?? 0.35) : voice.lines;
  const request = {
    provider: overrides.provider ?? voice.provider ?? "kokoro",
    // What the video does not say, the style pack does: its voice and its pace.
    voice: overrides.voice ?? voice.voice ?? packOf(project).audio.voice,
    speed: overrides.speed ?? voice.speed ?? packOf(project).audio.voiceSpeed,
    gap: voice.gap,
    leadIn: voice.leadIn,
    lexicon: voice.lexicon ? abs(project, voice.lexicon) : undefined,
    lines,
    outDir: abs(project, "audio"),
    cacheDir: abs(project, "audio/.cache/voice"),
  };
  const result = await callAudio<VoiceResult>(project, "voice", request, services);
  const words = JSON.parse(await readFile(result.words, "utf8")) as {
    words: { text: string; start: number; end: number }[];
    phonemes?: { p: string; start: number; end: number; line: string }[];
  };
  const speakerOf = new Map(voice.lines.map((l) => [l.id, l.speaker]));
  // The word times become markers that scenes can anchor to: {"word": 12}.
  const next = await editVideoJson(project, (raw) => {
    const markers = (raw.markers as Record<string, unknown> | undefined) ?? {};
    markers.words = words.words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    // Phonemes per speaker, so a character can lip sync to its own lines.
    const speech: Record<string, [string, number, number][]> = {};
    for (const ph of words.phonemes ?? []) {
      const who = speakerOf.get(ph.line);
      if (!who) continue;
      const list = speech[who] ?? [];
      list.push([ph.p, ph.start, ph.end]);
      speech[who] = list;
    }
    if (Object.keys(speech).length > 0) markers.speech = speech;
    else delete markers.speech;
    // The moments a joke lands become named hits: the music and the sound effects find them there.
    const hits = (markers.hits as Record<string, number> | undefined) ?? {};
    for (const name of Object.keys(hits)) if (name.startsWith("punchline-")) delete hits[name];
    Object.assign(hits, punchlineHits(voice.lines, result.lines));
    if (Object.keys(hits).length > 0) markers.hits = hits;
    else delete markers.hits;
    raw.markers = markers;
  });
  return {
    project: next,
    result: {
      wav: rel(project, result.wav),
      words: rel(project, result.words),
      wordCount: result.wordCount,
      duration: result.duration,
      lines: result.lines,
      unknownWords: result.unknownWords,
      provider: result.provider,
    },
  };
}

// ---- captions ------------------------------------------------------------------------------

export interface CaptionsStepResult {
  aspects: Record<string, { files: Record<string, string>; cues: number; warnings: unknown[] }>;
}

export async function buildCaptions(
  project: Project,
  services: Services,
  aspects?: Aspect[],
): Promise<CaptionsStepResult> {
  const wordsFile = abs(project, "audio/voice.words.json");
  if (!existsSync(wordsFile)) {
    throw new ProjectError(
      "usage",
      `There are no word timings yet. Run \`${PRODUCT.cli} voice\` first: captions come from the script and its timings.`,
    );
  }
  const wanted = aspects ?? project.video.meta.aspects;
  const data = await callAudio<CaptionsStepResult>(
    project,
    "captions",
    { words: wordsFile, aspects: wanted, outDir: abs(project, "audio") },
    services,
  );
  const out: CaptionsStepResult["aspects"] = {};
  for (const [aspect, info] of Object.entries(data.aspects)) {
    out[aspect] = {
      ...info,
      files: Object.fromEntries(Object.entries(info.files).map(([k, v]) => [k, rel(project, v)])),
    };
  }
  return { aspects: out };
}

// ---- music ---------------------------------------------------------------------------------

interface MusicResult {
  provider: string;
  fallbackReason: string | null;
  wav: string;
  grid: string;
  bpm: number;
  key: string;
  bars: number;
  sections: { label: string; start: number; end: number; energy: number }[];
  hits: { name: string; requested: number; snapped: number; delta: number }[];
  cues?: MusicCue[];
  stems?: Record<string, string>;
  seconds: number;
}

export interface MusicCue {
  name: string;
  kind: "drop" | "sting" | "breakdown" | "hit";
  requested: number;
  t: number;
  end?: number;
  auto?: boolean;
}

export interface MusicStepResult {
  provider: string;
  wav: string;
  bpm: number;
  key?: string;
  bars?: number;
  seconds: number;
  sections: MusicResult["sections"];
  hits: MusicResult["hits"];
  fallbackReason: string | null;
  beats: number;
  detected?: boolean;
  cues?: MusicCue[];
  stems?: string[];
}

/** The film as it will play at its own frame rate, for reading times from it. */
function filmOf(project: Project): CompiledFilm {
  const aspect = project.video.meta.aspects[0] as Aspect;
  return compileFilm({
    video: project.video,
    aspect,
    shortSide: modeSettings("draft", project.video).shortSide,
    fps: project.video.meta.fps,
    readAsset: project.readAsset,
  });
}

const REVEAL_ID = /(^|[-_ ])(reveal|unveil|meet|introducing|product)([-_ ]|$)/i;
const DROP_HITS = new Set(["reveal", "drop", "payoff"]);

/**
 * What the music has to know about the film: where the key cuts are (the tempo is chosen so they land
 * on beats), where the reveal is (the music builds, hollows out one beat, then drops) and where a logo
 * lands (a sting). A hit named reveal, drop or payoff is a drop; one named logo, a sting. A scene made
 * from the product-reveal template, or named for a reveal, is a drop at its cut.
 */
export function musicCues(
  project: Project,
  film: CompiledFilm,
  events: SpotEvent[],
): { cues: { name: string; t: number; kind: string; end?: number }[]; cuts: number[] } {
  const cues: { name: string; t: number; kind: string; end?: number }[] = [];
  const cutOf = new Map<string, number>();
  for (const t of film.timing.transitions)
    cutOf.set(t.toId, t.startFrame / film.fps + t.seconds / 2);
  const cuts: number[] = [];
  film.scenes.forEach((scene, i) => {
    if (i > 0) cuts.push(cutOf.get(scene.id) ?? scene.timing.start);
  });
  for (const [name, at] of Object.entries(project.video.markers?.hits ?? {})) {
    if (DROP_HITS.has(name)) cues.push({ name, t: at, kind: "drop" });
    else if (name === "logo") cues.push({ name, t: at, kind: "sting" });
  }
  const hasDrop = () => cues.some((c) => c.kind === "drop");
  if (!hasDrop()) {
    const src = project.video.scenes;
    const idx = src.findIndex(
      (s, i) => i > 0 && (s.template === "product-reveal" || REVEAL_ID.test(s.id)),
    );
    const scene = film.scenes[idx];
    if (idx > 0 && scene) {
      cues.push({ name: scene.id, t: cutOf.get(scene.id) ?? scene.timing.start, kind: "drop" });
    }
  }
  if (!cues.some((c) => c.kind === "sting")) {
    const logo = events.find((e) => e.kind === "logo" && e.component !== "hit");
    if (logo) cues.push({ name: logo.ref, t: logo.t, kind: "sting" });
  }
  for (const c of project.video.audio?.music?.cues ?? []) {
    cues.push({
      name: c.name ?? c.kind,
      t: c.t,
      kind: c.kind,
      ...(c.end !== undefined ? { end: c.end } : {}),
    });
  }
  return { cues, cuts };
}

export async function buildMusic(
  project: Project,
  services: Services,
  overrides: {
    mood?: string;
    provider?: string;
    seed?: number;
    bpm?: number;
    /** The composer as it was before M8: no cues, no cut aware tempo, no stems. For evals. */
    legacy?: boolean;
  } = {},
): Promise<{ project: Project; result: MusicStepResult }> {
  const music = need(
    project.video.audio?.music,
    "video.json has no audio.music.",
    `Add {"audio": {"music": {"mood": "corporate-uplifting"}}} and run \`${PRODUCT.cli} music\` again.`,
  );
  const duration = filmDuration(project);
  if (music.src) {
    // The user's own track: find its beats so scenes can anchor to them.
    const file = abs(project, music.src);
    const grid = await callAudio<{
      bpm: number;
      beats: number[];
      offset: number;
      beatsPerBar: number;
      confidence: number;
    }>(project, "beats", { file }, services);
    const next = await editVideoJson(project, (raw) => {
      const markers = (raw.markers as Record<string, unknown> | undefined) ?? {};
      markers.tempo = { bpm: grid.bpm, offset: grid.offset, beatsPerBar: grid.beatsPerBar };
      markers.beats = grid.beats;
      raw.markers = markers;
    });
    return {
      project: next,
      result: {
        provider: "supplied",
        wav: music.src,
        bpm: grid.bpm,
        seconds: duration,
        sections: [],
        hits: [],
        fallbackReason: null,
        beats: grid.beats.length,
        detected: true,
      },
    };
  }
  const packAudio = packOf(project).audio;
  const mood = overrides.mood ?? music.mood ?? packAudio.mood;
  const film = filmOf(project);
  const { cues, cuts } = musicCues(
    project,
    film,
    spotEvents(film, buildMotion(film), project.readAsset),
  );
  const request = {
    mood,
    duration,
    bpm: overrides.bpm ?? music.bpm ?? packAudio.bpm,
    key: music.key,
    energy: music.energy ?? packAudio.energy,
    seed: overrides.seed ?? music.seed ?? project.video.meta.seed,
    provider: overrides.provider ?? music.provider ?? "auto",
    hits: Object.fromEntries(
      Object.entries(project.video.markers?.hits ?? {}).filter(
        ([n]) => !DROP_HITS.has(n) && n !== "logo",
      ),
    ),
    cues: overrides.legacy ? [] : cues,
    cuts: overrides.legacy ? [] : cuts,
    speechWords: overrides.legacy ? [] : (project.video.markers?.words ?? []).map((w) => w.start),
    arrange: overrides.legacy ? false : music.arrange !== false,
    stems: !overrides.legacy,
    fps: project.video.meta.fps,
    legacy: overrides.legacy === true,
    out: abs(project, "audio/music.wav"),
  };
  const result = await callAudio<MusicResult>(project, "music", request, services);
  const grid = JSON.parse(await readFile(result.grid, "utf8")) as {
    bpm: number;
    beatsPerBar: number;
    offset: number;
    beats: number[];
  };
  const next = await editVideoJson(project, (raw) => {
    const markers = (raw.markers as Record<string, unknown> | undefined) ?? {};
    markers.tempo = { bpm: grid.bpm, offset: grid.offset, beatsPerBar: grid.beatsPerBar };
    // named hits the music moved onto the grid: the effects and the cue must agree on the moment
    const moved = [
      ...result.hits.map((h) => ({ name: h.name, t: h.snapped })),
      ...(result.cues ?? [])
        .filter((c) => c.kind === "drop" || c.kind === "sting")
        .map((c) => ({ name: c.name, t: c.t })),
    ].filter(
      (m) =>
        m.name in (project.video.markers?.hits ?? {}) || result.hits.some((h) => h.name === m.name),
    );
    if (moved.length > 0) {
      const hits = (markers.hits as Record<string, number> | undefined) ?? {};
      for (const m of moved) hits[m.name] = m.t;
      markers.hits = hits;
    }
    raw.markers = markers;
  });
  return {
    project: next,
    result: {
      provider: result.provider,
      wav: rel(project, result.wav),
      bpm: result.bpm,
      key: result.key,
      bars: result.bars,
      seconds: result.seconds,
      sections: result.sections,
      hits: result.hits,
      fallbackReason: result.fallbackReason,
      beats: grid.beats.length,
      cues: result.cues ?? [],
      stems: Object.keys(result.stems ?? {}),
    },
  };
}

// ---- snapping cuts to beats --------------------------------------------------------------------

export interface SnapMove {
  scene: string;
  cut: "start" | "transition";
  before: number;
  after: number;
  beat: number;
  deltaMs: number;
  moved: boolean;
  reason?: string;
}

export function beatTimes(video: VideoJson, until: number): number[] {
  const markers = video.markers;
  if (markers?.beats && markers.beats.length > 1) return markers.beats;
  const tempo = markers?.tempo;
  if (!tempo) return [];
  const step = 60 / tempo.bpm;
  const out: number[] = [];
  for (let t = tempo.offset ?? 0; t <= until + step; t += step) out.push(Number(t.toFixed(6)));
  return out;
}

/**
 * Moves each cut to the nearest beat when it is within `toleranceSec`, by lengthening or
 * shortening the scene before it. A cut is a scene start for a hard cut, or the middle of the
 * overlap for a transition (the moment the picture really changes). Cuts are handled in order,
 * and the last scene absorbs the difference so the film keeps its length (and the music still fits).
 */
export async function snapCuts(
  project: Project,
  toleranceSec: number,
  write: boolean,
): Promise<{ project: Project; moves: SnapMove[] }> {
  const video = project.video;
  const fps = video.meta.fps;
  const total = filmDuration(project);
  const beats = beatTimes(video, total + 2);
  if (beats.length < 2) {
    throw new ProjectError(
      "usage",
      `There is no beat grid. Run \`${PRODUCT.cli} music\` first, or set markers.tempo in video.json.`,
    );
  }
  const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8")) as {
    scenes: { id: string; duration?: unknown; end?: unknown; start?: unknown }[];
  };
  const plain = (i: number) => {
    const scene = raw.scenes[i];
    return typeof scene?.duration === "number" && scene.end === undefined;
  };
  // Templates that size themselves (a demo) give the scene its length; the file's own timing
  // fields, which snap moves, are laid over the expanded scenes.
  const expanded = expandVideo(video, project.readAsset).video;
  const timingNow = () =>
    resolveTiming(
      {
        ...expanded,
        scenes: expanded.scenes.map((s, i) => {
          const own = (raw.scenes[i] ?? {}) as Record<string, unknown>;
          const timing: Record<string, unknown> = {};
          for (const k of ["start", "end", "duration"])
            if (own[k] !== undefined) timing[k] = own[k];
          return { ...s, ...timing };
        }),
      },
      fps,
    );
  const moves: SnapMove[] = [];
  for (let i = 1; i < raw.scenes.length; i += 1) {
    const timing = timingNow();
    const scene = timing.scenes[i];
    if (!scene) continue;
    const transition = timing.transitions.find((t) => t.toId === scene.id);
    const cut = transition ? transition.startFrame / fps + transition.seconds / 2 : scene.start;
    const beat = beats.reduce((a, b) => (Math.abs(b - cut) < Math.abs(a - cut) ? b : a));
    const delta = beat - cut;
    const entry: SnapMove = {
      scene: scene.id,
      cut: transition ? "transition" : "start",
      before: Number(cut.toFixed(4)),
      after: Number(cut.toFixed(4)),
      beat: Number(beat.toFixed(4)),
      deltaMs: Math.round(delta * 1000),
      moved: false,
    };
    if (Math.abs(delta) <= 0.5 / fps) {
      // within half a frame is as close as a frame based film can get
      moves.push({ ...entry, after: entry.beat });
    } else if (Math.abs(delta) > toleranceSec) {
      moves.push({ ...entry, reason: "no beat close enough" });
    } else if (!plain(i - 1)) {
      moves.push({ ...entry, reason: "the scene before it is not a plain number of seconds" });
    } else {
      const shift = Math.round(delta * fps) / fps;
      const before = raw.scenes[i - 1] as { duration: number };
      before.duration = Number((before.duration + shift).toFixed(4));
      // A scene with its own start moves with the cut and keeps its end, so the overlap stays the
      // length of the transition and the cuts after it do not move.
      const here = raw.scenes[i] as { start?: unknown; duration?: unknown };
      if (typeof here.start === "number" && typeof here.duration === "number") {
        here.start = Number((here.start + shift).toFixed(4));
        here.duration = Number((here.duration - shift).toFixed(4));
      }
      moves.push({ ...entry, after: entry.beat, moved: true });
    }
  }
  const changed = moves.some((m) => m.moved);
  if (changed) {
    // keep the film as long as the music: the last scene takes up the difference
    const last = raw.scenes.length - 1;
    const drift = total - timingNow().duration;
    if (Math.abs(drift) > 0.0005 && plain(last)) {
      const scene = raw.scenes[last] as { duration: number };
      scene.duration = Number((scene.duration + drift).toFixed(4));
    }
  }
  if (write && changed) {
    const next = await editVideoJson(project, (file) => {
      (file.scenes as { duration?: unknown; start?: unknown }[]).forEach((scene, i) => {
        const source = raw.scenes[i];
        if (source && typeof source.duration === "number") scene.duration = source.duration;
        if (source && typeof source.start === "number" && typeof scene.start === "number") {
          scene.start = source.start;
        }
      });
    });
    return { project: next, moves };
  }
  return { project, moves };
}

// ---- sound effects -------------------------------------------------------------------------

interface SfxResult {
  wav: string;
  plan?: string;
  placed: { t: number; sound: string; gainDb: number; ref: string }[];
  dropped: { ref: string; t: number; kind: string; reason: string }[];
  events: number;
  soundsPerSecond: number;
  worstSyncMs?: number;
  material?: string;
}

export interface SfxStepResult {
  wav: string;
  events: number;
  placed: number;
  dropped: number;
  soundsPerSecond: number;
  sounds: SfxResult["placed"];
  droppedEvents: SfxResult["dropped"];
  mode: "auto" | "classic";
  material?: string | undefined;
  plan?: string | undefined;
  worstSyncMs?: number | undefined;
}

export function speechWindows(words: { start: number; end: number }[]): [number, number][] {
  const merged: [number, number][] = [];
  for (const w of words) {
    const last = merged[merged.length - 1];
    if (last && w.start - last[1] < 0.35) last[1] = Math.max(last[1], w.end);
    else merged.push([w.start, w.end]);
  }
  return merged;
}

export async function buildSfx(
  project: Project,
  services: Services,
  overrides: { density?: string; seed?: number; mode?: "auto" | "classic" } = {},
): Promise<SfxStepResult | null> {
  const packSfx = packOf(project).audio.sfx;
  const sfx = project.video.audio?.sfx;
  const density = overrides.density ?? sfx?.density ?? packSfx.density ?? "normal";
  if (density === "off") return null;
  const mode = overrides.mode ?? sfx?.mode ?? "auto";
  const film = filmOf(project);
  const words = project.video.markers?.words ?? [];
  const common = {
    duration: film.timing.duration,
    voiceWindows: speechWindows(words),
    density,
    seed: overrides.seed ?? sfx?.seed ?? project.video.meta.seed,
    out: abs(project, "audio/sfx.wav"),
  };
  let request: Record<string, unknown>;
  if (mode === "classic") {
    request = { ...common, events: sfxEvents(film), palette: packSfx.set };
  } else {
    const motion = buildMotion(film);
    const grid = await readJsonFile<{ key?: string }>(abs(project, "audio/music.grid.json"));
    request = {
      ...common,
      mode: "auto",
      events: spotEvents(film, motion, project.readAsset),
      material: sfx?.material ?? packSfx.material,
      key: grid?.key ?? "C major",
      overrides: sfx?.overrides ?? [],
      extra: sfx?.extra ?? [],
    };
  }
  const result = await callAudio<SfxResult>(project, "sfx", request, services);
  return {
    wav: rel(project, result.wav),
    events: result.events,
    placed: result.placed.length,
    dropped: result.dropped.length,
    soundsPerSecond: result.soundsPerSecond,
    sounds: result.placed,
    droppedEvents: result.dropped,
    mode,
    material: result.material,
    plan: result.plan ? rel(project, result.plan) : undefined,
    worstSyncMs: result.worstSyncMs,
  };
}

async function readJsonFile<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

// ---- mix -------------------------------------------------------------------------------------

export interface MixStepResult {
  file: string;
  report: unknown;
  sync?: unknown;
  passed: boolean;
}

export async function buildMix(
  project: Project,
  services: Services,
  options: { verify?: boolean; target?: string; legacy?: boolean } = {},
): Promise<MixStepResult> {
  const audio = project.video.audio ?? {};
  const voice = abs(project, "audio/voice.wav");
  const musicSrc = audio.music?.src
    ? abs(project, audio.music.src)
    : abs(project, "audio/music.wav");
  const sfx = abs(project, "audio/sfx.wav");
  const hasVoice = existsSync(voice) && audio.voice !== undefined;
  const hasMusic = existsSync(musicSrc) && audio.music !== undefined;
  const hasSfx = existsSync(sfx) && (audio.sfx?.density ?? "normal") !== "off";
  if (!hasVoice && !hasMusic && !hasSfx) {
    throw new ProjectError(
      "usage",
      `There is nothing to mix yet. Run \`${PRODUCT.cli} voice\`, \`music\` or \`sfx\` first.`,
    );
  }
  const master = audio.master ?? {};
  const out = abs(project, audio.mix ?? "audio/mix.wav");
  const duration = filmDuration(project);
  // The voice step's own file knows which line each word belongs to, which the aligner uses.
  const wordsFile = abs(project, "audio/voice.words.json");
  const words = existsSync(wordsFile) ? wordsFile : project.video.markers?.words;
  // stems (drums, bass, harmony, lead, fx) make the ducking follow the speech by role
  const stemNames = ["drums", "bass", "harmony", "lead", "fx"];
  const stems = Object.fromEntries(
    stemNames
      .map((n) => [n, abs(project, `audio/music.${n}.wav`)] as const)
      .filter(([, f]) => existsSync(f)),
  );
  const useStems =
    !options.legacy && !audio.music?.src && Object.keys(stems).length === stemNames.length;
  const grid = await readJsonFile<{ cues?: MusicCue[] }>(abs(project, "audio/music.grid.json"));
  const keepLoud = (grid?.cues ?? [])
    .filter((c) => c.kind === "drop" || c.kind === "sting")
    .map((c) => c.t);
  const report = await callAudio<Record<string, unknown>>(
    project,
    "mix",
    {
      out,
      voice: hasVoice ? voice : undefined,
      music: hasMusic ? musicSrc : undefined,
      sfx: hasSfx ? sfx : undefined,
      duration,
      target: options.target ?? master.target ?? "social",
      lufs: master.lufs,
      truePeak: master.truePeak,
      duckDb: master.duckDb ?? 10,
      musicLevelDb: audio.music?.level ?? -3,
      voiceWords: words,
      ...(useStems ? { musicStems: stems, keepLoud } : {}),
    },
    services,
  );
  await writeFile(abs(project, "audio/mix.report.json"), `${JSON.stringify(report, null, 2)}\n`);
  let sync: unknown;
  if (hasVoice && words && words.length > 0 && options.verify !== false) {
    sync = await callAudio(
      project,
      "verify",
      {
        mix: out,
        stem: voice,
        words,
        lexicon: audio.voice?.lexicon ? abs(project, audio.voice.lexicon) : undefined,
      },
      services,
    );
    await writeFile(abs(project, "audio/sync.report.json"), `${JSON.stringify(sync, null, 2)}\n`);
  }
  const syncPass = sync === undefined || (sync as { pass?: boolean }).pass === true;
  return {
    file: rel(project, out),
    report,
    sync,
    passed: (report as { pass?: boolean }).pass === true && syncPass,
  };
}

/** Momentary loudness of a file, averaged per second (LUFS), for the pacing curve. */
export async function loudnessPerSecond(
  file: string,
  services: Pick<Services, "runner">,
): Promise<number[]> {
  if (!existsSync(file)) return [];
  const runner = services.runner ?? run;
  const result = await runner(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=framelog=info", "-f", "null", "-"],
    { timeoutMs: 120_000 },
  );
  const buckets = new Map<number, number[]>();
  for (const line of result.stderr.split("\n")) {
    const m = /t:\s*([\d.]+)\s.*?\sM:\s*(-?[\d.]+)/.exec(line);
    if (!m) continue;
    const t = Math.floor(Number(m[1]));
    const v = Number(m[2]);
    if (!Number.isFinite(v) || v < -69) continue;
    const list = buckets.get(t) ?? [];
    list.push(v);
    buckets.set(t, list);
  }
  const last = Math.max(-1, ...buckets.keys());
  return Array.from({ length: last + 1 }, (_, i) => {
    const list = buckets.get(i) ?? [];
    return list.length > 0 ? list.reduce((a, b) => a + b, 0) / list.length : -60;
  });
}

/**
 * The level of a mix in 50 ms windows, as a meter: the RMS in dB over any span of the film, and the
 * loudest second. Used by the timing rules (silence in front of a hit).
 */
export async function mixLevel(
  file: string,
  services: Pick<Services, "runner">,
): Promise<{ window: (from: number, to: number) => number; loudest: number } | undefined> {
  if (!existsSync(file)) return undefined;
  const runner = services.runner ?? run;
  const step = 0.05;
  const result = await runner(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-af",
      "aresample=8000,asetnsamples=n=400:p=0,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=-",
      "-f",
      "null",
      "-",
    ],
    { timeoutMs: 120_000 },
  );
  const levels: number[] = [];
  for (const m of result.stdout.matchAll(/lavfi\.astats\.Overall\.RMS_level=(-?[\d.]+|-inf)/g)) {
    const v = m[1] === "-inf" ? -120 : Number(m[1]);
    levels.push(Number.isFinite(v) ? Math.max(-120, v) : -120);
  }
  if (levels.length === 0) return undefined;
  const power = (db: number) => 10 ** (db / 10);
  const dbOf = (p: number) => 10 * Math.log10(Math.max(p, 1e-12));
  const window = (from: number, to: number) => {
    const a = Math.max(0, Math.floor(from / step));
    const b = Math.min(levels.length, Math.max(a + 1, Math.ceil(to / step)));
    let sum = 0;
    for (let i = a; i < b; i += 1) sum += power(levels[i] as number);
    return dbOf(sum / (b - a));
  };
  let loudest = -120;
  const per = Math.round(1 / step);
  for (let i = 0; i + per <= levels.length; i += per / 2)
    loudest = Math.max(loudest, window(i * step, i * step + 1));
  return { window, loudest };
}

/** Masking, hit sync, density and how the music ends, measured from the files the mix was made of. */
export async function measureAudioDeep(
  project: Project,
  services: Services,
  duration: number,
): Promise<AudioDeep | undefined> {
  const mix = abs(project, project.video.audio?.mix ?? "audio/mix.wav");
  if (!existsSync(mix)) return undefined;
  const heard = abs(project, "audio/mix.music-ducked.wav");
  const music = abs(project, project.video.audio?.music?.src ?? "audio/music.wav");
  const wordsFile = abs(project, "audio/voice.words.json");
  const request = {
    duration,
    voice: existsSync(abs(project, "audio/voice.wav"))
      ? abs(project, "audio/voice.wav")
      : undefined,
    musicHeard: existsSync(heard) ? heard : existsSync(music) ? music : undefined,
    music: existsSync(music) ? music : undefined,
    sfx: existsSync(abs(project, "audio/sfx.wav")) ? abs(project, "audio/sfx.wav") : undefined,
    sfxPlan: existsSync(abs(project, "audio/sfx.plan.json"))
      ? abs(project, "audio/sfx.plan.json")
      : undefined,
    words: existsSync(wordsFile) ? wordsFile : (project.video.markers?.words ?? []),
  };
  return callAudio<AudioDeep>(project, "analyze", request, services);
}

export async function inspectAudio(
  project: Project,
  services: Services,
  file: string,
  out?: string,
): Promise<Record<string, unknown>> {
  const target = resolve(project.paths.root, file);
  const image = out ? resolve(project.paths.root, out) : target.replace(/\.[^.]+$/, ".inspect.png");
  await mkdir(dirname(image), { recursive: true });
  return callAudio<Record<string, unknown>>(
    project,
    "inspect",
    { file: target, out: image },
    services,
  );
}

export { captionsPath };

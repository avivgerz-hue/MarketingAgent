import { resolve } from "node:path";
import { PRODUCT, type ProgressEvent, type ProgressSink } from "@marketingagent/engine";
import { listPlatforms } from "@marketingagent/scenes";
import {
  boolOption,
  type Command,
  type CommandResult,
  type Deps,
  type IO,
  numberOption,
  type OptionSpec,
  type ParsedArgs,
  stringOption,
  UsageError,
} from "../types.js";
import {
  type Aspect,
  auditFilm,
  captionCollisions,
  compileProject,
  type ExportFormat,
  exportFilm,
  formatDiagnostics,
  initProject,
  lintFilmWords,
  loadProject,
  loudnessPerSecond,
  mixPath,
  modeSettings,
  type Project,
  ProjectError,
  parseFormat,
  type RenderMode,
  renderFilm,
  renderSheet,
  renderStillAt,
  type Services,
} from "./project-api.js";

const ASPECTS = ["16:9", "9:16", "1:1"] as const;

const MODE_OPTIONS: Record<string, OptionSpec> = {
  animatic: {
    type: "boolean",
    description:
      "480p at 12 fps with the beats (a square, red on the downbeat), hit points and scene names burned in. The fastest look, for timing and structure.",
  },
  draft: { type: "boolean", description: "540p at 15 fps. Fast, for iterating." },
  master: { type: "boolean", description: "1080p at the film's frame rate. For delivery." },
  "4k": { type: "boolean", description: "2160p master." },
  fps: { type: "string", value: "<n>", description: "Override the frame rate." },
  workers: {
    type: "string",
    value: "<n|auto>",
    description: "Parallel browser workers. Use 1 on weak machines.",
  },
};

const ASPECT_OPTION: OptionSpec = {
  type: "string",
  value: "<16:9|9:16|1:1|all>",
  description: "Which shape. all means every aspect in meta.aspects. Default: the first one.",
};

const JSON_OPTION: OptionSpec = {
  type: "boolean",
  description: "Print one JSON document. Progress goes to stderr as JSON lines.",
};

export function modeFrom(args: ParsedArgs, fallback: RenderMode): RenderMode {
  const picked = (["animatic", "draft", "master", "4k"] as const).filter((flag) =>
    boolOption(args, flag),
  );
  if (picked.length > 1)
    throw new UsageError(
      `Choose one of --animatic, --draft, --master and --4k, not ${picked.map((p) => `--${p}`).join(" and ")}.`,
    );
  if (picked[0] === "4k") return "master-4k";
  return picked[0] ?? fallback;
}

export function aspectsFrom(args: ParsedArgs, project: Project): Aspect[] {
  const raw = stringOption(args, "aspect");
  if (raw === undefined) return [project.video.meta.aspects[0] as Aspect];
  if (raw === "all") return [...project.video.meta.aspects];
  if ((ASPECTS as readonly string[]).includes(raw)) return [raw as Aspect];
  throw new UsageError(`--aspect must be 16:9, 9:16, 1:1 or all, got "${raw}".`);
}

function workersFrom(args: ParsedArgs): number | "auto" | undefined {
  const raw = stringOption(args, "workers");
  if (raw === undefined || raw === "auto") return raw;
  const n = Number(raw);
  if (!(Number.isInteger(n) && n >= 1))
    throw new UsageError(`--workers must be a whole number of at least 1 or "auto".`);
  return n;
}

/**
 * With --json, every progress event is one line of JSON on stderr, so stdout stays a single document.
 * Without it, a few readable lines tell a person what is happening.
 */
export function progressSink(io: IO, json: boolean): ProgressSink {
  let lastDecile = -1;
  return (event: ProgressEvent) => {
    if (json) {
      io.stderr.write(`${JSON.stringify(event)}\n`);
      return;
    }
    if (event.type === "stage") {
      const text =
        event.stage === "plan"
          ? `${event.segments} clips: ${event.cached} reused, ${event.toRender} to render${Array.isArray(event.labels) && event.labels.length ? ` (${(event.labels as string[]).join(", ")})` : ""}`
          : event.stage === "render"
            ? `rendering ${event.frames} frames at ${event.fps} fps`
            : event.stage === "encode"
              ? `encoding ${event.label} (${event.index}/${event.total})`
              : event.stage === "done"
                ? `wrote ${event.output}`
                : event.stage === "compile"
                  ? `compiling ${event.aspect} ${event.mode}`
                  : event.stage;
      io.stderr.write(`[${event.stage}] ${text}\n`);
    } else if (event.type === "progress" && event.phase === "capture" && event.pct !== undefined) {
      const decile = Math.floor(event.pct / 20);
      if (decile > lastDecile) {
        lastDecile = decile;
        io.stderr.write(`[render] ${event.done ?? "?"}/${event.total ?? "?"} frames\n`);
      }
    }
  };
}

const NO_FINISH_OPTION: OptionSpec = {
  type: "boolean",
  description:
    "Skip the master finishing pass (motion blur, depth of field, grade, grain, lens effects). Drafts never have it.",
};

const STYLE_OPTION: OptionSpec = {
  type: "string",
  value: "<pack>",
  description: "Render with this style pack instead of the one in video.json. Nothing is saved.",
};

function loadFor(args: ParsedArgs, io: IO): Promise<Project> {
  return loadProject(projectDir(args, io), { pack: stringOption(args, "style") });
}

function services(deps: Deps, io: IO, json: boolean): Services {
  return { engine: deps.engine, runner: deps.runner, onProgress: progressSink(io, json) };
}

function projectDir(args: ParsedArgs, io: IO): string {
  return resolve(io.cwd, args.positionals[0] ?? ".");
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export const initCommand: Command = {
  name: "init",
  summary: "Create a new video project with a starter video.json.",
  usage: `${PRODUCT.cli} init <name> [--dir <folder>] [--json]`,
  positionals: [1, 1],
  options: {
    json: JSON_OPTION,
    dir: {
      type: "string",
      value: "<folder>",
      description: "Where to create it. Default: a folder named after the video.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const dir = stringOption(args, "dir");
    const result = await initProject(
      args.positionals[0] ?? "",
      dir ? resolve(io.cwd, dir) : resolve(io.cwd, ""),
    );
    const text = [
      `Created ${result.dir}`,
      ...result.files.map((f) => `  ${f}`),
      "",
      `Next: edit video.json, then \`${PRODUCT.cli} render --draft\` and \`${PRODUCT.cli} sheet\` inside that folder.`,
    ].join("\n");
    return { ok: true, data: result, text };
  },
};

export const renderCommand: Command = {
  name: "render",
  summary: "Render a video.json project. Unchanged scenes are reused from the cache.",
  usage: `${PRODUCT.cli} render [project-dir] [--style <pack>] [--draft|--master|--4k] [--aspect 16:9|9:16|1:1|all] [--fps <n>] [--workers <n|auto>] [--force] [--no-finish] [--no-audio] [--output <file>] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    style: STYLE_OPTION,
    ...MODE_OPTIONS,
    aspect: ASPECT_OPTION,
    force: { type: "boolean", description: "Render every scene again, ignoring the cache." },
    "no-finish": NO_FINISH_OPTION,
    "no-blur": {
      type: "boolean",
      description:
        "In a master, leave out motion blur (the grade, grain and lens effects stay). Blur is most of a master's render time.",
    },
    "no-audio": {
      type: "boolean",
      description: "Leave the finished mix (audio/mix.wav) out of the file.",
    },
    output: {
      type: "string",
      short: "o",
      value: "<file>",
      description: "Where to write the film (one aspect only).",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadFor(args, io);
    const mode = modeFrom(args, "draft");
    const aspects = aspectsFrom(args, project);
    const output = stringOption(args, "output");
    if (output && aspects.length > 1)
      throw new UsageError("--output works with one aspect. Use --aspect 16:9, for example.");
    const sink = services(deps, io, boolOption(args, "json"));
    const renders = [];
    for (const aspect of aspects) {
      renders.push(
        await renderFilm(project, sink, {
          aspect,
          mode,
          fps: numberOption(args, "fps"),
          workers: workersFrom(args),
          force: boolOption(args, "force"),
          audio: !boolOption(args, "no-audio"),
          ...(boolOption(args, "no-finish") ? { finish: false } : {}),
          ...(boolOption(args, "no-blur") ? { blur: false } : {}),
          output: output ? resolve(io.cwd, output) : undefined,
        }),
      );
    }
    const lines = renders.flatMap((r) => [
      `${r.aspect}  ${r.output}`,
      `  ${r.durationSec.toFixed(2)}s, ${r.size.width}x${r.size.height} at ${r.fps} fps, ${(r.media.sizeBytes / 1024).toFixed(0)} KB${r.audio ? ", with sound" : ", silent"}`,
      `  ${r.rendered} of ${r.segments.length} clips rendered, ${r.reused} reused. render ${seconds(r.timings.renderMs)}, encode ${seconds(r.timings.encodeMs)}, assemble ${seconds(r.timings.assembleMs)}, total ${seconds(r.timings.totalMs)}`,
      ...(r.finish.length > 0
        ? [
            `  finishing: ${r.finish.join(", ")}${r.extraFrames > 0 ? `, motion blur renders ${r.extraFrames} extra sub-frames` : ""}`,
          ]
        : []),
      ...r.diagnostics.map(
        (d) =>
          `  ${d.severity} ${d.code}${d.scene ? ` (${d.scene}${d.layer ? `/${d.layer}` : ""})` : ""}: ${d.message}`,
      ),
    ]);
    lines.push("", `Look before you hand it over: ${PRODUCT.cli} sheet --aspect ${aspects[0]}`);
    return { ok: true, data: { mode, renders }, text: lines.join("\n") };
  },
};

export const stillCommand: Command = {
  name: "still",
  summary: "Render one frame of the film at a time, as a PNG.",
  usage: `${PRODUCT.cli} still [project-dir] --at <seconds> [--aspect 16:9|9:16|1:1] [--draft|--master|--4k] [--out <file.png>] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    style: STYLE_OPTION,
    at: { type: "string", value: "<seconds>", description: "Time in the film. Required." },
    ...MODE_OPTIONS,
    aspect: { ...ASPECT_OPTION, description: "Which shape. Default: the first one." },
    out: { type: "string", value: "<file.png>", description: "Where to write the frame." },
    "no-finish": NO_FINISH_OPTION,
  },
  async run(args, io, deps): Promise<CommandResult> {
    const at = numberOption(args, "at");
    if (at === undefined) throw new UsageError("still needs --at <seconds>, for example --at 2.5");
    const project = await loadFor(args, io);
    const [aspect] = aspectsFrom(args, project);
    const out = stringOption(args, "out");
    const still = await renderStillAt(project, services(deps, io, boolOption(args, "json")), {
      aspect: aspect as Aspect,
      mode: modeFrom(args, "master"),
      atSec: at,
      output: out ? resolve(io.cwd, out) : undefined,
      fps: numberOption(args, "fps"),
      ...(boolOption(args, "no-finish") ? { finish: false } : {}),
    });
    return {
      ok: true,
      data: still,
      text: `${still.output}\n  ${still.size.width}x${still.size.height}, frame ${still.frame} (${still.atSec.toFixed(3)}s)`,
    };
  },
};

export const sheetCommand: Command = {
  name: "sheet",
  summary:
    "Make a contact sheet to look at: one frame per scene plus the middle of every transition.",
  usage: `${PRODUCT.cli} sheet [project-dir] [--aspect 16:9|9:16|1:1|all] [--at <s,s,...>] [--draft|--master] [--out <file.png>] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    style: STYLE_OPTION,
    aspect: ASPECT_OPTION,
    at: {
      type: "string",
      value: "<s,s,...>",
      description: "Show these film times instead of the automatic ones.",
    },
    draft: MODE_OPTIONS.draft as OptionSpec,
    master: MODE_OPTIONS.master as OptionSpec,
    out: {
      type: "string",
      value: "<file.png>",
      description: "Where to write the sheet (one aspect only).",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadFor(args, io);
    const aspects = aspectsFrom(args, project);
    const out = stringOption(args, "out");
    if (out && aspects.length > 1) throw new UsageError("--out works with one aspect.");
    const atRaw = stringOption(args, "at");
    const at = atRaw?.split(",").map((t) => Number(t.trim()));
    if (at?.some((t) => !Number.isFinite(t) || t < 0))
      throw new UsageError(`--at must be comma separated seconds, got "${atRaw}".`);
    const sheets = [];
    for (const aspect of aspects) {
      sheets.push(
        await renderSheet(project, services(deps, io, boolOption(args, "json")), {
          aspect,
          mode: modeFrom(args, "draft"),
          at,
          output: out ? resolve(io.cwd, out) : undefined,
        }),
      );
    }
    const text = sheets
      .flatMap((s) => [s.output, ...s.tiles.map((t) => `  ${t.atSec.toFixed(2)}s  ${t.label}`)])
      .join("\n");
    return { ok: true, data: { sheets }, text };
  },
};

export const exportCommand: Command = {
  name: "export",
  summary:
    "Export a finished file: mp4, webm, gif (size limited), a png frame, or the poster frame.",
  usage: `${PRODUCT.cli} export [project-dir] --format mp4|webm|gif|png|poster [--aspect 16:9|9:16|1:1|all] [--draft|--master|--4k] [--at <s>] [--out <file>] [--max-mb <n>] [--gif-width <px>] [--gif-fps <n>] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    format: {
      type: "string",
      value: "<mp4|webm|gif|png|poster>",
      description: "What to export. Required.",
    },
    style: STYLE_OPTION,
    ...MODE_OPTIONS,
    aspect: ASPECT_OPTION,
    at: { type: "string", value: "<seconds>", description: "For png: the time to capture." },
    out: { type: "string", value: "<file>", description: "Where to write it (one aspect only)." },
    "max-mb": {
      type: "string",
      value: "<n>",
      description: "GIF size limit in megabytes. Default 8.",
    },
    "gif-width": { type: "string", value: "<px>", description: "GIF width. Default 640." },
    "gif-fps": { type: "string", value: "<n>", description: "GIF frame rate. Default 15." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const format: ExportFormat = parseFormat(stringOption(args, "format"));
    const project = await loadFor(args, io);
    const aspects = aspectsFrom(args, project);
    const out = stringOption(args, "out");
    if (out && aspects.length > 1) throw new UsageError("--out works with one aspect.");
    const sink = services(deps, io, boolOption(args, "json"));
    const exports = [];
    for (const aspect of aspects) {
      exports.push(
        await exportFilm(project, sink, {
          aspect,
          mode: modeFrom(args, "master"),
          format,
          at: numberOption(args, "at"),
          output: out ? resolve(io.cwd, out) : undefined,
          fps: numberOption(args, "fps"),
          workers: workersFrom(args),
          maxMb: numberOption(args, "max-mb"),
          gifWidth: numberOption(args, "gif-width"),
          gifFps: numberOption(args, "gif-fps"),
        }),
      );
    }
    const text = exports
      .map((e) => `${e.aspect}  ${e.output}  (${(e.bytes / 1024).toFixed(0)} KB)`)
      .join("\n");
    return { ok: true, data: { exports }, text };
  },
};

export const checkCommand: Command = {
  name: "check",
  summary:
    "Check that the film fits every aspect: nothing clipped, overlapping or too short to read. Add --browser for a real browser audit.",
  usage: `${PRODUCT.cli} check [project-dir] [--style <pack>] [--aspect 16:9|9:16|1:1|all] [--browser] [--platform tiktok|reels|shorts|all] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    aspect: {
      ...ASPECT_OPTION,
      description: "Which shape. Default: every aspect in meta.aspects.",
    },
    style: STYLE_OPTION,
    browser: {
      type: "boolean",
      description:
        "Also load the film in a real browser and audit layout, errors and text contrast.",
    },
    platform: {
      type: "string",
      value: "<tiktok|reels|shorts|all>",
      description:
        "On 9:16, warn about content under that platform's own buttons, header and caption area.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadFor(args, io);
    const platformArg = stringOption(args, "platform");
    const platforms = platformArg
      ? platformArg === "all"
        ? listPlatforms()
        : platformArg.split(",")
      : undefined;
    if (platforms) {
      for (const name of platforms) {
        if (!listPlatforms().includes(name)) {
          throw new UsageError(
            `Unknown platform "${name}". Use ${listPlatforms().join(", ")} or all.`,
          );
        }
      }
    }
    const wanted = stringOption(args, "aspect");
    const aspects = wanted ? aspectsFrom(args, project) : [...project.video.meta.aspects];
    const results = [];
    let ok = true;
    for (const aspect of aspects) {
      let diagnostics = [] as ReturnType<typeof compileProject>["diagnostics"];
      let compileError: string | undefined;
      try {
        diagnostics = compileProject(
          project,
          aspect,
          modeSettings("master", project.video),
          false,
          platforms,
        ).diagnostics;
      } catch (error) {
        if (error instanceof ProjectError && Array.isArray(error.details)) {
          diagnostics = error.details as typeof diagnostics;
          compileError = error.message;
        } else throw error;
      }
      if (!compileError) {
        try {
          for (const f of captionCollisions(project, aspect)) {
            diagnostics = [
              ...diagnostics,
              {
                severity: "error",
                code: f.rule,
                ...(f.scene ? { scene: f.scene } : {}),
                message: f.message,
                fix: f.fix,
              } as (typeof diagnostics)[number],
            ];
          }
        } catch {
          /* a film that does not compile has nothing to collide */
        }
      }
      const errors = diagnostics.filter((d) => d.severity === "error").length;
      let browser: Awaited<ReturnType<typeof auditFilm>> | undefined;
      if (boolOption(args, "browser") && errors === 0) {
        browser = await auditFilm(project, services(deps, io, boolOption(args, "json")), {
          aspect,
        });
      }
      const passed = errors === 0 && (browser?.ok ?? true);
      ok &&= passed;
      results.push({
        aspect,
        ok: passed,
        errors,
        warnings: diagnostics.length - errors,
        diagnostics,
        ...(compileError ? { compileError } : {}),
        ...(browser ? { browser } : {}),
      });
    }
    // the words and the pace: copy lint, and the film's energy against its genre's target
    let words: ReturnType<typeof lintFilmWords> | undefined;
    if (aspects[0]) {
      try {
        const mix = mixPath(project);
        const loud = mix ? await loudnessPerSecond(mix, services(deps, io, true)) : [];
        words = lintFilmWords(project, aspects[0], loud);
      } catch {
        words = undefined;
      }
    }
    const wordFindings = words ? [...words.copy, ...words.pacing] : [];
    const wordErrors = wordFindings.filter((f) => f.severity === "error");
    ok &&= wordErrors.length === 0;
    const lines = results.flatMap((r) => [
      `${r.aspect}: ${r.ok ? "ok" : "problems"} (${r.errors} errors, ${r.warnings} warnings${r.browser ? `; browser: ${r.browser.errors.length} errors, ${r.browser.warnings.length} warnings` : ""})`,
      ...(r.diagnostics.length ? [formatDiagnostics(r.diagnostics)] : []),
      ...(r.browser
        ? [...r.browser.errors, ...r.browser.warnings].map(
            (f) =>
              `  browser ${f.severity} ${f.section}/${f.code}${f.timeSec !== undefined ? ` at ${f.timeSec}s` : ""}: ${f.message}`,
          )
        : []),
    ]);
    if (wordFindings.length > 0) {
      lines.push(
        `words and pace: ${wordErrors.length} errors, ${wordFindings.length - wordErrors.length} warnings or notes`,
        ...wordFindings.map(
          (f) =>
            `  ${f.severity} ${f.rule}${f.scene ? ` in ${f.scene}` : ""}: ${f.message}\n    fix: ${f.fix}`,
        ),
      );
    }
    return {
      ok,
      data: { results, copy: words?.copy ?? [], pacing: words?.pacing ?? [] },
      text: lines.join("\n"),
      ...(ok
        ? {}
        : {
            error: {
              code: "check-failed",
              message: "The film has problems in at least one aspect.",
            },
          }),
    };
  },
};

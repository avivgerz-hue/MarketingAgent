import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import {
  boolOption,
  type Command,
  type CommandResult,
  type Deps,
  type IO,
  numberOption,
  stringOption,
  UsageError,
} from "../types.js";
import {
  diffVersions,
  EDIT_ENTRIES,
  EditError,
  editProject,
  loadProject,
  type PatchOp,
  parsePointer,
  projectPaths,
  readIndex,
  readSnapshot,
  renderDiffSheet,
  renderFilm,
  restoreVersion,
  sceneHashes,
  VersionError,
} from "./project-api.js";
import { progressSink } from "./video.js";

const JSON_OPTION = { type: "boolean", description: "Print one JSON document." } as const;

function short(value: unknown): string {
  const text = JSON.stringify(value);
  if (text === undefined) return "(none)";
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

function valueAt(doc: unknown, path: string): unknown {
  let node = doc as Record<string, unknown> | undefined;
  for (const part of parsePointer(path)) {
    if (node === undefined || node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part] as Record<string, unknown> | undefined;
  }
  return node;
}

/** "scenes/2/duration" read as "scene reveal duration", with the value before and after. */
function changeLine(op: PatchOp, before: unknown, after: unknown): string {
  const parts = parsePointer(op.path);
  let label = parts.join(".");
  if (parts[0] === "scenes" && parts[1] !== undefined && /^\d+$/.test(parts[1])) {
    const id = (after as { scenes?: { id: string }[] })?.scenes?.[Number(parts[1])]?.id;
    if (id) label = `scene ${id}.${parts.slice(2).join(".")}`.replace(/\.$/, "");
  }
  if (op.op === "add") return `+ ${label}: ${short(op.value)}`;
  if (op.op === "remove") return `- ${label} (was ${short(valueAt(before, op.path))})`;
  return `~ ${label}: ${short(valueAt(before, op.path))} -> ${short(op.value)}`;
}

function dirFrom(args: { positionals: string[] }, io: IO, index: number): string {
  return resolve(io.cwd, args.positionals[index] ?? ".");
}

function versionNumber(text: string | undefined, head: number, name: string): number {
  if (text === undefined) throw new UsageError(`${name} needs a version number.`);
  if (text === "head" || text === "latest") return head;
  if (text === "prev") return Math.max(1, head - 1);
  const n = Number(text.replace(/^v/i, ""));
  if (!Number.isInteger(n) || n < 1)
    throw new UsageError(
      `${name} must be a version number such as 2, or head, or prev. Got "${text}".`,
    );
  return n;
}

export const versionsCommand: Command = {
  name: "versions",
  summary:
    "List the versions of video.json: every edit, restore and hand change is one, with its patch and a plain summary.",
  usage: `${PRODUCT.cli} versions [project-dir] [--json]`,
  positionals: [0, 1],
  options: { json: JSON_OPTION },
  async run(args, io): Promise<CommandResult> {
    const dir = dirFrom(args, io, 0);
    await loadProject(dir); // records the file as it is now
    const index = readIndex(dir);
    if (!index) throw new UsageError("This project has no versions yet.");
    const lines = index.versions.map((v) => {
      const mark = v.v === index.head ? "*" : " ";
      return `${mark} v${v.v}  ${v.at.slice(0, 19).replace("T", " ")}  ${v.source.padEnd(8)} ${v.label}${v.summary.length ? `\n         ${v.summary.join("; ")}` : ""}`;
    });
    return {
      ok: true,
      data: {
        head: index.head,
        versions: index.versions.map(({ ops, ...rest }) => ({ ...rest, changes: ops.length })),
      },
      text: [
        ...lines,
        "",
        `* is the current video.json. \`${PRODUCT.cli} restore <v>\` brings one back, \`${PRODUCT.cli} diff <a> <b>\` compares two.`,
      ].join("\n"),
    };
  },
};

export const restoreCommand: Command = {
  name: "restore",
  summary:
    "Bring an older version of video.json back as a new version. Nothing in history is lost.",
  usage: `${PRODUCT.cli} restore <version> [project-dir] [--json]`,
  positionals: [1, 2],
  options: { json: JSON_OPTION },
  async run(args, io): Promise<CommandResult> {
    const dir = dirFrom(args, io, 1);
    await loadProject(dir);
    const index = readIndex(dir);
    const v = versionNumber(args.positionals[0], index?.head ?? 1, "restore");
    try {
      const result = restoreVersion(dir, v);
      return {
        ok: true,
        data: result,
        text: [
          `video.json is back to version ${result.restored}, saved as version ${result.version}.`,
          ...(result.savedBefore
            ? [`Your changes since then are kept as version ${result.savedBefore}.`]
            : []),
          `Sound that was generated for a later version (voice, music, mix) may no longer match: run \`${PRODUCT.cli} render --draft\` and look, and redo voice or music if the words or length changed.`,
        ].join("\n"),
      };
    } catch (error) {
      if (error instanceof VersionError) throw new UsageError(error.message);
      throw error;
    }
  },
};

export const diffCommand: Command = {
  name: "diff",
  summary:
    "Compare two versions: the fields that changed, the scenes that changed, and a side by side sheet of the pictures.",
  usage: `${PRODUCT.cli} diff <a> <b> [project-dir] [--no-sheet] [--out <file.png>] [--aspect 16:9|9:16|1:1] [--json]`,
  positionals: [2, 3],
  options: {
    json: JSON_OPTION,
    "no-sheet": { type: "boolean", description: "Only the fields and scenes, no pictures." },
    out: { type: "string", value: "<file.png>", description: "Where to write the sheet." },
    aspect: {
      type: "string",
      value: "<aspect>",
      description: "Which shape to draw. Default: the newer version's first.",
    },
  },
  async run(args, io, deps: Deps): Promise<CommandResult> {
    const dir = dirFrom(args, io, 2);
    const project = await loadProject(dir);
    const index = readIndex(dir);
    const head = index?.head ?? 1;
    const a = versionNumber(args.positionals[0], head, "diff");
    const b = versionNumber(args.positionals[1], head, "diff");
    let diff: ReturnType<typeof diffVersions>;
    try {
      diff = diffVersions(dir, a, b);
    } catch (error) {
      if (error instanceof VersionError) throw new UsageError(error.message);
      throw error;
    }
    const before = readSnapshot(dir, a);
    const after = readSnapshot(dir, b);
    // scenes whose own settings are the same can still look different: a new pack changes every picture
    const readAsset = (path: string) => project.readAsset(path);
    const shape = (after as { meta: { aspects: string[] } }).meta.aspects[0] as never;
    const hashBefore = sceneHashes(before as never, shape, readAsset);
    const hashAfter = sceneHashes(after as never, shape, readAsset);
    const pictures = [...hashAfter]
      .filter(([id, h]) => hashBefore.has(id) && hashBefore.get(id) !== h)
      .map(([id]) => id);
    const lines = [
      `v${a} -> v${b}: ${diff.ops.length} change${diff.ops.length === 1 ? "" : "s"}`,
      ...diff.ops.slice(0, 40).map((op) => `  ${changeLine(op, before, after)}`),
      ...(diff.ops.length > 40 ? [`  ... and ${diff.ops.length - 40} more (use --json)`] : []),
      "",
      `scenes edited: ${diff.scenes.changed.join(", ") || "none"}`,
      `pictures that look different: ${pictures.length === 0 ? "none" : pictures.length === hashAfter.size ? "all of them" : pictures.join(", ")}`,
      ...(diff.scenes.added.length ? [`scenes added: ${diff.scenes.added.join(", ")}`] : []),
      ...(diff.scenes.removed.length ? [`scenes removed: ${diff.scenes.removed.join(", ")}`] : []),
      `scenes with the same settings: ${diff.scenes.unchanged.length}`,
    ];
    let sheet: Awaited<ReturnType<typeof renderDiffSheet>> | undefined;
    if (!boolOption(args, "no-sheet") && diff.ops.length > 0) {
      const aspect = stringOption(args, "aspect");
      const out = stringOption(args, "out");
      sheet = await renderDiffSheet(
        project,
        {
          engine: deps.engine,
          runner: deps.runner,
          onProgress: progressSink(io, boolOption(args, "json")),
        },
        {
          from: before as never,
          to: after as never,
          labels: [`v${a}`, `v${b}`],
          ...(aspect ? { aspect: aspect as never } : {}),
          output: out ? resolve(io.cwd, out) : `${projectPaths(dir).renders}/diff-v${a}-v${b}.png`,
          // scenes that changed first; with a film wide change every scene is shown
          ...(diff.scenes.changed.length > 0 &&
          diff.scenes.changed.length < diff.scenes.unchanged.length + diff.scenes.changed.length
            ? { scenes: diff.scenes.changed }
            : {}),
        },
      );
      lines.push("", `side by side (left v${a}, right v${b}): ${sheet.output}`);
    }
    return { ok: true, data: { ...diff, ops: diff.ops, pictures, sheet }, text: lines.join("\n") };
  },
};

function listVocabulary(): string {
  const groups = new Map<string, string[]>();
  for (const e of EDIT_ENTRIES) {
    const list = groups.get(e.category) ?? [];
    list.push(`  ${e.examples[0]?.padEnd(44)} ${e.title}`);
    groups.set(e.category, list);
  }
  return [...groups].map(([category, rows]) => `${category}\n${rows.join("\n")}`).join("\n\n");
}

export const editCommand: Command = {
  name: "edit",
  summary:
    'Change the film with a plain request ("make it punchier", "switch to retro synthwave and make it vertical"). Only what was asked changes; --dry-run shows exactly what.',
  usage: `${PRODUCT.cli} edit "<request>" [project-dir] [--dry-run] [--render] [--list] [--json]`,
  positionals: [0, 2],
  options: {
    json: JSON_OPTION,
    "dry-run": { type: "boolean", description: "Show the concrete changes and write nothing." },
    render: {
      type: "boolean",
      description: "After the edit, render a draft and say how many clips were reused.",
    },
    list: { type: "boolean", description: "List every request the tool understands." },
    aspect: {
      type: "string",
      value: "<aspect>",
      description: "With --render: which shape. Default: the first.",
    },
  },
  async run(args, io, deps: Deps): Promise<CommandResult> {
    if (boolOption(args, "list")) {
      return {
        ok: true,
        data: {
          entries: EDIT_ENTRIES.map((e) => ({
            id: e.id,
            category: e.category,
            title: e.title,
            does: e.does,
            examples: e.examples,
          })),
        },
        text: listVocabulary(),
      };
    }
    const request = args.positionals[0];
    if (!request)
      throw new UsageError(
        `edit needs a request, for example: ${PRODUCT.cli} edit "make it punchier" --dry-run (or --list).`,
      );
    const dir = dirFrom(args, io, 1);
    const dry = boolOption(args, "dry-run");
    try {
      const result = await editProject(dir, request, { dryRun: dry });
      const lines = [
        ...result.steps.map((s) => `${dry ? "would do" : "did"}: ${s.title}  ("${s.words}")`),
        "",
        `${result.ops.length} change${result.ops.length === 1 ? "" : "s"}:`,
        ...result.ops.slice(0, 30).map((op) => `  ${changeLine(op, result.before, result.video)}`),
        ...(result.ops.length > 30
          ? [`  ... and ${result.ops.length - 30} more (use --json)`]
          : []),
        "",
        `change guard: ${result.guard.unchanged.length} scene${result.guard.unchanged.length === 1 ? "" : "s"} keep their picture exactly${result.guard.changed.length ? `, ${result.guard.changed.length} change (${result.guard.changed.slice(0, 6).join(", ")}${result.guard.changed.length > 6 ? ", ..." : ""})` : ""}`,
        ...result.notes.map((n) => `note: ${n}`),
        ...(result.next.length > 0 ? [`now run: ${result.next.join(", ")}`] : []),
        dry
          ? "(dry run: video.json is unchanged)"
          : `saved as version ${result.version}${result.savedBefore && result.savedBefore > 1 ? ` (your changes made by hand before it are version ${result.savedBefore})` : ""}. \`${PRODUCT.cli} restore ${(result.version ?? 2) - 1}\` undoes it.`,
      ];
      let rendered: Awaited<ReturnType<typeof renderFilm>> | undefined;
      if (boolOption(args, "render") && !dry) {
        const project = await loadProject(dir);
        const aspect = (stringOption(args, "aspect") ?? project.video.meta.aspects[0]) as never;
        rendered = await renderFilm(
          project,
          {
            engine: deps.engine,
            runner: deps.runner,
            onProgress: progressSink(io, boolOption(args, "json")),
          },
          {
            aspect,
            mode: "draft",
            workers: undefined,
            ...(numberOption(args, "fps") ? { fps: numberOption(args, "fps") } : {}),
          },
        );
        lines.push(
          `draft: ${rendered.output}`,
          `  ${rendered.rendered} of ${rendered.segments.length} clips rendered, ${rendered.reused} reused from the cache, ${(rendered.timings.totalMs / 1000).toFixed(1)} s`,
        );
      }
      return {
        ok: true,
        data: { ...result, before: undefined, video: undefined, rendered },
        text: lines.join("\n"),
      };
    } catch (error) {
      if (error instanceof EditError) {
        return {
          ok: false,
          error: {
            code: error.code,
            message: error.message,
            details: { fix: error.fix, ...(error.details as object | undefined) },
          },
          text: `${error.message}${error.fix ? `\n  fix: ${error.fix}` : ""}`,
        };
      }
      throw error;
    }
  },
};

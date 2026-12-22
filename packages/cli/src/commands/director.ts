import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { iconNames } from "@marketingagent/scenes";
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
import { skillSource } from "./install-skill.js";
import {
  type Aspect,
  addBet,
  addLearning,
  applyVariant,
  BET_RESULTS,
  buildResearch,
  CHANNELS,
  CONTEXT_FILE,
  type Concept,
  checkConcepts,
  checkConceptsCompile,
  checkContext,
  checkGoal,
  checkLaunch,
  conceptToVideo,
  contextMarkdown,
  emptyContext,
  endBet,
  exportLaunch,
  findConcept,
  findContextFile,
  findGoalFile,
  GOAL_FILE,
  initProject,
  intake,
  lintFilmWords,
  loadLibrary,
  loadProject,
  makeVariants,
  newGoal,
  nextActions,
  ProjectError,
  parsePasted,
  planWeek,
  progress,
  readConcepts,
  readContext,
  readGoal,
  readLaunch,
  readSources,
  recordCount,
  recordResults,
  renderBoard,
  renderVariants,
  researchSummary,
  retimeToVoice,
  type Services,
  SOURCES,
  scaffoldConcepts,
  scaffoldLaunch,
  searchLibrary,
  showLibrarySkill,
  startBet,
  WEEK_CHANNELS,
  WEEK_FORMATS,
  weekMarkdown,
  writeConcepts,
  writeContext,
  writeGoal,
  writeLaunch,
} from "./project-api.js";
import { progressSink } from "./video.js";

const JSON_OPTION = { type: "boolean", description: "Print one JSON document." } as const;

function services(deps: Deps, io: IO, json: boolean): Services {
  return { engine: deps.engine, runner: deps.runner, onProgress: progressSink(io, json) };
}

export const intakeCommand: Command = {
  name: "intake",
  summary:
    "Read a one line brief: what it already says, what was decided for you, and the (at most three) questions worth asking, each with its default.",
  usage: `${PRODUCT.cli} intake "<brief>" [--json]`,
  positionals: [1, 1],
  options: { json: JSON_OPTION },
  async run(args, io): Promise<CommandResult> {
    const file = findContextFile(io.cwd);
    const ctx = file ? await readContext(file) : undefined;
    const result = intake(args.positionals[0] as string, ctx);
    const a = result.analysis;
    const lines = [
      `${a.subject.name} (${a.subject.category}): ${a.genre}, ${a.duration} s, ${a.aspects.join(" and ")}, ${a.pack}`,
      `stated in the brief: ${a.stated.join(", ") || "nothing but the subject"}`,
      ...(result.questions.length > 0
        ? [
            "ask (the default applies if the user does not answer):",
            ...result.questions.map((q) => `  ${q.question}  [default: ${q.default}]`),
          ]
        : ["nothing to ask: the brief answers it"]),
      `just make it: ${result.justMakeIt}`,
      ...(file
        ? [`read ${file}`]
        : [`no marketing-context.json found (run \`${PRODUCT.cli} context init\`)`]),
    ];
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const conceptsCommand: Command = {
  name: "concepts",
  summary:
    "Three creative directions for a brief (a scaffold you fill in), a check that they are real and different, and a way to pick one into video.json.",
  usage: `${PRODUCT.cli} concepts "<brief>" [--n 3] [--out concepts.json] | concepts --check [concepts.json] | concepts --pick <id> [concepts.json] [--dir <project>] [--force] [--json]`,
  positionals: [0, 2],
  options: {
    json: JSON_OPTION,
    n: { type: "string", value: "<2-4>", description: "How many directions. Default 3." },
    out: {
      type: "string",
      value: "<file>",
      description: "Where to write the scaffold. Default concepts.json.",
    },
    check: { type: "boolean", description: "Validate a filled in concepts file." },
    pick: {
      type: "string",
      value: "<id>",
      description: "Write this concept into the project's video.json.",
    },
    dir: {
      type: "string",
      value: "<folder>",
      description: "With --pick: the project folder. Default: the current folder.",
    },
    force: {
      type: "boolean",
      description: "With --pick: replace a video.json that already has your scenes.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const pick = stringOption(args, "pick");
    if (boolOption(args, "check") || pick) {
      const file = resolve(io.cwd, args.positionals[0] ?? "concepts.json");
      const doc = await readConcepts(file);
      if (!pick) {
        const base = checkConcepts(doc);
        // only build them once the words are in: an empty scaffold has plenty to say already
        const problems = base.some((p) => p.severity === "error" && p.rule !== "concept-compile")
          ? base
          : [...base, ...checkConceptsCompile(doc)];
        const errors = problems.filter((p) => p.severity === "error");
        const text = problems.length
          ? problems
              .map((p) => `${p.severity} ${p.rule} [${p.concept}]: ${p.message}\n    fix: ${p.fix}`)
              .join("\n")
          : `${doc.concepts.length} concepts, no problems.`;
        return {
          ok: errors.length === 0,
          data: { problems },
          text,
          ...(errors.length
            ? {
                error: {
                  code: "concepts-incomplete",
                  message: `${errors.length} problems to fix.`,
                },
              }
            : {}),
        };
      }
      const concept = findConcept(doc, pick);
      const blocking = checkConcepts(doc).filter(
        (p) => p.severity === "error" && p.concept.split("+").includes(concept.id),
      );
      if (blocking.length > 0 && !boolOption(args, "force")) {
        throw new UsageError(
          `Concept "${concept.id}" is not finished:\n${blocking.map((p) => `  ${p.rule}: ${p.message}`).join("\n")}\nFix it, or pass --force.`,
        );
      }
      const dir = resolve(io.cwd, stringOption(args, "dir") ?? ".");
      const videoFile = join(dir, "video.json");
      if (existsSync(videoFile)) {
        const current = JSON.parse(await readFile(videoFile, "utf8")) as { scenes?: unknown[] };
        if ((current.scenes?.length ?? 0) > 4 && !boolOption(args, "force"))
          throw new UsageError(
            "video.json already has scenes. Pass --force to replace it with the concept.",
          );
      } else {
        await initProject(doc.analysis.subject.name, dir);
      }
      const video = conceptToVideo(doc, concept);
      await writeFile(videoFile, `${JSON.stringify(video, null, 2)}\n`);
      doc.chosen = concept.id;
      await writeConcepts(file, doc);
      await loadProject(dir);
      return {
        ok: true,
        data: { dir, video: videoFile, concept: concept.id, scenes: video.scenes.length },
        text: `${videoFile}\n  concept "${concept.id}" (${concept.title}), ${video.scenes.length} scenes, pack ${concept.pack}.\n  Next: cd ${dir}, then voice, retime, music, snap, sfx, captions, mix, check, render --draft (every later command runs inside the project).`,
      };
    }
    const brief = args.positionals[0];
    if (!brief)
      throw new UsageError(
        `concepts needs a brief: ${PRODUCT.cli} concepts "a 30 second launch video for Acme".`,
      );
    const file = findContextFile(io.cwd);
    const doc = scaffoldConcepts(
      brief,
      numberOption(args, "n") ?? 3,
      file ? await readContext(file) : undefined,
    );
    const out = resolve(io.cwd, stringOption(args, "out") ?? "concepts.json");
    await writeConcepts(out, doc);
    const lines = [
      out,
      `${doc.analysis.subject.name}: ${doc.analysis.genre}, ${doc.analysis.duration} s`,
      ...doc.concepts.map((c) => `  ${c.id.padEnd(15)} ${c.pack.padEnd(18)} ${c.structure}`),
      ...(doc.analysis.context
        ? [
            `serve this promise: ${doc.analysis.context.promise || "(none set)"}; end on: ${doc.analysis.context.cta || "(none set)"}${doc.analysis.context.avoid.length ? `; never say: ${doc.analysis.context.avoid.join(", ")}` : ""}`,
          ]
        : []),
      "Fill in title, logline, hook.text, metaphor, each scene's line and params copy, then run `concepts --check`.",
    ];
    return { ok: true, data: { file: out, doc }, text: lines.join("\n") };
  },
};

export const storyboardCommand: Command = {
  name: "storyboard",
  summary:
    "Draw a concept board: 6 to 9 captioned keyframes per concept, from the real scenes in the real pack, in one image.",
  usage: `${PRODUCT.cli} storyboard [concepts.json] [--concept <id,...>] [--aspect 16:9|9:16|1:1] [--out board.png] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    concept: {
      type: "string",
      value: "<id,...>",
      description: "Only these concepts. Default: all.",
    },
    aspect: {
      type: "string",
      value: "<16:9|9:16|1:1>",
      description: "Which shape to draw. Default 16:9.",
    },
    out: {
      type: "string",
      value: "<file.png>",
      description: "Where to write the board. Default storyboard.png.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const doc = await readConcepts(resolve(io.cwd, args.positionals[0] ?? "concepts.json"));
    const aspect = (stringOption(args, "aspect") ?? "16:9") as Aspect;
    if (!["16:9", "9:16", "1:1"].includes(aspect))
      throw new UsageError("--aspect must be 16:9, 9:16 or 1:1.");
    const only = stringOption(args, "concept")
      ?.split(",")
      .map((s) => findConcept(doc, s.trim()).id);
    const started = Date.now();
    const out = resolve(io.cwd, stringOption(args, "out") ?? "storyboard.png");
    const result = await renderBoard(doc, services(deps, io, boolOption(args, "json")), {
      out,
      aspect,
      ...(only ? { only } : {}),
      workDir: resolve(io.cwd, ".marketingagent/work/storyboard"),
    });
    const seconds = (Date.now() - started) / 1000;
    return {
      ok: true,
      data: { ...result, seconds },
      text: [
        result.output,
        ...result.concepts.map(
          (c) => `  ${c.concept}: ${c.tiles.length} frames, ${c.seconds.toFixed(0)} s film`,
        ),
        `  drawn in ${seconds.toFixed(1)} s`,
      ].join("\n"),
    };
  },
};

export const retimeCommand: Command = {
  name: "retime",
  summary:
    "After `voice`: set every scene to start just before its spoken line and end where the next begins, so the picture follows the script.",
  usage: `${PRODUCT.cli} retime [project-dir] [--lead 0.3] [--hold 2.6] [--to 30] [--dry-run] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    lead: {
      type: "string",
      value: "<seconds>",
      description: "How long before its line a scene starts. Default 0.3.",
    },
    to: {
      type: "string",
      value: "<seconds>",
      description: "Make the film this long by setting the last scene's hold (at least 2.6 s).",
    },
    hold: {
      type: "string",
      value: "<seconds>",
      description: "How long the last scene holds after its line. Default 2.6.",
    },
    "dry-run": { type: "boolean", description: "Show the moves without writing video.json." },
  },
  async run(args, io): Promise<CommandResult> {
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const project = await loadProject(dir);
    const wordsFile = join(dir, "audio", "voice.words.json");
    if (!existsSync(wordsFile))
      throw new ProjectError(
        "usage",
        `There is no audio/voice.words.json. Run \`${PRODUCT.cli} voice\` first.`,
      );
    const { lines } = JSON.parse(await readFile(wordsFile, "utf8")) as {
      lines: { id: string; start: number; end: number }[];
    };
    const lead = numberOption(args, "lead");
    let hold = numberOption(args, "hold");
    const to = numberOption(args, "to");
    if (to !== undefined) {
      const lastEnd = Math.max(...lines.map((l) => l.end));
      hold = Math.max(2.6, to - lastEnd);
    }
    const { scenes, moves } = retimeToVoice(project.video, lines, {
      ...(lead !== undefined ? { lead } : {}),
      ...(hold !== undefined ? { hold } : {}),
    });
    if (!boolOption(args, "dry-run")) {
      const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8")) as {
        scenes: { id: string; start?: number; duration?: number }[];
      };
      for (const s of raw.scenes) {
        const t = scenes.find((x) => x.id === s.id);
        if (t) {
          s.start = t.start;
          s.duration = t.duration;
        }
      }
      await writeFile(project.paths.videoJson, `${JSON.stringify(raw, null, 2)}\n`);
    }
    const total = scenes.length ? (scenes.at(-1)?.start ?? 0) + (scenes.at(-1)?.duration ?? 0) : 0;
    return {
      ok: true,
      data: { moves, duration: total, written: !boolOption(args, "dry-run") },
      text: [
        ...moves.map(
          (m) =>
            `${m.scene.padEnd(14)} ${m.before.start.toFixed(2)} + ${m.before.duration.toFixed(2)}  ->  ${m.after.start.toFixed(2)} + ${m.after.duration.toFixed(2)}`,
        ),
        `film length ${total.toFixed(2)} s${boolOption(args, "dry-run") ? " (dry run, nothing written)" : ""}`,
        ...(to !== undefined && Math.abs(total - to) > 0.5
          ? [
              `The film is ${total.toFixed(1)} s, not the ${to} s you asked for: the voice and the shortest hold fill ${(total).toFixed(1)} s. Add words, lengthen \`pauseAfter\` on the lines, or ask for ${total.toFixed(0)} s.`,
            ]
          : []),
        ...(hold !== undefined && hold > 4.6
          ? [
              `The end card holds ${hold.toFixed(1)} s, which is long: give the lines more \`pauseAfter\` and run \`voice\` and \`retime\` again.`,
            ]
          : []),
      ].join("\n"),
    };
  },
};

export const copyCommand: Command = {
  name: "copy",
  summary:
    "Lint the film's words and pacing: filler, passive voice, jargon, hook, call to action, word budget, line breaks, flat or misplaced energy.",
  usage: `${PRODUCT.cli} copy [project-dir] [--aspect 16:9|9:16|1:1] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    aspect: { type: "string", value: "<aspect>", description: "Which shape. Default: the first." },
  },
  async run(args, io): Promise<CommandResult> {
    const project = await loadProject(resolve(io.cwd, args.positionals[0] ?? "."));
    const aspect = (stringOption(args, "aspect") ?? project.video.meta.aspects[0]) as Aspect;
    const r = lintFilmWords(project, aspect);
    const all = [...r.copy, ...r.pacing];
    const errors = all.filter((f) => f.severity === "error");
    return {
      ok: errors.length === 0,
      data: r,
      text: all.length
        ? all
            .map(
              (f) =>
                `${f.severity} ${f.rule}${f.scene ? ` (${f.scene})` : ""}: ${f.message}\n    fix: ${f.fix}`,
            )
            .join("\n")
        : "No copy or pacing findings.",
      ...(errors.length
        ? { error: { code: "copy-errors", message: `${errors.length} copy errors.` } }
        : {}),
    };
  },
};

export type { Concept };

export const variantsCommand: Command = {
  name: "variants",
  summary:
    "Best of N for one scene (default: the first, the hook): other templates for the same words, tones, layouts and exits, scored and drawn as strips. Choose with your eyes, then --apply.",
  usage: `${PRODUCT.cli} variants [scene] [--n 4] [--seed 1] [--out variants.png] [--apply v3] [--dir <project>] [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    n: {
      type: "string",
      value: "<2-6>",
      description: "How many versions, including the scene as it is. Default 4.",
    },
    seed: { type: "string", value: "<n>", description: "Another seed gives other candidates." },
    out: {
      type: "string",
      value: "<file.png>",
      description: "Where to write the strips. Default variants.png.",
    },
    apply: {
      type: "string",
      value: "<id>",
      description: "Write this variant (v1 is the scene as it is) into video.json.",
    },
    dir: {
      type: "string",
      value: "<folder>",
      description: "The project folder. Default: the current one.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadProject(resolve(io.cwd, stringOption(args, "dir") ?? "."));
    const sceneId = args.positionals[0] ?? project.video.scenes[0]?.id;
    if (!sceneId) throw new UsageError("The film has no scenes.");
    const n = numberOption(args, "n") ?? 4;
    if (!Number.isInteger(n) || n < 2 || n > 6)
      throw new UsageError("--n must be a whole number from 2 to 6.");
    const seed = numberOption(args, "seed") ?? 1;
    const apply = stringOption(args, "apply");
    if (apply) {
      const spec = makeVariants(project, sceneId, n, seed).find((v) => v.id === apply);
      if (!spec)
        throw new UsageError(
          `There is no variant "${apply}" for these --n and --seed. Run \`variants\` first with the same ones.`,
        );
      await applyVariant(project, spec);
      return {
        ok: true,
        data: { applied: apply, scene: sceneId, label: spec.label },
        text: `Scene "${sceneId}" is now "${spec.label}" (${spec.changes.join("; ") || "unchanged"}). Run \`check\` and render again.`,
      };
    }
    const out = resolve(io.cwd, stringOption(args, "out") ?? "variants.png");
    const started = Date.now();
    const result = await renderVariants(project, services(deps, io, boolOption(args, "json")), {
      scene: sceneId,
      n,
      seed,
      out,
      workDir: resolve(project.paths.work, "variants"),
    });
    const lines = [
      result.output,
      ...result.variants.map(
        (v) =>
          `  ${v.id}  score ${String(v.score.score).padStart(3)}  ${v.label.padEnd(24)} ${v.changes.join("; ") || "the scene as it is"}`,
      ),
      `  highest score: ${result.best}. The score is measured; open the image and choose with your eyes. Then \`variants ${sceneId} --n ${n} --seed ${seed} --apply <id>\`. (${((Date.now() - started) / 1000).toFixed(1)} s)`,
    ];
    return { ok: true, data: result, text: lines.join("\n") };
  },
};

export const iconsCommand: Command = {
  name: "icons",
  summary: "Search the icon names a template's `icon` param accepts.",
  usage: `${PRODUCT.cli} icons [word] [--json]`,
  positionals: [0, 1],
  options: { json: JSON_OPTION },
  async run(args): Promise<CommandResult> {
    const word = (args.positionals[0] ?? "").toLowerCase();
    const all = iconNames();
    const found = word ? all.filter((n) => n.includes(word)) : all;
    return {
      ok: found.length > 0,
      data: { query: word, count: found.length, icons: found.slice(0, 200) },
      text:
        found.length === 0
          ? `No icon name contains "${word}". Try a shorter word.`
          : `${found.length} icon${found.length === 1 ? "" : "s"}${word ? ` containing "${word}"` : ""}:\n${found.slice(0, 60).join(", ")}${found.length > 60 ? `, and ${found.length - 60} more (narrow the word)` : ""}`,
      ...(found.length === 0
        ? { error: { code: "no-icons", message: `No icon matches "${word}".` } }
        : {}),
    };
  },
};

export const contextCommand: Command = {
  name: "context",
  summary:
    "The product marketing context (marketing-context.json): who it is for, the promise, proof, tone, call to action, words to avoid, and what you learned. Read first by intake and concepts.",
  usage: `${PRODUCT.cli} context init ["<product name>"] [--force] | context show | context check | context learn "<note>" [--dir <folder>] [--json]`,
  positionals: [1, 2],
  options: {
    json: JSON_OPTION,
    dir: {
      type: "string",
      value: "<folder>",
      description: "Where the file lives (init) or where to start looking (others). Default: here.",
    },
    force: { type: "boolean", description: "With init: replace an existing file." },
  },
  async run(args, io): Promise<CommandResult> {
    const sub = args.positionals[0];
    const dir = resolve(io.cwd, stringOption(args, "dir") ?? ".");
    if (sub === "init") {
      const file = join(dir, CONTEXT_FILE);
      if (existsSync(file) && !boolOption(args, "force"))
        throw new UsageError(`${file} already exists. Edit it, or pass --force to start over.`);
      const ctx = emptyContext(args.positionals[1] ?? "");
      await writeContext(file, ctx);
      const issues = checkContext(ctx);
      return {
        ok: true,
        data: { file, context: ctx, missing: issues },
        text: [
          `wrote ${file}`,
          "Fill every field with what is true about the product (ask the user, or read the README), then run `context check`.",
          ...issues.map((i) => `  ${i.field}: ${i.fix}`),
        ].join("\n"),
      };
    }
    const file = findContextFile(dir);
    if (!file)
      throw new UsageError(
        `No ${CONTEXT_FILE} found. Run \`${PRODUCT.cli} context init "<product>"\`.`,
      );
    const ctx = await readContext(file);
    if (sub === "show")
      return {
        ok: true,
        data: { file, context: ctx },
        text: `${contextMarkdown(ctx)}\n\n(${file})`,
      };
    if (sub === "check") {
      const issues = checkContext(ctx);
      const errors = issues.filter((i) => i.severity === "error");
      return {
        ok: errors.length === 0,
        data: { file, issues },
        text: issues.length
          ? issues
              .map((i) => `${i.severity} ${i.field}: ${i.message}\n    fix: ${i.fix}`)
              .join("\n")
          : `${file}: complete.`,
        ...(errors.length
          ? {
              error: { code: "context-incomplete", message: `${errors.length} fields to fill in.` },
            }
          : {}),
      };
    }
    if (sub === "learn") {
      const note = args.positionals[1];
      if (!note)
        throw new UsageError(
          `context learn needs the note: ${PRODUCT.cli} context learn "hook with a number got most replies".`,
        );
      const next = addLearning(ctx, note, new Date().toISOString().slice(0, 10));
      await writeContext(file, next);
      return { ok: true, data: { file, learnings: next.learnings }, text: `added to ${file}` };
    }
    throw new UsageError(`Unknown context command "${sub}". Use init, show, check or learn.`);
  },
};

export const launchCommand: Command = {
  name: "launch",
  summary:
    "The words around a film for any place it will be posted: a kit to fill in (posts, titles, hooks, thumbnails), a check for limits, links, hype and unproven numbers, and a copy-ready export.",
  usage: `${PRODUCT.cli} launch "<product>" [--for x,hackernews,"my newsletter"] [--link <url>] [--fact "<true fact>"] [--out launch.json] | launch --check [launch.json] | launch --export [launch.json] [--out launch.md] | launch --list [--json]`,
  positionals: [0, 2],
  options: {
    json: JSON_OPTION,
    for: {
      type: "string",
      value: "<places>",
      description:
        "Comma separated places. Known ones have real limits (see --list); any other name gets a generic place. Default: x, threads, hackernews, reddit, linkedin.",
    },
    link: { type: "string", value: "<url>", description: "The one link every post points to." },
    fact: {
      type: "string",
      value: "<fact>",
      multiple: true,
      description: "A true fact the posts may state, with its numbers. Repeatable.",
    },
    out: {
      type: "string",
      value: "<file>",
      description: "Where to write. Default launch.json (launch.md with --export).",
    },
    check: { type: "boolean", description: "Check a filled in kit." },
    export: { type: "boolean", description: "Write the checked kit as copy-ready text." },
    list: { type: "boolean", description: "List the places with known shapes." },
  },
  async run(args, io): Promise<CommandResult> {
    if (boolOption(args, "list")) {
      return {
        ok: true,
        data: { places: CHANNELS },
        text: [
          ...CHANNELS.map(
            (c) =>
              `${c.id.padEnd(12)} ${c.name.padEnd(16)} ${c.slots.map((x) => `${x.id} ${x.max}`).join(", ")}  (also: ${c.aliases.join(", ") || "-"})`,
          ),
          "Any other name works too: it gets a generic place with a 600 character post.",
        ].join("\n"),
      };
    }
    if (boolOption(args, "check") || boolOption(args, "export")) {
      const file = resolve(io.cwd, args.positionals[0] ?? "launch.json");
      const kit = await readLaunch(file);
      const problems = checkLaunch(kit);
      const errors = problems.filter((p) => p.severity === "error");
      if (boolOption(args, "export")) {
        if (errors.length > 0)
          throw new UsageError(
            `The kit still has ${errors.length} errors, so it is not exported. Run \`${PRODUCT.cli} launch --check\`.`,
          );
        const out = resolve(io.cwd, stringOption(args, "out") ?? "launch.md");
        await writeFile(out, exportLaunch(kit));
        return { ok: true, data: { out, warnings: problems.length }, text: `${out}` };
      }
      return {
        ok: errors.length === 0,
        data: { problems },
        text: problems.length
          ? problems
              .map(
                (p) =>
                  `${p.severity} ${p.rule} [${p.channel}/${p.slot}]: ${p.message}\n    fix: ${p.fix}`,
              )
              .join("\n")
          : `${kit.channels.length} places, no problems.`,
        ...(errors.length
          ? { error: { code: "launch-incomplete", message: `${errors.length} problems to fix.` } }
          : {}),
      };
    }
    const product = args.positionals[0];
    const ctxFile = findContextFile(io.cwd);
    const ctx = ctxFile ? await readContext(ctxFile) : undefined;
    const name = product ?? ctx?.product.name;
    if (!name)
      throw new UsageError(
        `launch needs the product: ${PRODUCT.cli} launch "Acme" --for x,hackernews`,
      );
    const facts = args.values.fact;
    const kit = scaffoldLaunch(
      name,
      (stringOption(args, "for") ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      {
        ...(stringOption(args, "link") ? { link: stringOption(args, "link") as string } : {}),
        ...(ctx ? { ctx } : {}),
        facts: Array.isArray(facts) ? facts.filter((f): f is string => typeof f === "string") : [],
      },
    );
    const out = resolve(io.cwd, stringOption(args, "out") ?? "launch.json");
    await writeLaunch(out, kit);
    return {
      ok: true,
      data: { out, kit },
      text: [
        out,
        ...kit.channels.map(
          (c) =>
            `  ${c.name}${c.custom ? " (generic)" : ""}: ${c.slots.map((s) => `${s.label} <= ${s.max}`).join(", ")}`,
        ),
        kit.context.promise
          ? `serve this promise: ${kit.context.promise}; action: ${kit.context.cta}`
          : `no marketing-context.json: run \`${PRODUCT.cli} context init\` for the promise and action`,
        "Write three hooks and every slot's text (each slot has a hint), then run `launch --check`, then `launch --export`.",
      ].join("\n"),
    };
  },
};

function todayOf(args: Parameters<Command["run"]>[0]): string {
  const given = stringOption(args, "today");
  if (given) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(given)) throw new UsageError("--today looks like 2026-12-31.");
    return given;
  }
  return new Date().toISOString().slice(0, 10);
}

export const goalCommand: Command = {
  name: "goal",
  summary:
    "One number the business wants by a date, the bets made to reach it, and what to do this week. A goal is goal.json next to marketing-context.json. It records and advises; it never posts.",
  usage: `${PRODUCT.cli} goal init "<what it counts>" --target <n> --by <date> [--now <n>] [--force] | goal show | goal set <count> | goal next | goal week [--channels x,linkedin] [--add] | goal bet add "<what>" --why "<reason>" --metric "<number>" [--channel <name>] [--format <name>] | goal bet results <id> [--views <n>] [--clicks <n>] [--signups <n>] | goal bet start <id> | goal bet end <id> --result worked|partly|failed|dropped --note "<numbers>" | goal check [--dir <folder>] [--json]`,
  positionals: [1, 4],
  options: {
    json: JSON_OPTION,
    dir: {
      type: "string",
      value: "<folder>",
      description: "Where the file lives (init) or where to start looking. Default: here.",
    },
    target: { type: "string", value: "<n>", description: "init: the number you want." },
    by: { type: "string", value: "<date>", description: "init: the deadline, 2026-12-31." },
    now: { type: "string", value: "<n>", description: "init: where you are today. Default 0." },
    force: { type: "boolean", description: "init: replace an existing goal." },
    why: { type: "string", value: "<reason>", description: "bet add: why it should work." },
    metric: {
      type: "string",
      value: "<number>",
      description: "bet add: the number that will judge it.",
    },
    result: {
      type: "string",
      value: "<result>",
      description: "bet end: worked, partly, failed or dropped.",
    },
    channel: { type: "string", value: "<name>", description: "bet add: where it is posted." },
    format: {
      type: "string",
      value: "<name>",
      description: `bet add: the kind of film (${Object.keys(WEEK_FORMATS).join(", ")}).`,
    },
    channels: {
      type: "string",
      value: "<a,b>",
      description: `week: where the owner can post (${WEEK_CHANNELS.join(", ")}).`,
    },
    add: { type: "boolean", description: "week: record the planned bets in goal.json." },
    views: { type: "string", value: "<n>", description: "bet results: views of the post." },
    clicks: { type: "string", value: "<n>", description: "bet results: link clicks." },
    signups: { type: "string", value: "<n>", description: "bet results: signups or sales." },
    note: { type: "string", value: "<text>", description: "bet end: what happened, with numbers." },
    today: {
      type: "string",
      value: "<date>",
      description: "Pretend it is this day (tests, planning).",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const sub = args.positionals[0];
    const today = todayOf(args);
    const dir = resolve(io.cwd, stringOption(args, "dir") ?? ".");
    if (sub === "init") {
      const file = join(dir, GOAL_FILE);
      if (existsSync(file) && !boolOption(args, "force"))
        throw new UsageError(`${file} already exists. Pass --force to start a new goal.`);
      const what = args.positionals[1];
      const target = numberOption(args, "target");
      const by = stringOption(args, "by");
      if (!what || target === undefined || !by)
        throw new UsageError(
          `goal init needs what it counts, --target and --by: ${PRODUCT.cli} goal init "customers" --target 100 --by 2027-03-31`,
        );
      const goal = newGoal(what, target, by, today, numberOption(args, "now") ?? 0);
      await writeGoal(file, goal);
      const p = progress(goal, today);
      return {
        ok: true,
        data: { file, goal, progress: p },
        text: `${file}\n${goal.metric}: ${goal.start.value} to ${goal.target.value} by ${by}. Needs ${p.neededPace} per day.\nNext: \`${PRODUCT.cli} goal next\``,
      };
    }
    const file = findGoalFile(dir);
    if (!file)
      throw new UsageError(
        `No ${GOAL_FILE} found. Run \`${PRODUCT.cli} goal init "<what>" --target <n> --by <date>\`.`,
      );
    let goal = await readGoal(file);
    const ctxFile = findContextFile(dir);
    const ctx = ctxFile ? await readContext(ctxFile) : undefined;
    if (sub === "show") {
      const p = progress(goal, today);
      return {
        ok: true,
        data: { file, goal, progress: p },
        text: [
          `${goal.metric}: ${p.now} of ${goal.target.value} (${p.percent}%), ${p.daysLeft} days left, ${p.state}`,
          `pace ${p.pace}/day, needs ${p.neededPace}/day, projected ${p.projected} on the deadline`,
          ...goal.bets.map(
            (b) => `  ${b.id} [${b.status}${b.result ? `: ${b.result}` : ""}] ${b.title}`,
          ),
        ].join("\n"),
      };
    }
    if (sub === "check") {
      const problems = checkGoal(goal);
      return {
        ok: problems.length === 0,
        data: { file, problems },
        text: problems.length
          ? problems.map((x) => `${x.field}: ${x.message}\n    fix: ${x.fix}`).join("\n")
          : `${file}: ok.`,
        ...(problems.length
          ? { error: { code: "goal-incomplete", message: `${problems.length} problems.` } }
          : {}),
      };
    }
    if (sub === "next") {
      const actions = nextActions(goal, today, ctx);
      return {
        ok: true,
        data: { file, progress: progress(goal, today), actions },
        text: actions
          .map(
            (a, i) =>
              `${i + 1}. ${a.do}\n   because: ${a.because}${a.command ? `\n   run: ${a.command}` : ""}`,
          )
          .join("\n"),
      };
    }
    if (sub === "week") {
      const channels = (stringOption(args, "channels") ?? "")
        .split(",")
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean);
      const unknown = channels.filter((c) => !(WEEK_CHANNELS as readonly string[]).includes(c));
      if (unknown.length)
        throw new UsageError(
          `Unknown channel ${unknown.join(", ")}. Channels: ${WEEK_CHANNELS.join(", ")}.`,
        );
      const product = ctx?.product.name;
      const plan = planWeek(goal, today, { channels, ...(product ? { product } : {}) });
      const added: string[] = [];
      if (boolOption(args, "add")) {
        for (const b of plan.bets) {
          const r = addBet(goal, {
            title: b.title,
            why: b.why,
            metric: b.metric,
            channel: b.channel,
            format: b.format,
          });
          goal = r.goal;
          added.push(r.bet.id);
        }
        await writeGoal(file, goal);
      }
      const page = join(dirname(file), "week.md");
      const markdown = weekMarkdown(goal, plan);
      await writeFile(page, markdown);
      return {
        ok: true,
        data: { file, page, plan, added },
        text: [
          markdown.trimEnd(),
          "",
          added.length
            ? `Recorded ${added.join(", ")} as planned bets. The page is ${page}.`
            : `The page is ${page}. Nothing was added to the goal: pass --add to record the bets.`,
        ].join("\n"),
      };
    }
    if (sub === "set") {
      const n = Number(args.positionals[1]);
      if (args.positionals[1] === undefined || Number.isNaN(n))
        throw new UsageError(`goal set needs the count: ${PRODUCT.cli} goal set 37`);
      goal = recordCount(goal, n, today);
      await writeGoal(file, goal);
      const p = progress(goal, today);
      return {
        ok: true,
        data: { file, progress: p },
        text: `${goal.metric}: ${p.now} (${p.percent}%), ${p.state}`,
      };
    }
    if (sub === "bet") {
      const verb = args.positionals[1];
      if (verb === "add") {
        const title = args.positionals[2];
        const why = stringOption(args, "why");
        const metric = stringOption(args, "metric");
        if (!title || !why || !metric)
          throw new UsageError('goal bet add needs "<what>", --why and --metric.');
        const channel = stringOption(args, "channel")?.toLowerCase();
        const format = stringOption(args, "format")?.toLowerCase();
        const r = addBet(goal, {
          title,
          why,
          metric,
          ...(channel ? { channel } : {}),
          ...(format ? { format } : {}),
        });
        await writeGoal(file, r.goal);
        return { ok: true, data: { file, bet: r.bet }, text: `added ${r.bet.id}: ${r.bet.title}` };
      }
      const id = args.positionals[2];
      if (!id) throw new UsageError("goal bet start|end|results needs the bet id, for example b1.");
      if (verb === "results") {
        const views = numberOption(args, "views");
        const clicks = numberOption(args, "clicks");
        const signups = numberOption(args, "signups");
        goal = recordResults(goal, id, {
          ...(views !== undefined ? { views } : {}),
          ...(clicks !== undefined ? { clicks } : {}),
          ...(signups !== undefined ? { signups } : {}),
        });
        await writeGoal(file, goal);
        const bet = goal.bets.find((b) => b.id === id);
        return { ok: true, data: { file, bet }, text: `${id}: ${JSON.stringify(bet?.results)}` };
      }
      if (verb === "start") {
        goal = startBet(goal, id, today);
        await writeGoal(file, goal);
        return { ok: true, data: { file }, text: `${id} is running since ${today}` };
      }
      if (verb === "end") {
        const result = stringOption(args, "result");
        const note = stringOption(args, "note");
        if (!result || !note || ![...BET_RESULTS, "dropped"].includes(result))
          throw new UsageError(
            "goal bet end needs --result worked|partly|failed|dropped and --note.",
          );
        goal = endBet(goal, id, today, result as (typeof BET_RESULTS)[number] | "dropped", note);
        await writeGoal(file, goal);
        if (ctxFile && ctx) {
          const bet = goal.bets.find((b) => b.id === id);
          await writeContext(
            ctxFile,
            addLearning(ctx, `${bet?.title} -> ${result}: ${note}`, today),
          );
        }
        return {
          ok: true,
          data: { file },
          text: `${id} ${result}${ctxFile ? "; the lesson is in the context learnings" : ""}`,
        };
      }
      throw new UsageError("goal bet takes add, start, results or end.");
    }
    throw new UsageError(
      `Unknown goal command "${sub}". Use init, show, set, next, week, bet or check.`,
    );
  },
};

export const researchCommand: Command = {
  name: "research",
  summary:
    "What people say and share about a topic, from public sources (Hacker News, GitHub, Reddit) and from posts you paste (X, LinkedIn, Instagram, anywhere). Read only, no keys, no logins. Opt in: it is the one command that sends your search words to other sites.",
  usage: `${PRODUCT.cli} research "<topic>" [--sources hackernews,github,reddit] [--limit 20] [--paste <file>] [--out research.json] | research --list [--json]`,
  positionals: [0, 1],
  options: {
    json: JSON_OPTION,
    sources: {
      type: "string",
      value: "<ids>",
      description: "Comma separated. Default: hackernews,github,reddit.",
    },
    limit: { type: "string", value: "<n>", description: "Items per source, 5 to 50. Default 20." },
    paste: {
      type: "string",
      value: "<file>",
      description:
        "A text file of posts you copied: one per blank line separated block. Nothing is sent anywhere.",
    },
    out: { type: "string", value: "<file>", description: "Where to write. Default research.json." },
    list: { type: "boolean", description: "List the sources and which site each one contacts." },
    today: { type: "string", value: "<date>", description: "Stamp the file with this date." },
  },
  async run(args, io): Promise<CommandResult> {
    if (boolOption(args, "list"))
      return {
        ok: true,
        data: { sources: SOURCES },
        text: [
          ...SOURCES.map((x) => `${x.id.padEnd(11)} ${x.host.padEnd(18)} ${x.note}`),
          "--paste <file>: posts you copied from anywhere (X, LinkedIn, Instagram); nothing is sent.",
        ].join("\n"),
      };
    const topic = args.positionals[0];
    const pasteFile = stringOption(args, "paste");
    if (!topic && !pasteFile)
      throw new UsageError(
        `research needs a topic or --paste: ${PRODUCT.cli} research "habit tracker app"`,
      );
    const date = todayOf(args);
    const limit = Math.max(5, Math.min(50, numberOption(args, "limit") ?? 20));
    let items: ReturnType<typeof parsePasted> = [];
    let reports: Awaited<ReturnType<typeof readSources>>["reports"] = [];
    if (pasteFile) {
      items = parsePasted(await readFile(resolve(io.cwd, pasteFile), "utf8"));
      if (items.length === 0) throw new UsageError(`${pasteFile} has no posts in it.`);
      reports.push({ source: "pasted", ok: true, count: items.length });
    }
    if (topic) {
      const ids = (stringOption(args, "sources") ?? "hackernews,github,reddit")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const got = await readSources(topic, ids, limit, async (url, headers) => {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
        return { status: res.status, json: () => res.json() as Promise<unknown> };
      });
      items.push(...got.items);
      reports = [...reports, ...got.reports];
    }
    const doc = buildResearch(topic ?? "pasted posts", date, items, reports);
    const out = resolve(io.cwd, stringOption(args, "out") ?? "research.json");
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, `${JSON.stringify(doc, null, 2)}\n`);
    const failed = reports.filter((r) => !r.ok).length;
    return {
      ok: items.length > 0,
      data: { out, doc },
      text: `${researchSummary(doc)}\n${out}`,
      ...(items.length === 0
        ? {
            error: {
              code: "research-empty",
              message: failed ? "Every source failed; see the lines above." : "Nothing found.",
            },
          }
        : {}),
    };
  },
};

export const libraryCommand: Command = {
  name: "library",
  summary:
    "Skills by other people, kept under their own licenses: marketing, social, story, motion, 3D, design, editing and sound. Search them, then read the one that fits.",
  usage: `${PRODUCT.cli} library [--list] | library search "<words>" [--limit 8] [--dept <name>] | library show <source>/<skill> [--file <path>] | library sources [--json]`,
  positionals: [0, 2],
  options: {
    json: JSON_OPTION,
    list: { type: "boolean", description: "List every skill in the library." },
    limit: { type: "string", value: "<n>", description: "search: how many to show. Default 8." },
    dept: {
      type: "string",
      value: "<name>",
      description:
        "search: one department only: marketing, strategy, social, story, motion, 3d, design, edit, sound.",
    },
    file: {
      type: "string",
      value: "<path>",
      description: "show: another file of the skill, as the file list prints it.",
    },
  },
  async run(args): Promise<CommandResult> {
    const dir = skillSource();
    const index = await loadLibrary(dir);
    const verb = args.positionals[0] ?? (boolOption(args, "list") ? "list" : "sources");
    if (verb === "sources") {
      return {
        ok: true,
        data: { sources: index.sources, skills: index.skills.length },
        text: [
          `${index.skills.length} skills from ${index.sources.length} sources, each under its own license:`,
          ...index.sources.map(
            (s) =>
              `${s.id.padEnd(24)} ${s.license.padEnd(11)} ${s.holder}  https://github.com/${s.repo}`,
          ),
          'Next: library search "<what you need>"',
        ].join("\n"),
      };
    }
    if (verb === "list") {
      return {
        ok: true,
        data: { skills: index.skills },
        text: index.skills
          .map((s) => `${`${s.source}/${s.slug}`.padEnd(46)} ${s.description.slice(0, 80)}`)
          .join("\n"),
      };
    }
    if (verb === "search") {
      const query = args.positionals[1];
      if (!query) throw new UsageError(`Usage: ${PRODUCT.cli} library search "<words>"`);
      const limit = Number(stringOption(args, "limit") ?? 8);
      const dept = stringOption(args, "dept");
      if (dept && !index.skills.some((s) => s.dept === dept)) {
        const known = [...new Set(index.skills.map((s) => s.dept))].sort().join(", ");
        throw new UsageError(`No department "${dept}". Use one of: ${known}.`);
      }
      const hits = searchLibrary(index, query, Number.isFinite(limit) ? limit : 8, dept);
      return {
        ok: true,
        data: { query, hits },
        text:
          hits.length === 0
            ? `Nothing matches "${query}". Try fewer or plainer words, or run \`library list\`.`
            : [
                ...hits.map(
                  (h) =>
                    `${h.id.padEnd(46)} ${h.paid ? `[names paid: ${h.paid.join(", ")}] ` : ""}${h.description.slice(0, 90)}`,
                ),
                `Read one: ${PRODUCT.cli} library show ${hits[0]?.id}`,
              ].join("\n"),
      };
    }
    if (verb === "show") {
      const id = args.positionals[1];
      if (!id) throw new UsageError(`Usage: ${PRODUCT.cli} library show <source>/<skill>`);
      try {
        const doc = await showLibrarySkill(dir, id, stringOption(args, "file"));
        const others = doc.files.filter((f) => f !== (stringOption(args, "file") ?? "SKILL.md"));
        const source = index.sources.find((x) => x.id === id.split("/")[0]);
        const banner = `[Library skill by ${source?.holder ?? "another author"}, ${source?.license ?? "open"} license, from https://github.com/${source?.repo ?? ""}. It was written for other tools: take the thinking, do the work with ${PRODUCT.cli} commands. Never run the hyperframes command line, never use Remotion or GSAP, and ask the user before installing anything or running a script that came with it.]`;
        return {
          ok: true,
          data: { ...doc, notice: banner },
          text: `${banner}\n\n${doc.text}${
            others.length > 0
              ? `\n\n---\nMore files in this skill (read with --file): ${others.join(", ")}`
              : ""
          }`,
        };
      } catch (error) {
        throw new UsageError(error instanceof Error ? error.message : String(error));
      }
    }
    throw new UsageError(`Unknown library command "${verb}". Use search, show, list or sources.`);
  },
};

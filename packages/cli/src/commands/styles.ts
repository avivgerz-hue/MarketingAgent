import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT } from "@marketingagent/engine";
import {
  addStylePacks,
  loadProject,
  ProjectError,
  type RenderMode,
  renderFilm,
} from "@marketingagent/project";
import {
  addStylesRoot,
  contrastChecks,
  generateCube,
  listFontFamilies,
  listStylePacks,
  loadStylePack,
  packDir,
  validatePack,
} from "@marketingagent/scenes";
import { boolOption, type Command, type CommandResult, UsageError } from "../types.js";

const ACTIONS = ["list", "show", "validate", "luts", "reference", "add"] as const;

function packsFor(id: string | undefined): string[] {
  if (id === undefined) return listStylePacks();
  if (!listStylePacks().includes(id)) {
    throw new UsageError(
      `There is no style pack "${id}". Available: ${listStylePacks().join(", ")}.`,
    );
  }
  return [id];
}

export const stylesCommand: Command = {
  name: "styles",
  summary:
    "List, inspect and validate the style packs, generate their color grades, and render their golden references.",
  usage: `${PRODUCT.cli} styles <list|show|validate|luts|reference> [pack] [--draft] [--json]\n       ${PRODUCT.cli} styles add <git-url|folder> [--force] [--dry-run] [--json]`,
  positionals: [1, 2],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    fonts: { type: "boolean", description: "With list: also list the bundled font families." },
    force: { type: "boolean", description: "With add: replace a pack the project already has." },
    "dry-run": { type: "boolean", description: "With add: check the pack and copy nothing." },
    draft: {
      type: "boolean",
      description:
        "With reference: render a quick draft (540p, no finishing pass) instead of the master.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const [action, id] = args.positionals as [string, string | undefined];
    // A brand's own packs (made by `brand --from`) live in the project.
    if (existsSync(join(io.cwd, "styles"))) addStylesRoot(join(io.cwd, "styles"));
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new UsageError(`Unknown styles action "${action}". Use one of: ${ACTIONS.join(", ")}.`);
    }

    if (action === "add") {
      if (id === undefined) throw new UsageError("styles add needs a git URL or a folder.");
      try {
        const out = await addStylePacks(id, io.cwd, {
          force: boolOption(args, "force"),
          dryRun: boolOption(args, "dry-run"),
          runner: deps.runner,
        });
        return {
          ok: true,
          data: out,
          text: [
            ...out.added.map(
              (p) =>
                `${out.dryRun ? "would add" : "added"} ${p.id} (${p.license})${out.dryRun ? "" : ` to ${p.to}`}${p.warnings.length ? `\n       warnings: ${p.warnings.join("; ")}` : ""}`,
            ),
            out.dryRun
              ? ""
              : `Use it with: style.pack = "${out.added[0]?.id}" in video.json, or \`${PRODUCT.cli} edit "switch to ${out.added[0]?.id}"\`.`,
          ]
            .filter(Boolean)
            .join("\n"),
        };
      } catch (error) {
        if (error instanceof ProjectError) throw new UsageError(error.message);
        throw error;
      }
    }

    if (action === "list") {
      const packs = listStylePacks().map((pack) => {
        const p = loadStylePack(pack);
        return {
          id: p.id,
          name: p.name,
          mode: p.mode,
          description: p.description,
          display: `${p.fonts.display.family} ${p.fonts.display.weight}`,
          text: `${p.fonts.text.family} ${p.fonts.text.weight}`,
          transitions: p.motion.transitions,
          palette: [p.colors.ground, p.colors.ink, p.colors.accent, p.colors.accent2],
        };
      });
      const fonts = boolOption(args, "fonts") ? listFontFamilies() : undefined;
      const text = [
        ...packs.map(
          (p) =>
            `${p.id.padEnd(20)}${p.mode.padEnd(6)}${p.display} + ${p.text}\n${" ".repeat(26)}${p.description}`,
        ),
        ...(fonts ? ["", `Fonts: ${fonts.join(", ")}`] : []),
      ].join("\n");
      return { ok: true, text, data: { packs, ...(fonts ? { fonts } : {}) } };
    }

    if (action === "show") {
      if (!id) throw new UsageError("styles show needs a pack id.");
      const pack = loadStylePack(id);
      return {
        ok: true,
        text: JSON.stringify(pack, null, 2),
        data: { pack, contrast: contrastChecks(pack) },
      };
    }

    if (action === "validate") {
      const reports = packsFor(id).map((pack) => validatePack(pack));
      const failed = reports.filter((r) => !r.ok);
      const lines = reports.flatMap((r) => [
        `${r.ok ? "ok  " : "FAIL"} ${r.id}`,
        ...r.errors.map((e) => `       error: ${e}`),
        ...r.warnings.map((w) => `       warning: ${w}`),
      ]);
      lines.push(
        failed.length === 0
          ? `All ${reports.length} packs are valid.`
          : `${failed.length} of ${reports.length} packs have errors.`,
      );
      return {
        ok: failed.length === 0,
        text: lines.join("\n"),
        data: { packs: reports, valid: reports.length - failed.length, invalid: failed.length },
        ...(failed.length > 0
          ? { error: { code: "invalid-pack", message: `${failed.length} packs have errors.` } }
          : {}),
      };
    }

    if (action === "reference") {
      // The golden reference of a pack: the reference film in that pack, rendered to
      // styles/<pack>/reference.mp4. Video files are ignored by git, so this is the command that
      // regenerates them. Compare a pack before and after a change by rendering it twice.
      const root = fileURLToPath(new URL("../../../../styles/reference/", import.meta.url));
      const mode: RenderMode = boolOption(args, "draft") ? "draft" : "master";
      const references: { id: string; output: string; seconds: number }[] = [];
      for (const pack of packsFor(id)) {
        const project = await loadProject(root, { pack });
        const output = `${fileURLToPath(packDir(pack))}reference.mp4`;
        const result = await renderFilm(
          project,
          { engine: deps.engine, runner: deps.runner },
          {
            aspect: "16:9",
            mode,
            output,
            audio: false,
            // Leave one core for the machine. Capture is CPU bound, so more workers is faster.
            workers: Math.max(1, Math.min(4, cpus().length - 1)),
          },
        );
        references.push({ id: pack, output, seconds: result.timings.totalMs / 1000 });
        io.stderr.write(`reference ${pack}: ${(result.timings.totalMs / 1000).toFixed(0)}s\n`);
      }
      return {
        ok: true,
        text: references.map((r) => `${r.id}  ${r.output}  (${r.seconds.toFixed(0)}s)`).join("\n"),
        data: { mode, references },
      };
    }

    // luts: write grade.cube into each pack folder.
    const written: { id: string; path: string }[] = [];
    for (const pack of packsFor(id)) {
      const p = loadStylePack(pack);
      const dir = fileURLToPath(packDir(pack));
      mkdirSync(dir, { recursive: true });
      const path = `${dir}grade.cube`;
      writeFileSync(path, generateCube(p.name, p.finish.look));
      written.push({ id: pack, path });
    }
    return {
      ok: true,
      text: written.map((w) => `wrote ${w.path}`).join("\n"),
      data: { luts: written },
    };
  },
};

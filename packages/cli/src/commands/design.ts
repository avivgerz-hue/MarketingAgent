import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT } from "@marketingagent/engine";
import {
  BrandError,
  extractBrand,
  type GridCell,
  loadProject,
  makeGridVideo,
  type PreviewStyle,
  renderPreview,
} from "@marketingagent/project";
import {
  adaptToBrand,
  type BrandColors,
  classifyColors,
  colorsFromPixels,
  colorsFromSvg,
  listStylePacks,
  loadStylePack,
  normalizeColor,
  parseMix,
  resolveStyle,
} from "@marketingagent/scenes";
import type { Aspect } from "@marketingagent/schema";
import {
  boolOption,
  type Command,
  type CommandResult,
  type IO,
  numberOption,
  type ParsedArgs,
  stringOption,
  UsageError,
} from "../types.js";
import { progressSink } from "./video.js";

const FONT = (name: string) =>
  fileURLToPath(new URL(`../../../../styles/fonts/inter/${name}`, import.meta.url));

function aspectOf(raw: string | undefined): Aspect {
  if (raw === undefined) return "16:9";
  if (raw === "16:9" || raw === "9:16" || raw === "1:1") return raw;
  throw new UsageError(`--aspect must be 16:9, 9:16 or 1:1, got "${raw}".`);
}

// ---- preview ----------------------------------------------------------------------------------

export const previewCommand: Command = {
  name: "preview",
  summary:
    "Show the same brief in several style packs side by side: one labeled contact sheet, optionally with motion.",
  usage: `${PRODUCT.cli} preview [project-dir] --styles <a,b,c,d> | --mix "type:<pack>,color:<pack>,motion:<pack>" [--scene <id>] [--at <s>] [--aspect 16:9|9:16|1:1] [--master] [--motion [<s>]] [--out <file.png>] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    styles: {
      type: "string",
      value: "<a,b,c,d>",
      description: "Style pack ids to compare. `styles list` shows them.",
    },
    mix: {
      type: "string",
      value: "<part:pack,...>",
      description:
        "Take parts from different packs, for example type:editorial-serif,color:neo-brutalist,motion:swiss-minimal. Parts: type, color, motion, shape, finish, audio, caption. Combine with --styles to use the mix as one more tile.",
    },
    scene: {
      type: "string",
      value: "<id>",
      description: "Show this scene's settled frame. Default: the first.",
    },
    at: {
      type: "string",
      value: "<seconds>",
      description: "Show this moment of the film instead.",
    },
    aspect: { type: "string", value: "<16:9|9:16|1:1>", description: "Which shape. Default 16:9." },
    master: {
      type: "boolean",
      description: "Render the hero frames with the finishing pass. Slower.",
    },
    motion: {
      type: "string",
      value: "<seconds>",
      description:
        "Also make a grid video of this many seconds from each style. Default 3 when given.",
    },
    out: { type: "string", value: "<file.png>", description: "Where to write the sheet." },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const project = await loadProject(resolve(io.cwd, args.positionals[0] ?? "."));
    const known = listStylePacks();
    const styles: PreviewStyle[] = [];
    const stylesRaw = stringOption(args, "styles");
    for (const id of stylesRaw
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? []) {
      if (!known.includes(id)) {
        throw new UsageError(`There is no style pack "${id}". Available: ${known.join(", ")}.`);
      }
      styles.push({ label: loadStylePack(id).name, pack: id });
    }
    const mixRaw = stringOption(args, "mix");
    if (mixRaw) {
      const mix = parseMix(mixRaw);
      const base = mix.color ?? Object.values(mix)[0] ?? known[0] ?? "swiss-minimal";
      styles.push({
        label: `Mix: ${Object.values(mix).join(" / ")}`,
        pack: base,
        mix,
      });
    }
    if (styles.length === 0) {
      throw new UsageError(
        `preview needs --styles <a,b,c,d> or --mix. Available packs: ${known.join(", ")}.`,
      );
    }
    if (styles.length > 12) throw new UsageError("preview shows up to 12 styles at once.");
    const motionRaw = args.values.motion;
    const motionSec =
      motionRaw === undefined
        ? undefined
        : motionRaw === true || motionRaw === ""
          ? 3
          : numberOption(args, "motion");
    const out = resolve(io.cwd, stringOption(args, "out") ?? "renders/style-preview.png");
    const result = await renderPreview(
      project,
      {
        engine: deps.engine,
        runner: deps.runner,
        onProgress: progressSink(io, boolOption(args, "json")),
      },
      {
        styles,
        aspect: aspectOf(stringOption(args, "aspect")),
        scene: stringOption(args, "scene"),
        atSec: numberOption(args, "at"),
        quality: boolOption(args, "master") ? "master" : "draft",
        output: out,
        motionSec,
      },
    );
    const text = [
      `Style preview: ${result.sheet}`,
      ...result.tiles.map((t) => `  ${t.label}  (${t.pack}, frame at ${t.atSec.toFixed(2)}s)`),
      ...(result.motion ? [`Motion: ${result.motion}`] : []),
      "",
      "Open the image and choose. Then set style.pack in video.json to the pack id you picked.",
    ].join("\n");
    return { ok: true, data: result, text };
  },
};

// ---- grid -------------------------------------------------------------------------------------

export const gridCommand: Command = {
  name: "grid",
  summary: "Tile several videos into one labeled grid video, for comparing or presenting styles.",
  usage: `${PRODUCT.cli} grid <video...> --labels <a,b,...> [--columns <n>] [--title <text>] [--subtitle <text>] [--seconds <s>] [--size <WxH>] [--out <file.mp4>] [--json]`,
  positionals: [1, 24],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    labels: {
      type: "string",
      value: "<a,b,...>",
      description: "One label per video. Default: the file names.",
    },
    packs: {
      type: "string",
      value: "<a,b,...>",
      description: "Style pack ids, one per video: each label bar takes that pack's colors.",
    },
    columns: {
      type: "string",
      value: "<n>",
      description: "Columns. Default: 4 for 12 videos, else a square-ish grid.",
    },
    title: { type: "string", value: "<text>", description: "A title in a header above the grid." },
    subtitle: { type: "string", value: "<text>", description: "A line under the title." },
    seconds: {
      type: "string",
      value: "<s>",
      description: "Length of the result. Default: the longest input.",
    },
    size: {
      type: "string",
      value: "<WxH>",
      description: "Centre the grid on a canvas of this size, for example 1920x1080.",
    },
    "cell-width": {
      type: "string",
      value: "<px>",
      description: "Width of one picture. Default 464.",
    },
    fps: { type: "string", value: "<n>", description: "Frame rate. Default 30." },
    out: {
      type: "string",
      short: "o",
      value: "<file.mp4>",
      description: "Where to write it. Default: grid.mp4.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const files = args.positionals.map((p) => resolve(io.cwd, p));
    const labels = stringOption(args, "labels")
      ?.split(",")
      .map((s) => s.trim());
    if (labels && labels.length !== files.length) {
      throw new UsageError(
        `--labels has ${labels.length} entries but there are ${files.length} videos.`,
      );
    }
    const packs = stringOption(args, "packs")
      ?.split(",")
      .map((s) => s.trim());
    if (packs && packs.length !== files.length) {
      throw new UsageError(
        `--packs has ${packs.length} entries but there are ${files.length} videos.`,
      );
    }
    const { probeMedia } = await import("@marketingagent/engine");
    const longest = Math.max(
      ...(await Promise.all(
        files.map(async (f) => (await probeMedia(f, deps.runner)).durationSec),
      )),
    );
    const cells: GridCell[] = files.map((file, i) => {
      const pack = packs?.[i] ? loadStylePack(packs[i] as string) : undefined;
      return {
        file,
        label: labels?.[i] ?? file.split("/").pop() ?? file,
        ...(pack ? { labelBackground: pack.colors.ground, labelColor: pack.colors.ink } : {}),
      };
    });
    const columns =
      numberOption(args, "columns") ??
      (cells.length === 12 ? 4 : Math.ceil(Math.sqrt(cells.length)));
    const title = stringOption(args, "title");
    const subtitle = stringOption(args, "subtitle");
    const sizeRaw = stringOption(args, "size");
    const sizeMatch = sizeRaw ? /^(\d+)x(\d+)$/.exec(sizeRaw) : undefined;
    if (sizeRaw && !sizeMatch)
      throw new UsageError(`--size must look like 1920x1080, got "${sizeRaw}".`);
    const out = resolve(io.cwd, stringOption(args, "out") ?? "grid.mp4");
    const size = await makeGridVideo(
      cells,
      out,
      {
        columns,
        cellWidth: numberOption(args, "cell-width") ?? 464,
        gap: 12,
        labelHeight: 40,
        headerHeight: title ? 132 : 0,
        title,
        subtitle,
        fps: numberOption(args, "fps") ?? 30,
        durationSec: numberOption(args, "seconds") ?? longest,
        fontFile: FONT("inter-latin-600-normal.woff2"),
        fontFileRegular: FONT("inter-latin-500-normal.woff2"),
        background: "#0f0f10",
        titleColor: "#f4f4f2",
        ...(sizeMatch
          ? { canvas: { width: Number(sizeMatch[1]), height: Number(sizeMatch[2]) } }
          : {}),
      },
      deps.runner,
    );
    return {
      ok: true,
      data: { output: out, ...size, cells: cells.length, columns },
      text: `${out}\n  ${size.width}x${size.height}, ${cells.length} videos in ${columns} columns`,
    };
  },
};

// ---- brand ------------------------------------------------------------------------------------

async function readBrandColors(
  file: string,
  deps: { runner: import("@marketingagent/engine").Runner; tmpDir: string },
): Promise<{ hex: string; weight: number }[]> {
  if (/\.svg$/i.test(file)) return colorsFromSvg(await readFile(file, "utf8"));
  // Anything else FFmpeg can read: scale it down and read the raw pixels.
  const dir = await mkdtemp(join(deps.tmpDir, `${PRODUCT.cli}-brand-`));
  const raw = join(dir, "logo.rgba");
  try {
    const result = await deps.runner(
      "ffmpeg",
      [
        "-hide_banner",
        "-v",
        "error",
        "-y",
        "-i",
        file,
        "-vf",
        "scale=96:96:force_original_aspect_ratio=decrease,format=rgba",
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        raw,
      ],
      { timeoutMs: 60_000 },
    );
    if (result.code !== 0) {
      throw new UsageError(`FFmpeg could not read ${file}: ${result.stderr.slice(-300)}`);
    }
    return colorsFromPixels(new Uint8Array(await readFile(raw)));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function brandFrom(from: string, args: ParsedArgs, io: IO): Promise<CommandResult> {
  const projectDir = resolve(io.cwd, stringOption(args, "project") ?? ".");
  const colors = stringOption(args, "colors")
    ?.split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const asJson = args.values.json === true;
  try {
    const result = await extractBrand({
      source: from,
      projectDir,
      name: stringOption(args, "name"),
      id: stringOption(args, "id"),
      basePack: stringOption(args, "base"),
      colors,
      log: asJson ? () => {} : (line) => io.stderr.write(`${line}\n`),
    });
    const p = result.profile;
    let applied = false;
    if (boolOption(args, "apply")) {
      const project = await loadProject(projectDir).catch(() => undefined);
      if (!project) throw new UsageError("--apply needs a project (a folder with video.json).");
      const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8"));
      raw.style = { ...raw.style, pack: p.pack.id };
      await writeFile(project.paths.videoJson, `${JSON.stringify(raw, null, 2)}\n`);
      applied = true;
    }
    const v = result.validation;
    const text = [
      `Brand "${p.name}" read from ${p.source.kind === "url" ? p.source.value : `the folder ${p.source.value}`}.`,
      `  tagline: ${p.tagline || "(none found)"}`,
      `  voice: ${p.tone.words.join(", ")} (energy ${p.tone.energy}, weight ${p.tone.weight})`,
      `  ${p.mode} mode. ground ${p.colors.ground}  ink ${p.colors.ink}  accent ${p.colors.accent}  accent2 ${p.colors.accent2}`,
      `  display type ${p.fonts.display.family} ${p.fonts.display.weight}${p.fonts.display.asked ? ` (from ${p.fonts.display.asked})` : ""}; text type ${p.fonts.text.family} ${p.fonts.text.weight}${p.fonts.text.asked ? ` (from ${p.fonts.text.asked})` : ""}`,
      `  logo: ${p.logo ? `${p.logo.file} (${p.logo.kind})` : "none found"}`,
      "Notes:",
      ...p.notes.map((n) => `  ${n}`),
      `Style pack "${p.pack.id}" written to ${p.pack.dir}/, built from ${p.pack.basedOn}. ${v.ok ? "styles validate: passed" : `styles validate: ${v.errors.length} problem${v.errors.length === 1 ? "" : "s"}`}`,
      ...v.errors.map((e) => `  ${e}`),
      `brand.json: ${result.brandJson}`,
      applied
        ? `Set style.pack to "${p.pack.id}" in video.json.`
        : `Use it: "style": { "pack": "${p.pack.id}" } in video.json (or run brand again with --apply).`,
    ].join("\n");
    return {
      ok: v.ok,
      text,
      data: { ...p, validation: v, applied },
      ...(v.ok ? {} : { error: { code: "pack-invalid", message: v.errors.join(" ") } }),
    };
  } catch (error) {
    if (error instanceof BrandError)
      return {
        ok: false,
        text: error.message,
        error: { code: "brand-failed", message: error.message },
      };
    throw error;
  }
}

export const brandCommand: Command = {
  name: "brand",
  summary:
    "Read a brand from a website or a folder (palette, fonts, logo, tagline, tone) and make it a style pack, or tint a pack from a logo and colors.",
  usage: `${PRODUCT.cli} brand --from <url|folder> [--name <name>] [--id <pack-id>] [--base <pack>] [--colors <#hex,#hex>] [--apply] [--json]
  ${PRODUCT.cli} brand [logo.svg|logo.png] [--colors <#hex,#hex>] [--pack <id>] [--project <dir>] [--apply] [--out <overrides.json>] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    from: {
      type: "string",
      value: "<url|folder>",
      description:
        "Read a brand from a page. A URL is fetched once, now (authoring time, opt-in); a folder is read offline. Writes brand.json, assets/brand/logo.* and styles/<id>/.",
    },
    name: {
      type: "string",
      value: "<name>",
      description: "With --from: the brand name. Default: read from the page.",
    },
    id: {
      type: "string",
      value: "<pack-id>",
      description: "With --from: the new pack's id. Default: made from the name.",
    },
    base: {
      type: "string",
      value: "<pack>",
      description:
        "With --from: build the pack from this built-in pack instead of the nearest one.",
    },
    colors: {
      type: "string",
      value: "<#hex,#hex>",
      description: "Brand colors, strongest first. Used instead of, or with, a logo.",
    },
    pack: {
      type: "string",
      value: "<id>",
      description: "The pack to adapt. Default: the project's pack.",
    },
    project: {
      type: "string",
      value: "<dir>",
      description: "The project folder. Default: the current folder.",
    },
    apply: { type: "boolean", description: "Write the result into video.json as style.overrides." },
    out: {
      type: "string",
      value: "<file.json>",
      description: "Also write the overrides to this file.",
    },
  },
  async run(args, io, deps): Promise<CommandResult> {
    const from = stringOption(args, "from");
    if (from) return brandFrom(from, args, io);
    const logo = args.positionals[0];
    const colorsRaw = stringOption(args, "colors");
    if (!logo && !colorsRaw)
      throw new UsageError("brand needs --from <url|folder>, a logo file or --colors.");
    const found: { hex: string; weight: number }[] = [];
    if (colorsRaw) {
      colorsRaw.split(",").forEach((c, i, all) => {
        const hex = normalizeColor(c);
        if (!hex) throw new UsageError(`"${c}" is not a color. Use a 6 digit hex such as #ff5a2c.`);
        // Colors given by hand are the strongest signal, in the order given.
        found.push({ hex, weight: 1e9 - i * 1e6 + all.length });
      });
    }
    if (logo) found.push(...(await readBrandColors(resolve(io.cwd, logo), deps)));
    const brand: BrandColors = classifyColors(found.sort((a, b) => b.weight - a.weight));

    const dir = resolve(io.cwd, stringOption(args, "project") ?? ".");
    let packId = stringOption(args, "pack");
    let project: Awaited<ReturnType<typeof loadProject>> | undefined;
    try {
      project = await loadProject(dir);
      packId ??= project.video.style.pack;
    } catch {
      project = undefined;
    }
    if (!packId) throw new UsageError("Give --pack <id>, or run this inside a project.");
    const pack = resolveStyle(packId);
    const result = adaptToBrand(pack, brand);
    const failed = result.contrast.filter((c) => !c.ok);

    const outFile = stringOption(args, "out");
    if (outFile)
      await writeFile(resolve(io.cwd, outFile), `${JSON.stringify(result.overrides, null, 2)}\n`);
    let applied = false;
    if (boolOption(args, "apply")) {
      if (!project) throw new UsageError("--apply needs a project (a folder with video.json).");
      const raw = JSON.parse(await readFile(project.paths.videoJson, "utf8"));
      raw.style = {
        ...raw.style,
        pack: packId,
        overrides: { ...(raw.style?.overrides ?? {}), ...result.overrides },
      };
      await writeFile(project.paths.videoJson, `${JSON.stringify(raw, null, 2)}\n`);
      applied = true;
    }
    const text = [
      `Brand variant of ${pack.name}`,
      `  brand colors found: ${brand.accents.join(", ") || "none"}${brand.dark ? `  dark ${brand.dark}` : ""}${brand.light ? `  light ${brand.light}` : ""}`,
      ...result.notes.map((n) => `  ${n}`),
      ...result.contrast.map(
        (c) => `  ${c.ok ? "ok  " : "FAIL"} ${c.name} ${c.ratio}:1 (needs ${c.min}:1)`,
      ),
      "",
      applied
        ? `Wrote style.overrides into ${project?.paths.videoJson}.`
        : `Put this in video.json under "style": ${JSON.stringify({ pack: packId, overrides: result.overrides })}`,
    ].join("\n");
    return {
      ok: failed.length === 0,
      text,
      data: { pack: packId, brand, ...result, applied },
      ...(failed.length > 0
        ? { error: { code: "contrast", message: "Some adapted colors do not meet contrast." } }
        : {}),
    };
  },
};

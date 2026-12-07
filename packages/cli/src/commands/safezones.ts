import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { listPlatforms, safeZones } from "@marketingagent/scenes";
import { type Command, type CommandResult, stringOption, UsageError } from "../types.js";

export const safezonesCommand: Command = {
  name: "safezones",
  summary:
    "Show the TikTok, Reels and Shorts interface areas, or draw them over a 9:16 image to see what they cover.",
  usage: `${PRODUCT.cli} safezones <list|overlay> [image.png] [--platform tiktok|reels|shorts|all] [--out <file.png>] [--json]`,
  positionals: [1, 2],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    platform: {
      type: "string",
      value: "<name>",
      description: "With overlay: which platform. Default: all.",
    },
    out: {
      type: "string",
      value: "<file.png>",
      description: "With overlay: where to write. Default: <image>.safe.png.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const [action, image] = args.positionals as [string, string | undefined];
    const data = safeZones();
    if (action === "list") {
      const text = Object.entries(data.platforms)
        .map(
          ([id, p]) =>
            `${id.padEnd(8)}${p.name}\n${p.zones.map((z) => `  ${z.id.padEnd(14)}${z.label} (${z.x},${z.y} ${z.w}x${z.h})`).join("\n")}`,
        )
        .join("\n");
      return { ok: true, text: `${text}\n\n${data.note}`, data };
    }
    if (action !== "overlay")
      throw new UsageError(`Unknown safezones action "${action}". Use list or overlay.`);
    if (!image) throw new UsageError("safezones overlay needs an image.");
    const wanted = stringOption(args, "platform") ?? "all";
    const platforms = wanted === "all" ? listPlatforms() : wanted.split(",");
    for (const p of platforms)
      if (!listPlatforms().includes(p))
        throw new UsageError(`Unknown platform "${p}". Use ${listPlatforms().join(", ")} or all.`);
    const input = resolve(io.cwd, image);
    const out = resolve(io.cwd, stringOption(args, "out") ?? image.replace(/\.png$/i, ".safe.png"));
    const colors = ["red", "orange", "magenta"];
    const filters = platforms.flatMap((p, i) =>
      (data.platforms[p]?.zones ?? []).map(
        (z) =>
          `drawbox=x=iw*${z.x / data.canvas.width}:y=ih*${z.y / data.canvas.height}:w=iw*${z.w / data.canvas.width}:h=ih*${z.h / data.canvas.height}:color=${colors[i % colors.length]}@0.35:t=fill`,
      ),
    );
    try {
      execFileSync("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-i",
        input,
        "-vf",
        filters.join(","),
        out,
      ]);
    } catch (error) {
      return {
        ok: false,
        text: `ffmpeg could not draw the zones: ${(error as Error).message}`,
        error: { code: "ffmpeg-failed", message: "ffmpeg failed." },
      };
    }
    return {
      ok: true,
      text: `Wrote ${out} with ${platforms.join(", ")}.`,
      data: { output: out, platforms },
    };
  },
};

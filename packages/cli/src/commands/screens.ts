import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { buildScreens, ProjectError } from "@marketingagent/project";
import { type Command, type CommandResult, stringOption, UsageError } from "../types.js";

const DEVICES = ["phone", "tablet", "browser", "laptop", "bleed"] as const;

export const screensCommand: Command = {
  name: "screens",
  summary:
    "Build an app demo from screenshots: copies them in, guesses the device from their shape and adds a screens-demo scene. Then open each one and write the hotspots.",
  usage: `${PRODUCT.cli} screens <image...> [--device phone|tablet|browser|laptop|bleed] [--scene <id>] [--name <title>] [--json]`,
  positionals: [1, 12],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    device: {
      type: "string",
      value: "<kind>",
      description: "Force the device frame. Default: guessed from the first screenshot's shape.",
    },
    scene: { type: "string", value: "<id>", description: "The scene id. Default: screens." },
    name: {
      type: "string",
      value: "<title>",
      description: "Title for a new project, when this folder has no video.json.",
    },
  },
  async run(args, io): Promise<CommandResult> {
    const device = stringOption(args, "device");
    if (device && !(DEVICES as readonly string[]).includes(device))
      throw new UsageError(`--device is one of ${DEVICES.join(", ")}, not "${device}".`);
    const scene = stringOption(args, "scene");
    const name = stringOption(args, "name");
    try {
      const result = await buildScreens({
        projectDir: io.cwd,
        files: args.positionals.map((p) => resolve(io.cwd, p)),
        ...(device ? { device: device as (typeof DEVICES)[number] } : {}),
        ...(scene ? { scene } : {}),
        ...(name ? { name } : {}),
      });
      const text = [
        `${result.created ? "Made a project and added" : "Added"} scene "${result.scene}" with ${result.screens.length} screenshot${result.screens.length === 1 ? "" : "s"} in a ${result.device} frame (${result.reason}).`,
        ...result.screens.map((s, i) => `  ${i + 1}. ${s.src}  ${s.width}x${s.height}`),
        ...(result.mismatched.length
          ? [
              `These differ in shape from the first and are fitted inside it: ${result.mismatched.join(", ")}.`,
            ]
          : []),
        "Next: open every screenshot and write its hotspots in video.json (params.screens[n].hotspots:",
        "  x, y, w, h as shares of the image, a short label, action tap or click). Then run check and render --draft.",
      ].join("\n");
      return { ok: true, text, data: result };
    } catch (error) {
      if (error instanceof ProjectError) {
        return {
          ok: false,
          text: error.message,
          error: { code: error.code, message: error.message },
        };
      }
      throw error;
    }
  },
};

import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { ProjectError, setEndCard, writeBadge } from "@marketingagent/project";
import { boolOption, type Command, type CommandResult, stringOption } from "../types.js";

export const badgeCommand: Command = {
  name: "badge",
  summary: `Write the "Made with ${PRODUCT.name}" README badge (a local SVG, nothing fetched) and print the snippet, or add or remove the closing credit card in a film. Off unless you ask.`,
  usage: `${PRODUCT.cli} badge [--out <file.svg>] | badge --end-card | badge --remove-end-card [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    out: {
      type: "string",
      value: "<file.svg>",
      description: "Where the badge goes. Default: made-with-marketingagent.svg.",
    },
    "end-card": {
      type: "boolean",
      description: `Add a 2.5 second "Made with ${PRODUCT.name}" scene at the end of this film.`,
    },
    "remove-end-card": { type: "boolean", description: "Take that scene out again." },
  },
  async run(args, io): Promise<CommandResult> {
    try {
      if (boolOption(args, "end-card") || boolOption(args, "remove-end-card")) {
        const on = boolOption(args, "end-card");
        const result = await setEndCard(io.cwd, on);
        return {
          ok: true,
          text: result.changed
            ? on
              ? "Added the closing credit card. Run check, then render."
              : "Removed the closing credit card."
            : on
              ? "The closing credit card is already there."
              : "There is no closing credit card.",
          data: result,
        };
      }
      const out = resolve(io.cwd, stringOption(args, "out") ?? "made-with-marketingagent.svg");
      const result = await writeBadge(out, io.cwd);
      return {
        ok: true,
        text: `Wrote ${out}\nPaste this into your README:\n\n${result.markdown}\n\nOr, as HTML:\n${result.html}`,
        data: result,
      };
    } catch (error) {
      if (error instanceof ProjectError)
        return {
          ok: false,
          text: error.message,
          error: { code: error.code, message: error.message },
        };
      throw error;
    }
  },
};

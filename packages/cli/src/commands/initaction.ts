import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { initAction, ProjectError } from "@marketingagent/project";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  stringOption,
} from "../types.js";

export const initActionCommand: Command = {
  name: "init-action",
  summary:
    "Write a GitHub Actions workflow that makes a launch film of this repository on every release tag and attaches it to the release. No secrets.",
  usage: `${PRODUCT.cli} init-action [--dir <repo>] [--ref <tag|branch>] [--length 30] [--no-made-with] [--force] [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    dir: { type: "string", value: "<repo>", description: "The repository. Default: this folder." },
    ref: {
      type: "string",
      value: "<ref>",
      description: `Which version of ${PRODUCT.name} the runner builds. Default: main. Pin a tag for repeatable films.`,
    },
    length: { type: "string", value: "<seconds>", description: "Length of the film. Default 30." },
    "no-made-with": {
      type: "boolean",
      description: `Leave out the closing "Made with ${PRODUCT.name}" card.`,
    },
    force: { type: "boolean", description: "Replace an existing workflow file." },
  },
  async run(args, io): Promise<CommandResult> {
    const dir = resolve(io.cwd, stringOption(args, "dir") ?? ".");
    try {
      const result = await initAction({
        dir,
        ref: stringOption(args, "ref"),
        length: numberOption(args, "length"),
        madeWith: !boolOption(args, "no-made-with"),
        force: boolOption(args, "force"),
      });
      const text = [
        `${result.created ? "Wrote" : "Replaced"} ${result.file} (builds ${PRODUCT.name} at ${result.ref}).`,
        "On every tag that starts with v it makes a 30 second film and a 15 second short and attaches both to the release.",
        "It reads no secrets and sends nothing out of the runner. Expect about 10 minutes a run.",
        "Commit it, then push a tag to try it: git tag v0.1.0 && git push origin v0.1.0",
      ].join("\n");
      return { ok: true, text, data: result };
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

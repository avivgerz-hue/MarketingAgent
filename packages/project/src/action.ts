import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import { ProjectError } from "./project.js";

export const ACTION_FILE = ".github/workflows/marketingagent-release.yml";

export interface ActionOptions {
  /** The repository to add the workflow to. Default: the current folder. */
  dir: string;
  /** Which version of the tool to build. A tag, branch or commit. Default: main. */
  ref?: string | undefined;
  /** Seconds of the main film. Default 30. */
  length?: number | undefined;
  /** Add the Made with end card. Default: yes. */
  madeWith?: boolean | undefined;
  /** Replace an existing workflow file. */
  force?: boolean | undefined;
}

/** Where the tool's source is cloned from in the runner. */
const SOURCE = `https://${PRODUCT.home}`;

/**
 * The workflow: on each release tag it builds this tool on the runner, makes a film of the repository
 * as it is at that tag and attaches it to the release. It reads no secret: the only credential is the
 * token GitHub gives every run, and the only network use is cloning the tool and installing its
 * packages. Nothing about the repository leaves the runner. Rendering needs no network.
 */
export function actionWorkflow(options: Omit<ActionOptions, "dir" | "force">): string {
  const ref = options.ref ?? "main";
  const length = options.length ?? 30;
  const madeWith = options.madeWith !== false;
  const flags = ["--no-voice", `--length ${length}`, ...(madeWith ? [] : ["--no-made-with"])];
  return `# Makes a launch film from this repository on every release tag and attaches it to the release.
# Written by \`${PRODUCT.cli} init-action\`. Edit freely. It reads no secrets: the one credential is the
# token GitHub gives every run, which is how the film is attached to the release.
#
# Typical run time on a standard runner: about 10 minutes (installing the tool 2 to 3, rendering
# the 30 second film 4 to 5 and the 15 second short 2 to 3, measured on 4 cores). It is silent: a voice needs a model download,
# so the film is for the release page. Run \`${PRODUCT.cli} voice\` yourself for a narrated cut.
name: ${PRODUCT.cli}-release

on:
  push:
    tags: ["v*"]
  workflow_dispatch: {}

permissions:
  contents: write

env:
  MA_REF: ${ref}

jobs:
  film:
    name: Release film
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # the film reads the history and the tags

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install FFmpeg
        run: sudo apt-get update && sudo apt-get install -y ffmpeg

      - name: Build ${PRODUCT.name}
        run: |
          git clone --depth 1 --branch "$MA_REF" ${SOURCE} "$RUNNER_TEMP/ma"
          cd "$RUNNER_TEMP/ma"
          corepack enable
          pnpm install --frozen-lockfile
          pnpm build

      - name: Make the film and the short
        run: |
          MA="node $RUNNER_TEMP/ma/packages/cli/bin/marketingagent.mjs"
          $MA repo . --dir "$RUNNER_TEMP/film" ${flags.join(" ")}
          (cd "$RUNNER_TEMP/film" && $MA render --master --aspect 16:9)
          (cd "$RUNNER_TEMP/film/short" && $MA render --master --aspect 9:16)
          mkdir -p out
          cp "$RUNNER_TEMP"/film/renders/*/*.mp4 "out/film-\${GITHUB_REF_NAME}.mp4"
          cp "$RUNNER_TEMP"/film/short/renders/*/*.mp4 "out/short-\${GITHUB_REF_NAME}.mp4"

      - uses: actions/upload-artifact@v4
        with:
          name: release-film
          path: out/*.mp4

      - name: Attach to the release
        if: startsWith(github.ref, 'refs/tags/')
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          gh release view "$GITHUB_REF_NAME" >/dev/null 2>&1 || gh release create "$GITHUB_REF_NAME" --title "$GITHUB_REF_NAME" --generate-notes
          gh release upload "$GITHUB_REF_NAME" out/*.mp4 --clobber
`;
}

export interface ActionResult {
  file: string;
  created: boolean;
  ref: string;
}

export async function initAction(options: ActionOptions): Promise<ActionResult> {
  const root = resolve(options.dir);
  if (!existsSync(root)) throw new ProjectError("bad-asset", `${options.dir} is not a folder.`);
  const file = join(root, ACTION_FILE);
  if (existsSync(file) && !options.force)
    throw new ProjectError(
      "exists",
      `${ACTION_FILE} already exists. Use --force to replace it, or edit it by hand.`,
    );
  await mkdir(join(root, ".github", "workflows"), { recursive: true });
  const existed = existsSync(file);
  await writeFile(file, actionWorkflow(options));
  return { file: ACTION_FILE, created: !existed, ref: options.ref ?? "main" };
}

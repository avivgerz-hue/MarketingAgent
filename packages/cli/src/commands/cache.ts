import { resolve } from "node:path";
import { PRODUCT } from "@marketingagent/engine";
import {
  boolOption,
  type Command,
  type CommandResult,
  numberOption,
  UsageError,
} from "../types.js";
import { ClipCache, cacheLimitBytes, projectPaths } from "./project-api.js";

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export const cacheCommand: Command = {
  name: "cache",
  summary:
    "Show the clip cache (rendered scenes that are reused), keep it under a size limit, or empty it.",
  usage: `${PRODUCT.cli} cache [project-dir] [--limit <MB>] [--clear] [--json]`,
  positionals: [0, 1],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    limit: {
      type: "string",
      value: "<MB>",
      description:
        "Remove the clips used longest ago until the cache is at most this big. Renders do this on their own at 4096 MB (MARKETINGAGENT_CACHE_MB changes that).",
    },
    clear: { type: "boolean", description: "Remove every clip. The next render makes them again." },
  },
  async run(args, io): Promise<CommandResult> {
    const dir = resolve(io.cwd, args.positionals[0] ?? ".");
    const cache = new ClipCache(projectPaths(dir).cache);
    const limit = numberOption(args, "limit");
    if (limit !== undefined && limit < 0) throw new UsageError("--limit must be 0 or more.");
    if (limit !== undefined && boolOption(args, "clear"))
      throw new UsageError("Use --limit or --clear, not both.");
    const before = await cache.entries();
    const beforeBytes = before.reduce((sum, e) => sum + e.bytes, 0);
    let removed = 0;
    let freed = 0;
    if (boolOption(args, "clear")) {
      const out = await cache.trim(0);
      removed = out.removed;
      freed = out.freedBytes;
    } else if (limit !== undefined) {
      const out = await cache.trim(cacheLimitBytes(limit));
      removed = out.removed;
      freed = out.freedBytes;
    }
    const remaining = beforeBytes - freed;
    return {
      ok: true,
      data: {
        dir: projectPaths(dir).cache,
        clips: before.length - removed,
        bytes: remaining,
        removed,
        freedBytes: freed,
        limitBytes: cacheLimitBytes(),
      },
      text: [
        `${before.length - removed} clips, ${mb(remaining)} in ${projectPaths(dir).cache}`,
        ...(removed > 0 ? [`removed ${removed} clips (${mb(freed)})`] : []),
        `renders keep it under ${mb(cacheLimitBytes())}; \`${PRODUCT.cli} cache --limit <MB>\` or \`--clear\` changes it now`,
      ].join("\n"),
    };
  },
};

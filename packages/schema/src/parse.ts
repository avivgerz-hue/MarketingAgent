import type { z } from "zod";
import { type VideoJson, VideoSchema } from "./video.js";

export interface Issue {
  /** Where, for example scenes[1].layers[0].props.role */
  path: string;
  message: string;
}

export type ParseResult = { ok: true; video: VideoJson } | { ok: false; issues: Issue[] };

export function formatPath(path: readonly PropertyKey[]): string {
  let text = "";
  for (const part of path) {
    if (typeof part === "number") text += `[${part}]`;
    else text += text ? `.${String(part)}` : String(part);
  }
  return text || "(root)";
}

/** Zod unions report every branch. Show the branch the author most likely meant. */
function flatten(issue: z.core.$ZodIssue, prefix: readonly PropertyKey[] = []): Issue[] {
  const path = [...prefix, ...issue.path];
  if (issue.code === "invalid_union" && "errors" in issue && Array.isArray(issue.errors)) {
    const branches = (issue.errors as z.core.$ZodIssue[][]).map((branch) =>
      branch.flatMap((i) => flatten(i, path)),
    );
    const nonTrivial = branches.filter((b) => b.length > 0);
    // The branch with the fewest problems is the closest match. Single, deeper problems win.
    const depth = (branch: Issue[]) => branch[0]?.path.length ?? 0;
    nonTrivial.sort((a, b) => a.length - b.length || depth(b) - depth(a));
    const best = nonTrivial[0];
    if (best) return best;
  }
  return [{ path: formatPath(path), message: issue.message }];
}

export function parseVideo(input: unknown): ParseResult {
  const result = VideoSchema.safeParse(input);
  if (result.success) return { ok: true, video: result.data };
  const seen = new Set<string>();
  const issues: Issue[] = [];
  for (const issue of result.error.issues) {
    for (const flat of flatten(issue)) {
      const key = `${flat.path}|${flat.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        issues.push(flat);
      }
    }
  }
  return { ok: false, issues };
}

export function formatIssues(issues: readonly Issue[]): string {
  return issues.map((issue) => `  ${issue.path}: ${issue.message}`).join("\n");
}

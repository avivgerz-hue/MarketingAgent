import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, normalize, sep } from "node:path";

/** The files of a render project, keyed by path relative to the project folder. */
export type ProjectFiles = Map<string, string | Uint8Array>;

export class ProjectError extends Error {
  override name = "ProjectError";
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Writes project files under `dir`, refusing any path that would escape it. */
export async function writeProject(dir: string, files: ProjectFiles): Promise<string[]> {
  const written: string[] = [];
  for (const [relativePath, content] of files) {
    const target = normalize(join(dir, relativePath));
    const root = normalize(dir.endsWith(sep) ? dir : dir + sep);
    if (!target.startsWith(root)) {
      throw new ProjectError(`Refusing to write outside the project folder: ${relativePath}`);
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
    written.push(relativePath);
  }
  return written;
}

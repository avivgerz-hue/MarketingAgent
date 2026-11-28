import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface ClipMeta {
  key: string;
  label: string;
  frames: number;
  createdFor: string;
}

/**
 * A folder of rendered clips, one per segment, named by the hash of everything that affects them.
 * A clip is never edited: when an input changes the key changes and a new clip is made, so a
 * stale clip can only ever sit unused.
 */
export class ClipCache {
  constructor(readonly dir: string) {}

  path(key: string): string {
    return join(this.dir, `${key}.mp4`);
  }

  async has(key: string): Promise<boolean> {
    try {
      return (await stat(this.path(key))).size > 0;
    } catch {
      return false;
    }
  }

  async put(key: string, source: string, meta: Omit<ClipMeta, "key">): Promise<string> {
    await mkdir(this.dir, { recursive: true });
    const target = this.path(key);
    await copyFile(source, target);
    await writeFile(
      join(this.dir, `${key}.json`),
      `${JSON.stringify({ key, ...meta }, null, 2)}\n`,
    );
    return target;
  }

  async list(): Promise<ClipMeta[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const metas: ClipMeta[] = [];
    for (const name of names.filter((n) => n.endsWith(".json"))) {
      try {
        metas.push(JSON.parse(await readFile(join(this.dir, name), "utf8")) as ClipMeta);
      } catch {
        // A damaged note is ignored. The clip itself is still addressed by its key.
      }
    }
    return metas;
  }

  /** Removes every clip whose key is not in `keep`. Returns how many were removed. */
  async prune(keep: ReadonlySet<string>): Promise<number> {
    let removed = 0;
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return 0;
    }
    for (const name of names) {
      const key = name.replace(/\.(mp4|json)$/, "");
      if (!keep.has(key)) {
        await rm(join(this.dir, name), { force: true });
        if (name.endsWith(".mp4")) removed += 1;
      }
    }
    return removed;
  }
}

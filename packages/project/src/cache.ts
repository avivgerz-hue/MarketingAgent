import { copyFile, mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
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

  /** Marks a clip as used just now, so a size limit removes the ones nobody has needed for longest. */
  async touch(key: string): Promise<void> {
    const now = new Date();
    await utimes(this.path(key), now, now).catch(() => undefined);
  }

  /** Every clip with its size and the time it was last made or used, oldest use first. */
  async entries(): Promise<{ key: string; bytes: number; usedMs: number }[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const found: { key: string; bytes: number; usedMs: number }[] = [];
    for (const name of names.filter((n) => n.endsWith(".mp4"))) {
      try {
        const info = await stat(join(this.dir, name));
        found.push({ key: name.slice(0, -4), bytes: info.size, usedMs: info.mtimeMs });
      } catch {
        // gone between the listing and the stat: nothing to count
      }
    }
    return found.sort((x, y) => x.usedMs - y.usedMs);
  }

  /**
   * Keeps the folder under `maxBytes` by removing the clips used longest ago. Clips in `keep` are
   * never removed, even when that leaves the folder over the limit (they are the film being made).
   */
  async trim(
    maxBytes: number,
    keep: ReadonlySet<string> = new Set(),
  ): Promise<{ removed: number; freedBytes: number; remainingBytes: number }> {
    const all = await this.entries();
    let total = all.reduce((sum, e) => sum + e.bytes, 0);
    let removed = 0;
    let freedBytes = 0;
    for (const entry of all) {
      if (total <= maxBytes) break;
      if (keep.has(entry.key)) continue;
      await rm(this.path(entry.key), { force: true });
      await rm(join(this.dir, `${entry.key}.json`), { force: true });
      total -= entry.bytes;
      freedBytes += entry.bytes;
      removed += 1;
    }
    return { removed, freedBytes, remainingBytes: total };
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

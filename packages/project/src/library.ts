import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

/** A skill written by someone else, copied into skills/<product>/library under its own license. */
export interface LibrarySkill {
  source: string;
  slug: string;
  name: string;
  description: string;
}
export interface LibrarySource {
  id: string;
  repo: string;
  license: string;
  holder: string;
  sha: string;
  kept: number;
  dropped: number;
}
export interface LibraryIndex {
  sources: LibrarySource[];
  skills: LibrarySkill[];
}
export interface LibraryHit extends LibrarySkill {
  id: string;
  score: number;
}

export async function loadLibrary(skillDir: string): Promise<LibraryIndex> {
  const raw = await readFile(join(skillDir, "library", "index.json"), "utf8");
  return JSON.parse(raw) as LibraryIndex;
}

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Ranks skills by how well their name and description match the words. Pure. */
export function searchLibrary(index: LibraryIndex, query: string, limit = 8): LibraryHit[] {
  const wanted = [...new Set(words(query).filter((w) => w.length > 2))];
  if (wanted.length === 0) return [];
  const hits: LibraryHit[] = [];
  for (const skill of index.skills) {
    const name = new Set(words(`${skill.source} ${skill.slug} ${skill.name}`));
    const body = new Set(words(skill.description));
    let score = 0;
    for (const w of wanted) {
      if (name.has(w)) score += 3;
      else if ([...name].some((n) => n.startsWith(w) || w.startsWith(n))) score += 1.5;
      if (body.has(w)) score += 1;
      else if ([...body].some((n) => n.length > 3 && (n.startsWith(w) || w.startsWith(n))))
        score += 0.5;
    }
    if (score > 0) hits.push({ ...skill, id: `${skill.source}/${skill.slug}`, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}

export interface LibraryDoc {
  id: string;
  files: string[];
  text: string;
}

async function markdownFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await markdownFiles(p)));
    else if (entry.name.endsWith(".md")) out.push(p);
  }
  return out;
}

/** Reads one skill: its SKILL.md and the list of other files it comes with. */
export async function showLibrarySkill(
  skillDir: string,
  id: string,
  file?: string,
): Promise<LibraryDoc> {
  const parts = id.split("/").filter(Boolean);
  if (parts.length !== 2 || parts.some((p) => p === "..")) {
    throw new Error(
      `"${id}" is not a library skill. Use <source>/<skill>, as \`library search\` prints.`,
    );
  }
  const base = resolve(skillDir, "library", parts[0] as string, parts[1] as string);
  const root = resolve(skillDir, "library");
  if (!base.startsWith(root + sep)) throw new Error(`"${id}" is outside the library.`);
  let files: string[];
  try {
    files = (await markdownFiles(base)).map((f) => relative(base, f)).sort();
  } catch {
    throw new Error(`No library skill "${id}". Run \`library search <words>\`.`);
  }
  const target = resolve(base, file ?? "SKILL.md");
  if (!target.startsWith(base + sep)) throw new Error(`"${file}" is outside the skill.`);
  return { id, files, text: await readFile(target, "utf8") };
}

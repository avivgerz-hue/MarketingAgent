import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

/** A skill written by someone else, copied into skills/<product>/library under its own license. */
export interface LibrarySkill {
  source: string;
  slug: string;
  name: string;
  /** The kind of work: marketing, strategy, social, story, motion, 3d, design, edit or sound. */
  dept: string;
  description: string;
  /** How many Python scripts came with it. */
  scripts?: number;
  /** Paid services it names often. Such a skill ranks below a free one that fits about as well. */
  paid?: string[];
}
export interface LibrarySource {
  id: string;
  repo: string;
  license: string;
  holder: string;
  about: string;
  sha: string;
  skills: number;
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

/** Words that say nothing about which skill is wanted. */
const FILLER = new Set(
  "a an and are as at be by for from how i in into is it make me my of on or our should that the this to use we what when which with you your".split(
    " ",
  ),
);
/** Plurals and -ing forms count as the word itself. */
const stem = (w: string): string =>
  w.length > 5 && w.endsWith("ing")
    ? w.slice(0, -3)
    : w.length > 3 && w.endsWith("s") && !w.endsWith("ss")
      ? w.slice(0, -1)
      : w;
const words = (text: string): string[] => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(stem);
/** A word in a skill's name says more than the same word somewhere in its description. */
const NAME_WEIGHT = 3;
/** What is left of the score of a skill that names paid services heavily. A nudge, not a ban. */
const PAID_WEIGHT = 0.75;

/**
 * Ranks skills by how well their name and description match the words. A word that few skills use
 * counts for more than one that many use, so "lipsync" outweighs "video". Pure.
 */
export function searchLibrary(
  index: LibraryIndex,
  query: string,
  limit = 8,
  dept?: string,
): LibraryHit[] {
  const wanted = [...new Set(words(query).filter((w) => w.length > 1 && !FILLER.has(w)))];
  if (wanted.length === 0) return [];
  const docs = index.skills.map((skill) => ({
    skill,
    name: new Set(words(`${skill.slug} ${skill.name}`)),
    source: new Set(words(skill.source)),
    body: new Set(words(skill.description)),
  }));
  const near = (set: Set<string>, w: string) =>
    w.length > 3 && [...set].some((n) => n.length > 3 && (n.startsWith(w) || w.startsWith(n)));
  const weight = new Map(
    wanted.map((w) => {
      const uses = docs.filter((d) => d.name.has(w) || d.source.has(w) || d.body.has(w)).length;
      return [w, Math.log(1 + docs.length / (1 + uses))];
    }),
  );
  const hits: LibraryHit[] = [];
  for (const { skill, name, source, body } of docs) {
    if (dept && skill.dept !== dept) continue;
    let score = 0;
    let matched = 0;
    for (const w of wanted) {
      const inName = name.has(w) ? NAME_WEIGHT : near(name, w) ? NAME_WEIGHT / 2 : 0;
      const inText = body.has(w) ? 1 : near(body, w) ? 0.4 : 0;
      const value = inName + inText + (source.has(w) ? 1 : 0);
      if (value > 0) matched += 1;
      score += value * (weight.get(w) as number);
    }
    // A skill that covers the whole request beats one that repeats a single word of it.
    if (score > 0) {
      const free = skill.paid ? PAID_WEIGHT : 1;
      hits.push({
        ...skill,
        id: `${skill.source}/${skill.slug}`,
        score: Number((score * (0.5 + matched / wanted.length / 2) * free).toFixed(4)),
      });
    }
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

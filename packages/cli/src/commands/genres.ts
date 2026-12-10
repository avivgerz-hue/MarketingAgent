import { PRODUCT } from "@marketingagent/engine";
import { listGenres, loadGenre, planGenre, validateGenre } from "@marketingagent/scenes";
import { type Command, type CommandResult, UsageError } from "../types.js";

const ACTIONS = ["list", "show", "plan", "validate"] as const;

export const genresCommand: Command = {
  name: "genres",
  summary:
    "List the genre playbooks, show one, plan a film's scenes from one, or validate them all.",
  usage: `${PRODUCT.cli} genres <list|show|plan|validate> [genre] [--duration <seconds>] [--items <beat>=<n>,...] [--json]`,
  positionals: [1, 2],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    duration: {
      type: "string",
      value: "<seconds>",
      description: "With plan: the film's length. Default: the genre's own.",
    },
    items: {
      type: "string",
      value: "<beat>=<n>,...",
      description:
        "With plan: how many real items the content has per beat (points=3). A beat never gets more scenes than items.",
    },
  },
  async run(args): Promise<CommandResult> {
    const [action, id] = args.positionals as [string, string | undefined];
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new UsageError(`Unknown genres action "${action}". Use one of: ${ACTIONS.join(", ")}.`);
    }
    const need = (): string => {
      if (!id)
        throw new UsageError(`genres ${action} needs a genre id: ${listGenres().join(", ")}.`);
      if (!listGenres().includes(id))
        throw new UsageError(`There is no genre "${id}". Genres: ${listGenres().join(", ")}.`);
      return id;
    };
    if (action === "list") {
      const genres = listGenres().map((g) => {
        const p = loadGenre(g);
        return {
          id: p.id,
          title: p.title,
          defaultSeconds: p.durations.default,
          primaryAspect: p.aspects.primary,
          voiceover: p.voiceover.use,
          styles: p.styles.recommended,
          summary: p.summary,
        };
      });
      const text = genres
        .map(
          (g) =>
            `${g.id.padEnd(18)}${String(g.defaultSeconds).padStart(3)} s  ${g.title}\n${" ".repeat(24)}${g.summary}`,
        )
        .join("\n");
      return { ok: true, text, data: { genres } };
    }
    if (action === "show") {
      const playbook = loadGenre(need());
      return { ok: true, text: JSON.stringify(playbook, null, 2), data: playbook };
    }
    if (action === "plan") {
      const genre = need();
      const raw = args.values.duration as string | undefined;
      const seconds = raw === undefined ? undefined : Number(raw);
      if (seconds !== undefined && !(seconds > 0))
        throw new UsageError("--duration must be a number of seconds.");
      const items: Record<string, number> = {};
      const rawItems = args.values.items as string | undefined;
      for (const part of rawItems ? rawItems.split(",") : []) {
        const [beat, n] = part.split("=").map((x) => x.trim());
        const count = Number(n);
        if (!beat || !Number.isInteger(count) || count < 1)
          throw new UsageError(`--items takes <beat>=<n> pairs, like points=3. Got "${part}".`);
        items[beat] = count;
      }
      const plan = planGenre(genre, seconds, { items });
      const text = [
        `${genre}, ${plan.total} s, ${plan.scenes.length} scenes`,
        ...plan.scenes.map(
          (s, i) =>
            `${String(i + 1).padStart(2)}. ${s.seconds.toFixed(1).padStart(4)} s  ${s.name.padEnd(18)} ${s.templates.join(" | ")}`,
        ),
        ...plan.notes.map((n) => `note: ${n}`),
      ].join("\n");
      return { ok: true, text, data: plan };
    }
    const targets = id ? [need()] : listGenres();
    const results = targets.map((g) => ({ genre: g, problems: validateGenre(g) }));
    const bad = results.filter((r) => r.problems.length > 0);
    const text = results
      .map(
        (r) =>
          `${r.genre.padEnd(18)}${r.problems.length === 0 ? "ok" : `\n  ${r.problems.join("\n  ")}`}`,
      )
      .join("\n");
    return {
      ok: bad.length === 0,
      text,
      data: { results },
      ...(bad.length
        ? { error: { code: "invalid-genre", message: `${bad.length} playbook(s) have problems.` } }
        : {}),
    };
  },
};

import { PRODUCT } from "@marketingagent/engine";
import { TEXT_ANIMATOR_LIST, TEXT_ANIMATORS } from "@marketingagent/motion";
import { type Command, type CommandResult, UsageError } from "../types.js";

const ACTIONS = ["list", "show"] as const;

/** A working animation snippet for an animator, as it would sit in a layer. */
function example(id: string): Record<string, unknown> {
  const meta = TEXT_ANIMATORS[id];
  const slot = meta?.slots.includes("in") ? "in" : "during";
  const base = { preset: "animate", animator: id, at: 0.4 };
  if (id === "counter-roll")
    return { in: { ...base, count: { from: 0, to: 12400, separator: true } } };
  if (id === "scale-punch") return { during: [{ ...base, times: [0.6, 1.1, 1.6] }] };
  return slot === "in"
    ? { in: base }
    : { in: { preset: "fade", at: 0 }, during: [{ ...base, duration: 1.6 }] };
}

export const animatorsCommand: Command = {
  name: "animators",
  summary: "List the kinetic typography animators, or show one with its settings and an example.",
  usage: `${PRODUCT.cli} animators <list|show> [id] [--json]`,
  positionals: [1, 2],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
  },
  async run(args): Promise<CommandResult> {
    const [action, id] = args.positionals as [string, string | undefined];
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new UsageError(
        `Unknown animators action "${action}". Use one of: ${ACTIONS.join(", ")}.`,
      );
    }
    if (action === "list") {
      const rows = TEXT_ANIMATOR_LIST.map((a) => ({
        id: a.id,
        unit: a.unit,
        slots: a.slots,
        energy: a.energy,
        seeded: a.seeded,
        description: a.description,
      }));
      return {
        ok: true,
        text: rows
          .map(
            (r) =>
              `${r.id.padEnd(18)}${r.unit.padEnd(7)}${r.slots.join("+").padEnd(14)}${r.description}`,
          )
          .join("\n"),
        data: { animators: rows },
      };
    }
    if (!id) throw new UsageError("animators show needs an animator id.");
    const meta = TEXT_ANIMATORS[id];
    if (!meta) {
      throw new UsageError(`There is no animator "${id}". Run \`${PRODUCT.cli} animators list\`.`);
    }
    const sample = example(id);
    return {
      ok: true,
      text: [
        `${meta.label} (${meta.id}): ${meta.description}`,
        `Moves ${meta.unit}, plays in ${meta.slots.join(" and ")}. Readable after ${Math.round(meta.readyShare * 100)} percent of the run. Energy ${meta.energy}.${meta.seeded ? " Seeded: the same seed gives the same result." : ""}`,
        `Properties: ${meta.properties.join(", ")}.`,
        "",
        JSON.stringify(sample, null, 2),
      ].join("\n"),
      data: { animator: meta, example: sample },
    };
  },
};

import { PRODUCT } from "@marketingagent/engine";
import {
  describeTemplate,
  GENRES,
  type Genre,
  getTemplate,
  listTemplates,
} from "@marketingagent/scenes";
import { type Command, type CommandResult, UsageError } from "../types.js";

const ACTIONS = ["list", "show", "example"] as const;

export const templatesCommand: Command = {
  name: "templates",
  summary: "List the scene templates, show one's parameters, or print a working example scene.",
  usage: `${PRODUCT.cli} templates <list|show|example> [id] [--genre <genre>] [--json]`,
  positionals: [1, 2],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    genre: {
      type: "string",
      value: "<genre>",
      description: `With list: only this genre (${GENRES.join(", ")}).`,
    },
  },
  async run(args): Promise<CommandResult> {
    const [action, id] = args.positionals as [string, string | undefined];
    if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) {
      throw new UsageError(
        `Unknown templates action "${action}". Use one of: ${ACTIONS.join(", ")}.`,
      );
    }
    if (action === "list") {
      const genre = args.values.genre as string | undefined;
      if (genre && !GENRES.includes(genre as Genre)) {
        throw new UsageError(`There is no genre "${genre}". Genres: ${GENRES.join(", ")}.`);
      }
      const templates = listTemplates(genre as Genre | undefined).map((t) => ({
        id: t.id,
        genre: t.genre,
        title: t.title,
        description: t.description,
      }));
      let last = "";
      const lines: string[] = [];
      for (const t of templates) {
        if (t.genre !== last) {
          if (last) lines.push("");
          lines.push(`${t.genre}`);
          last = t.genre;
        }
        lines.push(`  ${t.id.padEnd(20)}${t.description}`);
      }
      return { ok: true, text: lines.join("\n"), data: { templates } };
    }
    if (!id) throw new UsageError(`templates ${action} needs a template id.`);
    const template = getTemplate(id);
    if (!template) {
      throw new UsageError(`There is no template "${id}". Run \`${PRODUCT.cli} templates list\`.`);
    }
    const info = describeTemplate(template);
    if (action === "example") {
      const scene = {
        id: template.id,
        duration: 5,
        template: template.id,
        params: template.example,
      };
      return { ok: true, text: JSON.stringify(scene, null, 2), data: { scene } };
    }
    const text = [
      `${template.id}  (${template.genre})`,
      template.description,
      "",
      `Use: ${template.use}`,
      "",
      "Params (JSON Schema):",
      JSON.stringify(info.params, null, 2),
      "",
      "Example scene:",
      JSON.stringify(
        { id: template.id, duration: 5, template: template.id, params: template.example },
        null,
        2,
      ),
    ].join("\n");
    return { ok: true, text, data: info };
  },
};

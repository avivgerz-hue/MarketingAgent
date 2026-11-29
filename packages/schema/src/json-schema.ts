import { z } from "zod";
import { GenrePlaybookSchema } from "./genre.js";
import { StylePackSchema } from "./style.js";
import { VideoSchema } from "./video.js";

export const SCHEMA_BASE_URL = "https://marketingagent.dev/schemas";

function build(schema: z.ZodType, name: string, title: string): Record<string, unknown> {
  const json = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
    unrepresentable: "any",
  });
  return { $id: `${SCHEMA_BASE_URL}/${name}.schema.json`, title, ...json };
}

export function videoJsonSchema(): Record<string, unknown> {
  return build(VideoSchema, "video", "MarketingAgent video.json");
}

export function stylePackJsonSchema(): Record<string, unknown> {
  return build(StylePackSchema, "style-pack", "MarketingAgent style pack");
}

export function genrePlaybookJsonSchema(): Record<string, unknown> {
  return build(GenrePlaybookSchema, "genre-playbook", "MarketingAgent genre playbook");
}

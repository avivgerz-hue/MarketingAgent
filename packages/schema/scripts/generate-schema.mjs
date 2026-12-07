// Writes schemas/*.schema.json from the zod definitions. Run: pnpm --filter @marketingagent/schema schema
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { genrePlaybookJsonSchema, stylePackJsonSchema, videoJsonSchema } from "../dist/index.js";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "schemas");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "video.schema.json"), `${JSON.stringify(videoJsonSchema(), null, 2)}\n`);
writeFileSync(
  join(out, "style-pack.schema.json"),
  `${JSON.stringify(stylePackJsonSchema(), null, 2)}\n`,
);
writeFileSync(
  join(out, "genre-playbook.schema.json"),
  `${JSON.stringify(genrePlaybookJsonSchema(), null, 2)}\n`,
);
console.log("Wrote schemas/video, style-pack and genre-playbook schemas");

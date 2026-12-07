# schemas

Generated JSON Schemas for `video.json` (`video.schema.json`) and style packs
(`style-pack.schema.json`). They come from the zod definitions in `packages/schema` and a test
fails when they drift. To regenerate after changing the schema:

```bash
pnpm --filter @marketingagent/schema build && pnpm --filter @marketingagent/schema schema
```

Point an editor's JSON validation at `schemas/video.schema.json` to get completion and errors
while writing a `video.json`.

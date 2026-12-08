import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildVideo } from "./evals/lib/build.mjs";

const id = process.argv[2];
const brief = JSON.parse(readFileSync(`evals/briefs/${id}.json`, "utf8"));
const out = buildVideo(brief);
const v = out.video ?? out;
mkdirSync(process.argv[3], { recursive: true });
writeFileSync(process.argv[3] + "/video.json", JSON.stringify(v, null, 2));
console.log(Object.keys(out));

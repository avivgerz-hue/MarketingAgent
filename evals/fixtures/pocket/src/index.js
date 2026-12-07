import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

/** Opens a store kept in one JSON file. Every write goes to a temp file first, then replaces it. */
export function open(file) {
  const load = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});
  return {
    get: (key) => load()[key],
    set(key, value) {
      const data = load();
      data[key] = value;
      writeFileSync(`${file}.tmp`, JSON.stringify(data));
      renameSync(`${file}.tmp`, file);
    },
    keys: () => Object.keys(load()),
  };
}

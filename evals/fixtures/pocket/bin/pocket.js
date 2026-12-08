#!/usr/bin/env node
import { open } from "../src/index.js";

const [command, key, value] = process.argv.slice(2);
const db = open(process.env.POCKET_FILE ?? "pocket.db");
if (command === "set" && key && value !== undefined) db.set(key, value);
else if (command === "get" && key) console.log(db.get(key) ?? "");
else if (command === "keys") console.log(db.keys().join("\n"));
else console.log("usage: pocket set <key> <value> | get <key> | keys");

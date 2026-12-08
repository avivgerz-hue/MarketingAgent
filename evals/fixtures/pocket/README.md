# Pocket

A tiny key value store for scripts. It keeps everything in one file.

## Features

- **Fast**: reads take microseconds
- **One file**: no server, no setup
- **Safe writes**: every write is atomic

## Usage

```js
import { open } from "pocket-kv";
const db = open("notes.db");
db.set("name", "Ada");
console.log(db.get("name"));
```

```console
$ pocket set name Ada
$ pocket get name
Ada
```

## Install

```bash
npm install pocket-kv
```

![The pocket shell](docs/screenshots/shell.png)

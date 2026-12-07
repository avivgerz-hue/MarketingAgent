#!/usr/bin/env node
// Fails when any dependency has a license outside the allowlist, a banned package is
// installed, a direct dependency is not pinned exactly, or LICENSES.md is out of date.
//   node scripts/check-licenses.mjs          check
//   node scripts/check-licenses.mjs --write  regenerate the npm tree table in LICENSES.md
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractGenerated,
  flattenLicenses,
  GENERATED_END,
  GENERATED_START,
  isAllowedExpression,
  isBannedPackage,
  isExactVersion,
  parsePythonPins,
  parseTableRows,
  renderGeneratedTable,
} from "./lib/licenses.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const write = process.argv.includes("--write");
const problems = [];

function pnpmLicenses() {
  const windows = process.platform === "win32";
  const output = execFileSync(windows ? "pnpm.cmd" : "pnpm", ["licenses", "list", "--json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    shell: windows,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return flattenLicenses(JSON.parse(output));
}

function workspaceManifests() {
  const manifests = [join(root, "package.json")];
  const packagesDir = join(root, "packages");
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    const manifest = join(packagesDir, entry.name, "package.json");
    if (entry.isDirectory() && existsSync(manifest)) manifests.push(manifest);
  }
  return manifests;
}

const installed = pnpmLicenses();

// 1. Every installed package must have an allowed license and must not be banned.
for (const row of installed) {
  if (isBannedPackage(row.name)) problems.push(`${row.name}@${row.version} is banned (rule 1).`);
  if (!isAllowedExpression(row.license)) {
    problems.push(`${row.name}@${row.version} has license "${row.license}", which is not allowed.`);
  }
}

// 2. Direct dependencies: exact pins, and listed in LICENSES.md with the same version.
const licensesPath = join(root, "LICENSES.md");
const licensesMd = readFileSync(licensesPath, "utf8");
const tableRows = parseTableRows(licensesMd);
const listed = new Map(tableRows.map((cells) => [cells[0], cells]));
const installedByName = new Map(installed.map((row) => [row.name, row]));

const direct = new Map();
for (const manifest of workspaceManifests()) {
  const json = JSON.parse(readFileSync(manifest, "utf8"));
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const [name, version] of Object.entries(json[field] ?? {})) {
      if (version.startsWith("workspace:")) continue;
      if (!isExactVersion(version))
        problems.push(`${name} is "${version}" in ${manifest}. Pin an exact version.`);
      direct.set(name, version);
    }
  }
}
for (const [name, version] of direct) {
  const cells = listed.get(name);
  if (!cells) {
    problems.push(`${name}@${version} is a direct dependency but is missing from LICENSES.md.`);
    continue;
  }
  if (cells[1] !== version)
    problems.push(`LICENSES.md lists ${name} ${cells[1]} but ${version} is pinned.`);
  const actual = installedByName.get(name);
  if (actual && cells[2] !== actual.license) {
    problems.push(`LICENSES.md says ${name} is ${cells[2]} but it is ${actual.license}.`);
  }
}

// 3. Python pins in audio/pyproject.toml must be listed too.
const pyproject = join(root, "audio", "pyproject.toml");
if (existsSync(pyproject)) {
  for (const pin of parsePythonPins(readFileSync(pyproject, "utf8"))) {
    if (!pin.spec.startsWith("==") && pin.name !== "python") {
      if (/^(requires-python|name|version)$/.test(pin.name)) continue;
      problems.push(`Python dependency ${pin.name} is not pinned with == in audio/pyproject.toml.`);
      continue;
    }
    const cells = listed.get(pin.name);
    if (cells && cells[1] !== pin.spec.slice(2)) {
      problems.push(
        `LICENSES.md lists ${pin.name} ${cells[1]} but ${pin.spec.slice(2)} is pinned.`,
      );
    }
    if (!cells) problems.push(`Python dependency ${pin.name} is missing from LICENSES.md.`);
  }
}

// 4. The generated tree table must match what is installed.
const expected = renderGeneratedTable(installed);
if (write) {
  const start = licensesMd.indexOf(GENERATED_START);
  const end = licensesMd.indexOf(GENERATED_END);
  const next =
    start === -1 || end === -1
      ? `${licensesMd.trimEnd()}\n\n## Full npm dependency tree\n\n${expected}\n`
      : licensesMd.slice(0, start) + expected + licensesMd.slice(end + GENERATED_END.length);
  writeFileSync(licensesPath, next);
  console.log(
    `Updated the npm tree table in LICENSES.md (${installed.length} installed packages).`,
  );
} else if (extractGenerated(licensesMd) !== expected) {
  problems.push(
    "The npm tree table in LICENSES.md is out of date. Run: pnpm check:licenses --write",
  );
}

if (problems.length > 0) {
  console.error(`License check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(
  `License check passed: ${installed.length} installed packages, ${direct.size} direct dependencies, all allowed.`,
);

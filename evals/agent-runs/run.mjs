#!/usr/bin/env node
// Real agent runs: each case installs the skill into a fresh project, runs a real agent CLI
// headless with one prompt, then checks the result with our own tools. Failures are written to
// evals/agent-runs/results/<id>.json so the skill or the tools can be fixed from evidence.
//
//   node evals/agent-runs/run.mjs [--only p01,e03] [--kind prompts|edits] [--turns 150]
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cli = join(root, "packages", "cli", "bin", "marketingagent.mjs");
const cases = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "cases.json"), "utf8"),
);
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const only = opt("only", "").split(",").filter(Boolean);
const kind = opt("kind", "");
const turns = opt("turns", "150");
const outDir = join(dirname(fileURLToPath(import.meta.url)), "results");
mkdirSync(outDir, { recursive: true });

const bin = mkdtempSync(join(tmpdir(), "ma-bin-"));
writeFileSync(join(bin, "marketingagent"), `#!/bin/sh\nexec node "${cli}" "$@"\n`, { mode: 0o755 });
const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };

function ma(cwd, ...a) {
  const r = spawnSync("node", [cli, ...a, "--json"], {
    cwd,
    env,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  let doc = null;
  try {
    doc = JSON.parse(r.stdout);
  } catch {}
  return { status: r.status, doc };
}

function runAgent(cwd, prompt) {
  const t0 = Date.now();
  const r = spawnSync(
    "claude",
    ["-p", prompt, "--allowedTools", ALLOWED, "--max-turns", turns, "--output-format", "json"],
    { cwd, env, encoding: "utf8", maxBuffer: 1 << 28, timeout: 40 * 60 * 1000 },
  );
  let doc = null;
  try {
    doc = JSON.parse(r.stdout);
  } catch {}
  return {
    status: r.status,
    seconds: Math.round((Date.now() - t0) / 1000),
    doc,
    stderr: r.stderr.slice(-2000),
  };
}

// The agent gets only what the skill needs: our CLI, ffmpeg tools for looking at frames, and files.
const ALLOWED =
  "Bash(marketingagent:*) Bash(ffmpeg:*) Bash(ffprobe:*) Bash(ls:*) Bash(cat:*) Bash(python3:*) Bash(node:*) Read Write Edit Glob Grep";
const problems = [];
/** The project folder: the run folder or a folder inside it, preferring the one that was rendered. */
function projectDir(dir) {
  const found = [];
  if (existsSync(join(dir, "video.json"))) found.push(dir);
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && existsSync(join(dir, e.name, "video.json")))
      found.push(join(dir, e.name));
  }
  return found.find((d) => existsSync(join(d, "renders"))) ?? found[0] ?? null;
}
function judgePrompt(root0) {
  const found = [];
  const dir = projectDir(root0);
  if (!dir) return ["no video.json was written"];
  const check = ma(dir, "check");
  if (check.status !== 0)
    found.push(`check failed: ${JSON.stringify(check.doc?.data ?? check.doc).slice(0, 400)}`);
  const rendered = existsSync(join(dir, "renders"));
  if (!rendered) found.push("nothing was rendered");
  return found;
}
function judgeEdit(dir, expect) {
  const found = [];
  const v = ma(dir, "versions");
  const list = v.doc?.data?.versions ?? [];
  // "noop": the film already has what was asked for, so changing nothing is the right answer
  if (expect === "noop") {
    if (list.length > 1) found.push("changed a film that already matched the request");
  } else if (list.length < 2) found.push("no new version was recorded");
  const check = ma(dir, "check");
  if (check.status !== 0) found.push("check failed after the edit");
  return found;
}

const all = [
  ...(kind === "edits" ? [] : cases.prompts.map((c) => ({ ...c, kind: "prompt" }))),
  ...(kind === "prompts" ? [] : cases.edits.map((c) => ({ ...c, kind: "edit" }))),
].filter((c) => only.length === 0 || only.some((o) => c.id.startsWith(o)));

for (const c of all) {
  const dir = mkdtempSync(join(tmpdir(), `ma-run-${c.id}-`));
  if (c.kind === "edit") {
    cpSync(join(root, "examples", "hello"), dir, { recursive: true });
    ma(dir, "versions"); // a finished film already has its first version
  }
  ma(dir, "install-skill", "--agent", "claude", "--scope", "project", "--dir", dir);
  const prompt =
    c.kind === "edit"
      ? `This folder is a MarketingAgent film project (video.json). Use the marketingagent skill. ${c.text}`
      : `Use the marketingagent skill. ${c.text} Answer any intake questions yourself with sensible defaults, do not ask me.`;
  const agent = runAgent(dir, prompt);
  const found = c.kind === "edit" ? judgeEdit(dir, c.expect) : judgePrompt(dir);
  if (agent.status !== 0)
    found.unshift(`agent exited ${agent.status}: ${agent.stderr.slice(0, 300)}`);
  const result = {
    id: c.id,
    kind: c.kind,
    prompt: c.text,
    dir,
    seconds: agent.seconds,
    turns: agent.doc?.num_turns ?? null,
    passed: found.length === 0,
    problems: found,
    denials: (agent.doc?.permission_denials ?? []).map(
      (d) => `${d.tool_name}: ${JSON.stringify(d.tool_input).slice(0, 160)}`,
    ),
    finalMessage: String(agent.doc?.result ?? "").slice(0, 1500),
  };
  writeFileSync(join(outDir, `${c.id}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`${result.passed ? "PASS" : "FAIL"} ${c.id} ${agent.seconds}s ${found.join("; ")}`);
  if (!result.passed) problems.push(c.id);
}
console.log(`${all.length - problems.length}/${all.length} passed`);
process.exitCode = problems.length ? 1 : 0;

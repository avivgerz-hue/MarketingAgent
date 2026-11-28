#!/usr/bin/env node
// Proves rule 1: rendering needs no network. Runs the smoke test inside a Linux network
// namespace that has only a loopback interface, so any request to the internet fails.
//   node scripts/check-offline-render.mjs            skips with a message where unsupported
//   node scripts/check-offline-render.mjs --require  fails where unsupported
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = process.argv.includes("--require");

function unsupported(reason) {
  console.log(`Offline render check ${require ? "failed" : "skipped"}: ${reason}`);
  process.exit(require ? 1 : 0);
}

if (process.platform !== "linux") unsupported("it needs Linux network namespaces.");

const probe = spawnSync("unshare", ["-n", "-r", "true"], { stdio: "ignore" });
if (probe.error || probe.status !== 0) {
  unsupported("this machine does not allow unprivileged network namespaces (`unshare -n -r`).");
}

// Inside the namespace even loopback starts down, and the renderer talks to itself over it.
const bringLoopbackUp = [
  "ip link set lo up 2>/dev/null ||",
  `python3 -c "import socket,fcntl,struct;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);`,
  `f=struct.unpack('16sH14s',fcntl.ioctl(s,0x8913,struct.pack('16sH14s',b'lo',0,b'')))[1];`,
  `fcntl.ioctl(s,0x8914,struct.pack('16sH14s',b'lo',f|1,b''))"`,
].join(" ");

const script = `${bringLoopbackUp} && exec "$0" "$@"`;
const result = spawnSync(
  "unshare",
  [
    "-n",
    "-r",
    "sh",
    "-c",
    script,
    process.execPath,
    "packages/cli/bin/marketingagent.mjs",
    "doctor",
    "--smoke-test",
    "--json",
    "--quality",
    "draft",
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);

let parsed;
try {
  parsed = JSON.parse(result.stdout);
} catch {
  console.error(`Offline render check failed: no JSON result.\n${result.stdout}\n${result.stderr}`);
  process.exit(1);
}
if (result.status !== 0 || !parsed.ok) {
  console.error(
    `Offline render check failed:\n${JSON.stringify(parsed.data?.smokeTest?.checks ?? parsed.error, null, 2)}`,
  );
  process.exit(1);
}
console.log("Offline render check passed: the smoke test rendered with no network.");

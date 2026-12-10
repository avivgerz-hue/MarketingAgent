import { spawn } from "node:child_process";

export interface RunOptions {
  cwd?: string | undefined;
  env?: NodeJS.ProcessEnv | undefined;
  timeoutMs?: number | undefined;
  /** Written to the child's stdin, then stdin is closed. */
  input?: string | undefined;
  /** Called for each complete line of output as it arrives, from either stream. */
  onLine?: ((line: string, stream: "stdout" | "stderr") => void) | undefined;
}

export interface RunResult {
  command: string;
  args: string[];
  /** Exit code, or null when the process could not start or was killed. */
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  /** Set when the process could not be started (for example ENOENT). */
  spawnError?: string | undefined;
}

/** A function that runs a command. Injected everywhere so tests never need real tools. */
export type Runner = (command: string, args: string[], options?: RunOptions) => Promise<RunResult>;

/** Cap on captured output per stream, to keep memory bounded on chatty tools. */
const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;

/** Runs a command without a shell. Never throws: failures are reported in the result. */
export const run: Runner = (command, args, options = {}) =>
  new Promise<RunResult>((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (partial: Pick<RunResult, "code" | "signal" | "spawnError">) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({
        command,
        args,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        timedOut,
        ...partial,
      });
    };

    let child: ReturnType<typeof spawn>;
    try {
      // Node refuses to start .cmd and .bat files directly on Windows (a security fix), so those go through the shell with each argument quoted
      const viaShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
      child = spawn(
        viaShell ? `"${command}"` : command,
        viaShell
          ? args.map((a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
          : args,
        {
          cwd: options.cwd,
          env: options.env ?? process.env,
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
          ...(viaShell ? { shell: true } : {}),
        },
      );
    } catch (error) {
      finish({ code: null, signal: null, spawnError: describeError(error) });
      return;
    }

    if (options.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, options.timeoutMs);
    }

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    const pending = { stdout: "", stderr: "" };
    const emit = (stream: "stdout" | "stderr", chunk: string) => {
      if (!options.onLine) return;
      pending[stream] += chunk;
      const lines = pending[stream].split(/\r?\n/);
      pending[stream] = lines.pop() ?? "";
      for (const line of lines) options.onLine(line, stream);
    };
    child.stdout?.on("data", (chunk: string) => {
      if (stdout.length < MAX_CAPTURE_BYTES) stdout += chunk;
      emit("stdout", chunk);
    });
    child.stderr?.on("data", (chunk: string) => {
      if (stderr.length < MAX_CAPTURE_BYTES) stderr += chunk;
      emit("stderr", chunk);
    });
    child.on("error", (error) =>
      finish({ code: null, signal: null, spawnError: describeError(error) }),
    );
    child.on("close", (code, signal) => finish({ code, signal }));

    child.stdin?.on("error", () => {
      /* the child may exit before reading stdin; ignore EPIPE */
    });
    if (options.input !== undefined) child.stdin?.write(options.input);
    child.stdin?.end();
  });

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The last `lines` lines of a text block, for compact error reports. */
export function tail(text: string, lines = 12): string {
  return text.trimEnd().split(/\r?\n/).slice(-lines).join("\n");
}

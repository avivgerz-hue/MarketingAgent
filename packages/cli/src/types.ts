import type { RenderEngine, Runner } from "@marketingagent/engine";

export interface IO {
  stdout: { write(text: string): void };
  stderr: { write(text: string): void };
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export interface Deps {
  engine: RenderEngine;
  runner: Runner;
  /** Where temporary projects are created. */
  tmpDir: string;
}

export interface CommandError {
  code: string;
  message: string;
  details?: unknown;
}

export interface CommandResult {
  ok: boolean;
  /** Machine readable result, printed under "data" with --json. */
  data?: unknown;
  /** Human readable result. */
  text: string;
  error?: CommandError;
}

export type OptionSpec = {
  type: "string" | "boolean";
  short?: string;
  multiple?: boolean;
  description: string;
  /** Placeholder shown in help, for example "<seconds>". */
  value?: string;
};

export interface ParsedArgs {
  positionals: string[];
  values: Record<string, string | boolean | (string | boolean)[] | undefined>;
}

export interface Command {
  name: string;
  summary: string;
  usage: string;
  options: Record<string, OptionSpec>;
  /** Number of positional arguments: [min, max]. */
  positionals: [number, number];
  run(args: ParsedArgs, io: IO, deps: Deps): Promise<CommandResult>;
}

/** Thrown for bad usage: unknown flags, missing arguments. Exit code 2. */
export class UsageError extends Error {
  override name = "UsageError";
}

export function stringOption(args: ParsedArgs, name: string): string | undefined {
  const value = args.values[name];
  return typeof value === "string" ? value : undefined;
}

export function boolOption(args: ParsedArgs, name: string): boolean {
  return args.values[name] === true;
}

export function numberOption(args: ParsedArgs, name: string): number | undefined {
  const raw = stringOption(args, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new UsageError(`--${name} must be a number, got "${raw}"`);
  return value;
}

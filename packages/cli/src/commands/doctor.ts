import { resolve } from "node:path";
import {
  applyFixes,
  type DoctorReport,
  type FixResult,
  type FixSkip,
  findCommands,
  PRODUCT,
  planFixes,
  runDoctor,
} from "@marketingagent/engine";
import { boolOption, type Command, type CommandResult, UsageError } from "../types.js";
import { callAudio } from "./project-api.js";
import { runSmokeTest, SMOKE_OPTIONS } from "./smoke.js";

const MARK = { ok: "[ok]  ", warn: "[warn]", fail: "[fail]", info: "[info]" } as const;

export function formatDoctor(report: DoctorReport): string {
  const lines = [`${PRODUCT.name} doctor (${report.platform} ${report.arch})`, ""];
  for (const check of report.checks) {
    lines.push(`${MARK[check.status]} ${check.label}: ${check.detail}`);
    for (const fix of check.fix ?? []) lines.push(`         fix: ${fix}`);
  }
  lines.push("");
  const { ok, warn, fail } = report.summary;
  lines.push(
    report.ok
      ? `Ready to render. ${ok} ok, ${warn} optional items to look at.`
      : `Not ready. ${fail} required item${fail === 1 ? "" : "s"} failing. Fix the lines marked [fail] and run doctor again.`,
  );
  return lines.join("\n");
}

export const doctorCommand: Command = {
  name: "doctor",
  summary:
    "Check this machine can render, with fix steps. Add --smoke-test to render a real video.",
  usage: `${PRODUCT.cli} doctor [--audio] [--install-models] [--speech] [--smoke-test] [--fix] [--out <file.mp4>] [--quality draft|standard|high] [--keep] [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    audio: {
      type: "boolean",
      description: "Also report the voice, music and sound tools and which models are installed.",
    },
    "install-models": {
      type: "boolean",
      description:
        "Download the voice model once (about 350 MB). Nothing is downloaded at render time.",
    },
    speech: {
      type: "boolean",
      description:
        "With --install-models, also the speech recognizer that transcribe needs (210 MB download, 160 MB kept).",
    },
    fix: {
      type: "boolean",
      description:
        "Install what is missing with the system package manager (brew, winget, apt-get as root, corepack), then check again. Never replaces Node and never asks for a password.",
    },
    "smoke-test": {
      type: "boolean",
      description: "Render a 5 second title card through the full toolchain and verify the pixels.",
    },
    ...SMOKE_OPTIONS,
  },
  async run(args, io, deps): Promise<CommandResult> {
    let report = await runDoctor({ runner: deps.runner });
    let fixText = "";
    let fixData: { applied: FixResult[]; skipped: FixSkip[] } | undefined;
    if (
      (boolOption(args, "fix") && !report.ok) ||
      (boolOption(args, "fix") && report.checks.some((c) => c.id === "pnpm" && c.status === "warn"))
    ) {
      const available = await findCommands(
        ["brew", "winget", "apt-get", "corepack"],
        deps.runner,
        report.platform,
      );
      const plan = planFixes(report, {
        platform: report.platform,
        root: typeof process.getuid === "function" ? process.getuid() === 0 : false,
        available,
      });
      const applied = await applyFixes(plan, deps.runner);
      fixData = { applied, skipped: plan.skipped };
      fixText = [
        "Fixing:",
        ...applied.map(
          (r) =>
            `${r.ok ? MARK.ok : MARK.fail} ${r.step.label}: ${r.step.command} ${r.step.args.join(" ")}${r.ok ? "" : `\n         ${r.detail}`}`,
        ),
        ...plan.skipped.map((k) => `${MARK.warn} ${k.check}: ${k.reason}`),
        "",
      ].join("\n");
      if (applied.length > 0) report = await runDoctor({ runner: deps.runner });
    }
    let audioText = "";
    let audio: unknown;
    if (boolOption(args, "speech") && !boolOption(args, "install-models"))
      throw new UsageError("--speech goes with --install-models.");
    if (boolOption(args, "audio") || boolOption(args, "install-models")) {
      const install = boolOption(args, "install-models");
      const sink = (event: unknown) => {
        if (boolOption(args, "json")) io.stderr.write(`${JSON.stringify(event)}\n`);
      };
      const data = await callAudio<{
        models: { name: string; installed: boolean; bytes: number; purpose: string }[];
        installed: { name: string; action: string }[] | null;
        speechModels?: { installed: boolean }[];
        capabilities: Record<string, boolean>;
        gpu: string | null;
        aceStep: { available: boolean; reason: string };
        samples: { instruments: number };
        modelsDir: string;
      }>(
        { paths: { work: resolve(io.cwd, ".marketingagent/work") } },
        "doctor",
        { installModels: install, speech: boolOption(args, "speech") },
        { engine: deps.engine, runner: deps.runner, onProgress: sink },
      );
      audio = data;
      audioText = [
        "",
        "Audio:",
        ...data.models.map(
          (m) =>
            `${m.installed ? MARK.ok : MARK.warn} ${m.name}: ${m.installed ? "installed" : `missing (${(m.bytes / 1e6).toFixed(0)} MB). Run \`${PRODUCT.cli} doctor --install-models\``} (${m.purpose})`,
        ),
        `${MARK.info} voice ${data.capabilities.voice ? "ready" : "needs the model"}, captions ${data.capabilities.captions ? "ready" : "unavailable"}, procedural music ${data.capabilities.musicProcedural ? "ready" : "unavailable"} (${data.samples.instruments} instruments), sound effects ready, aligner ${data.capabilities.aligner ? "ready" : "missing"}`,
        `${data.capabilities.transcribe ? MARK.ok : MARK.info} speech recognition (transcribe, cut): ${data.capabilities.transcribe ? "ready" : `not installed. Run \`${PRODUCT.cli} doctor --install-models --speech\``}`,
        `${MARK.info} GPU music (ACE-Step): ${data.aceStep.available ? "available" : `not available: ${data.aceStep.reason}`}`,
        ...(data.installed ? data.installed.map((i) => `${MARK.ok} ${i.name}: ${i.action}`) : []),
      ].join("\n");
    }
    if (!audioText) {
      audioText = `\n\n${MARK.info} Sound (voice, music, effects) is checked separately: run \`${PRODUCT.cli} doctor --audio\` to see whether the voice model is installed.`;
    }
    if (!boolOption(args, "smoke-test")) {
      return {
        ok: report.ok,
        data: { ...report, ...(audio ? { audio } : {}), ...(fixData ? { fix: fixData } : {}) },
        text: (fixText ? `${fixText}\n` : "") + formatDoctor(report) + audioText,
        ...(report.ok
          ? {}
          : { error: { code: "doctor-failed", message: "A required dependency is missing." } }),
      };
    }

    if (!report.ok) {
      return {
        ok: false,
        data: { doctor: report },
        text: `${formatDoctor(report)}\n\nSkipping the smoke test until the required items pass.`,
        error: { code: "doctor-failed", message: "A required dependency is missing." },
      };
    }
    const smoke = await runSmokeTest(args, io, deps);
    return {
      ok: smoke.ok,
      data: { doctor: report, smokeTest: smoke.data },
      text: `${formatDoctor(report)}\n\n${smoke.text}`,
      ...(smoke.error ? { error: smoke.error } : {}),
    };
  },
};

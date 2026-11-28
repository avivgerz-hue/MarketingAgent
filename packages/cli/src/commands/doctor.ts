import { type DoctorReport, PRODUCT, runDoctor } from "@marketingagent/engine";
import { boolOption, type Command, type CommandResult } from "../types.js";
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
  usage: `${PRODUCT.cli} doctor [--smoke-test] [--out <file.mp4>] [--quality draft|standard|high] [--keep] [--json]`,
  positionals: [0, 0],
  options: {
    json: { type: "boolean", description: "Print one JSON document." },
    "smoke-test": {
      type: "boolean",
      description: "Render a 5 second title card through the full toolchain and verify the pixels.",
    },
    ...SMOKE_OPTIONS,
  },
  async run(args, io, deps): Promise<CommandResult> {
    const report = await runDoctor({ runner: deps.runner });
    if (!boolOption(args, "smoke-test")) {
      return {
        ok: report.ok,
        data: report,
        text: formatDoctor(report),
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

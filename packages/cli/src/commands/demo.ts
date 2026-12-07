import { PRODUCT } from "@marketingagent/engine";
import { loadProject, ProjectError, planDemos } from "@marketingagent/project";
import { type Command, type CommandResult, UsageError } from "../types.js";

export const demoCommand: Command = {
  name: "demo",
  summary:
    "Show the plan of every demo scene: when each step lands in film time, the zoom, and what the demo lint found. Use it to time the voice.",
  usage: `${PRODUCT.cli} demo plan [scene] [--json]`,
  positionals: [1, 2],
  options: { json: { type: "boolean", description: "Print one JSON document." } },
  async run(args, io): Promise<CommandResult> {
    const [verb, scene] = args.positionals as [string, string | undefined];
    if (verb !== "plan")
      throw new UsageError(`Unknown demo command "${verb}". Use: demo plan [scene].`);
    try {
      const project = await loadProject(io.cwd);
      const reports = planDemos(project, scene);
      if (reports.length === 0)
        return {
          ok: false,
          text: scene
            ? `Scene "${scene}" is not a demo scene.`
            : "This project has no demo or screens-demo scenes.",
          error: { code: "no-demo", message: "No demo scene." },
        };
      const lines: string[] = [];
      for (const r of reports) {
        lines.push(
          `${r.scene}: starts ${r.start.toFixed(2)} s, runs ${r.duration.toFixed(2)} s, deepest zoom ${r.maxZoom}`,
        );
        for (const s of r.steps)
          lines.push(
            `  ${String(s.index + 1).padStart(2)}  ${s.action.padEnd(6)} moves ${s.start.toFixed(2)}  lands ${s.act.toFixed(2)}  next ${s.end.toFixed(2)}  zoom ${s.zoom.toFixed(2)}${s.label ? `  "${s.label}"` : ""}`,
          );
        for (const i of r.issues)
          lines.push(`  ${i.severity}: ${i.message}${i.fix ? ` ${i.fix}` : ""}`);
      }
      const bad = reports.some((r) => r.issues.some((i) => i.severity === "error"));
      return { ok: !bad, text: lines.join("\n"), data: { scenes: reports } };
    } catch (error) {
      if (error instanceof ProjectError)
        return {
          ok: false,
          text: error.message,
          error: { code: error.code, message: error.message },
        };
      throw error;
    }
  },
};

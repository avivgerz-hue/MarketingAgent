export type Severity = "error" | "warning" | "info";

export type FindingSource = "compile" | "motion" | "pixel" | "audio" | "structure" | "copy";

/**
 * One thing wrong with a film. Every finding names where it is (scene, layer, frame) and what to
 * do about it, so an agent can act on it without guessing.
 */
export interface Finding {
  rule: string;
  source: FindingSource;
  severity: Severity;
  scene?: string | undefined;
  layer?: string | undefined;
  /** Film frame at the film's own frame rate. */
  frame?: number | undefined;
  timeSec?: number | undefined;
  message: string;
  fix: string;
  details?: Record<string, unknown> | undefined;
}

export function formatFinding(f: Finding): string {
  const where = [
    f.scene ? `scene ${f.scene}` : "",
    f.layer ? `layer ${f.layer}` : "",
    f.frame !== undefined ? `frame ${f.frame}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return `${f.severity} ${f.rule}${where ? ` (${where})` : ""}: ${f.message}\n    fix: ${f.fix}`;
}

export function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const out: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of findings) out[f.severity] += 1;
  return out;
}

export const round = (n: number, places = 3): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

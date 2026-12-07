import { TOLERANCES } from "@marketingagent/critique";

/**
 * The ratchet: what counts as a regression against the baseline. A brief regresses when its score
 * drops by more than the tolerance, or any metric gets worse by more than its own tolerance.
 * Counts of findings may not grow at all. Render speed gets a wide margin because machines differ.
 */
export function compareEntry(base, now, tolerances = TOLERANCES) {
  const out = [];
  const worse = (name, was, is, tol, higherIsBetter = false) => {
    if (was === null || was === undefined || is === null || is === undefined) return;
    const delta = higherIsBetter ? was - is : is - was;
    if (delta > tol + 1e-9) out.push({ metric: name, was, is, tolerance: tol });
  };
  if (base.score - now.score > tolerances.score + 1e-9) {
    out.push({ metric: "score", was: base.score, is: now.score, tolerance: tolerances.score });
  }
  const m = base.metrics;
  const n = now.metrics;
  worse("lintErrors", m.lintErrors, n.lintErrors, tolerances.lintErrors);
  worse("lintWarnings", m.lintWarnings, n.lintWarnings, tolerances.lintWarnings);
  worse("checkErrors", m.checkErrors, n.checkErrors, tolerances.checkErrors);
  worse("checkWarnings", m.checkWarnings, n.checkWarnings, tolerances.checkWarnings);
  worse("minContrast", m.minContrast, n.minContrast, tolerances.minContrast, true);
  worse("readingMargin", m.readingMargin, n.readingMargin, tolerances.readingMargin, true);
  worse("energyDistance", m.energyDistance, n.energyDistance, tolerances.energyDistance);
  worse("lufsOff", m.lufsOff, n.lufsOff, tolerances.lufsOff);
  worse("captionDriftMs", m.captionDriftMs, n.captionDriftMs, tolerances.captionDriftMs);
  worse("cutOnBeatMs", m.cutOnBeatMs, n.cutOnBeatMs, tolerances.cutOnBeatMs);
  if (
    m.renderSecPerFilmSec !== null &&
    n.renderSecPerFilmSec !== null &&
    n.renderSecPerFilmSec > Math.max(m.renderSecPerFilmSec * tolerances.renderSpeedFactor, 6)
  ) {
    out.push({
      metric: "renderSecPerFilmSec",
      was: m.renderSecPerFilmSec,
      is: n.renderSecPerFilmSec,
      tolerance: tolerances.renderSpeedFactor,
    });
  }
  // what a viewer feels: may not fall by more than 3 points once the baseline has it
  for (const key of ["hook", "message", "rhythm", "sound"]) {
    worse(`subscores.${key}`, base.subscores?.[key], now.subscores?.[key], 3, true);
  }
  if (now.expectFailures > base.expectFailures) {
    out.push({
      metric: "expectFailures",
      was: base.expectFailures,
      is: now.expectFailures,
      tolerance: 0,
    });
  }
  return out;
}

/** Compares every brief in `current` with `baseline`. A brief missing from the baseline is new, not a regression. */
export function compareRun(baseline, current, tolerances = TOLERANCES) {
  const regressions = [];
  const fresh = [];
  const improved = [];
  for (const [id, now] of Object.entries(current)) {
    const base = baseline[id];
    if (!base) {
      fresh.push(id);
      continue;
    }
    const found = compareEntry(base, now, tolerances);
    if (found.length > 0) regressions.push({ id, regressions: found });
    else if (now.score - base.score > 0.5) improved.push({ id, was: base.score, is: now.score });
  }
  return { regressions, fresh, improved };
}

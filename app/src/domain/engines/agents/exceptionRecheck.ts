// Exception Queue Worker (G2, rules half): re-checks a failed line with alternate keys and widened tolerance,
// flags duplicates, and escalates what it cannot resolve. The reasoned note is AI; the decision is here.
import type { AgentPolicy, ClaimLine, Id, World } from "@/domain/types";
import { lineAnomalies, type AnomalyWorld } from "../anomalies";
import { n, round } from "../common";
import { confidenceFrom, matchClaimLine, type MatchWorld } from "../matching";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ExceptionWorld = MatchWorld & AnomalyWorld;

export interface ExceptionDecision extends DecisionBase {
  claimLineId: Id;
  resolution: "widened_tolerance" | "alternate_key" | null;
  duplicateOfLineId: Id | null;
  /** Plan lines to record on the match when resolved by alternate key. */
  promotionLineIds: Id[];
  /** Confidence after the re-check. */
  confidence: number;
}

/** Alternate keys: plan lines of the line's promotion with the same mechanic and the same SKU, or a shared store. */
export function alternatePlanLines(w: Pick<World, "promotionLines">, line: ClaimLine): Id[] {
  if (line.promotionId === null) return [];
  return w.promotionLines
    .filter((l) => l.promotionId === line.promotionId && l.mechanicId === line.mechanicId && ((line.skuId !== null && l.skuId === line.skuId) || (l.storeId !== null && line.storeIds.includes(l.storeId))))
    .map((l) => l.id);
}

export function exceptionRecheck(w: ExceptionWorld, lineId: Id, policy: AgentPolicy): ExceptionDecision {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const widened = policyValue(policy, "widenedTolerancePct", 0.03);
  const first = matchClaimLine(w, lineId);
  const base = { claimLineId: lineId, policyApplied: { widenedTolerancePct: widened }, duplicateOfLineId: first.duplicateOfLineId };
  if (!policy.enabled) return { ...base, outcome: "skipped", resolution: null, promotionLineIds: [], confidence: first.confidence, reasons: [SWITCHED_OFF], escalatedTo: null };

  const firstAnomalies = lineAnomalies(w, lineId);
  const dup = firstAnomalies.find((a) => a.kind === "duplicate");
  if (dup !== undefined) return { ...base, duplicateOfLineId: dup.relatedLineId, outcome: "escalated", resolution: null, promotionLineIds: [], confidence: first.confidence, reasons: [dup.message], escalatedTo: "claims" };

  // Alternate keys: when no plan line is linked, re-match against the plan lines found by SKU or store.
  const reasons: string[] = [];
  let resolution: ExceptionDecision["resolution"] = null;
  let world: ExceptionWorld = w;
  const alternates = line.promotionLineIds.length === 0 ? alternatePlanLines(w, line) : [];
  if (alternates.length > 0) {
    world = { ...w, claimLines: w.claimLines.map((l) => (l.id === lineId ? { ...l, promotionLineIds: alternates } : l)) };
    resolution = "alternate_key";
    reasons.push(`Matched to ${alternates.join(", ")} by SKU or store.`);
  }
  const m = world === w ? first : matchClaimLine(world, lineId);
  const anomalies = world === w ? firstAnomalies : lineAnomalies(world, lineId);

  // Widened tolerance: an amount only slightly over is accepted within policy.
  const checks = { ...m.checks };
  if (checks.amount === "fail" && m.calc.expectedAmount > 0 && m.calc.variance <= round(m.calc.expectedAmount * widened, 2)) {
    checks.amount = "pass";
    resolution = resolution ?? "widened_tolerance";
    reasons.push(`AED ${n(m.calc.variance)} over is within the widened ${n(widened * 100)}% tolerance.`);
  }
  const confidence = confidenceFrom(checks);
  // An over-cap anomaly no longer blocks once the amount is within the widened tolerance.
  const blocking = anomalies.filter((a) => !(a.kind === "over_cap" && checks.amount === "pass"));
  const resolved = checks.plan === "pass" && checks.evidence === "pass" && checks.erp === "pass" && checks.amount === "pass" && blocking.length === 0;
  if (resolved) return { ...base, outcome: "done", resolution, promotionLineIds: alternates, confidence, reasons, escalatedTo: null };
  return { ...base, outcome: "escalated", resolution: null, promotionLineIds: [], confidence, reasons: [...m.reasons, ...anomalies.map((a) => a.message)], escalatedTo: "claims" };
}

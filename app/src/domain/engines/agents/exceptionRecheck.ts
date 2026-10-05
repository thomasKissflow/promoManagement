// Exception Queue Worker (G2, rules half): re-checks a failed line with alternate keys and widened tolerance,
// flags duplicates, and escalates what it cannot resolve. The reasoned note is AI; the decision is here.
//
// "done" means resolved for re-settlement, not settled: the runtime must call settleOrEscalate with decision.match /
// decision.anomalies in the same run. The value limit, minConfidence and the evidence gate therefore stay enforced in
// one place, the Settler (BR9).
import { AGENTS, type AgentPolicy, type ClaimLine, type Id, type World } from "@/domain/types";
import { deductionLineAnomalies, type Anomaly, type AnomalyWorld } from "../anomalies";
import { n, round } from "../common";
import { confidenceFrom, matchClaimLine, type LineMatch, type MatchWorld } from "../matching";
import { POLICY_DEFAULTS, policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ExceptionWorld = MatchWorld & AnomalyWorld;

export interface ExceptionDecision extends DecisionBase {
  claimLineId: Id;
  resolution: "widened_tolerance" | "alternate_key" | null;
  duplicateOfLineId: Id | null;
  /** Plan lines to record on the match when resolved by alternate key. */
  promotionLineIds: Id[];
  /** Confidence after the re-check. */
  confidence: number;
  /** The re-checked match (alternate keys applied, the amount check widened, confidence recomputed): hand it to settleOrEscalate. */
  match: LineMatch;
  /** The anomalies that still block after the re-check: hand them to settleOrEscalate. */
  anomalies: Anomaly[];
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
  const widened = policyValue(policy, "widenedTolerancePct", POLICY_DEFAULTS.exception_worker.widenedTolerancePct);
  const first = matchClaimLine(w, lineId);
  // Every anomaly on the new spine travels with the hand-off, so the Settler escalates on any (checklist §3.7).
  const firstAnomalies = deductionLineAnomalies(w, lineId);
  const base = { claimLineId: lineId, policyApplied: { widenedTolerancePct: widened }, duplicateOfLineId: first.duplicateOfLineId };
  if (!policy.enabled) return { ...base, outcome: "skipped", resolution: null, promotionLineIds: [], confidence: first.confidence, match: first, anomalies: firstAnomalies, reasons: [SWITCHED_OFF], escalatedTo: null };

  const dup = firstAnomalies.find((a) => a.kind === "duplicate");
  if (dup !== undefined) return { ...base, duplicateOfLineId: dup.relatedLineId, outcome: "escalated", resolution: null, promotionLineIds: [], confidence: first.confidence, match: first, anomalies: firstAnomalies, reasons: [dup.message], escalatedTo: AGENTS.exception_worker.escalatesTo };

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
  const anomalies = world === w ? firstAnomalies : deductionLineAnomalies(world, lineId);

  // Widened tolerance: an amount only slightly over is accepted within policy.
  const checks = { ...m.checks };
  let widenedAmount = false;
  if (checks.amount === "fail" && m.calc.expectedAmount > 0 && m.calc.variance <= round(m.calc.expectedAmount * widened, 2)) {
    checks.amount = "pass";
    widenedAmount = true;
    resolution = resolution ?? "widened_tolerance";
    reasons.push(`AED ${n(m.calc.variance)} over is within the widened ${n(widened * 100)}% tolerance.`);
  }
  const confidence = confidenceFrom(checks);
  // The match the Settler re-reads: the amount sentence goes once the widened tolerance passes it (one sentence per check that is not a pass).
  const match: LineMatch = { ...m, checks, confidence, reasons: widenedAmount ? m.reasons.filter((r) => !r.startsWith("Amount:")) : m.reasons };
  // An over-cap anomaly no longer blocks once the amount is within the widened tolerance.
  const blocking = anomalies.filter((a) => !(a.kind === "over_cap" && checks.amount === "pass"));
  const resolved = checks.plan === "pass" && checks.evidence === "pass" && checks.erp === "pass" && checks.amount === "pass" && blocking.length === 0;
  if (resolved) {
    if (reasons.length === 0) reasons.push("Every check passes without re-keying or a wider tolerance.");
    return { ...base, outcome: "done", resolution, promotionLineIds: alternates, confidence, match, anomalies: blocking, reasons, escalatedTo: null };
  }
  return { ...base, outcome: "escalated", resolution: null, promotionLineIds: [], confidence, match, anomalies: blocking, reasons: [...m.reasons, ...anomalies.map((a) => a.message)], escalatedTo: AGENTS.exception_worker.escalatesTo };
}

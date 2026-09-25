// Straight-Through Settler (G3, Rules): settles a matched line only when every policy condition holds.
import { AGENTS, type AgentPolicy, type Id } from "@/domain/types";
import type { Anomaly } from "../anomalies";
import { n } from "../common";
import type { LineMatch } from "../matching";
import { POLICY_DEFAULTS, policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface SettlerInput {
  match: LineMatch;
  anomalies: readonly Anomaly[];
  /** claimed − accepted − disputed − recovered − written off. */
  undecidedAmount: number;
  policy: AgentPolicy;
}

export interface SettlerDecision extends DecisionBase {
  claimLineId: Id;
  action: "settle" | "escalate" | "skip";
  /** What to settle (the undecided amount) when action is "settle", else 0. */
  amount: number;
  confidence: number;
}

/** Acts alone when confidence ≥ threshold AND the evidence gate passed AND amount ≤ value limit AND the plan authorises it AND no anomaly. */
export function settleOrEscalate(i: SettlerInput): SettlerDecision {
  const minConfidence = policyValue(i.policy, "minConfidence", POLICY_DEFAULTS.straight_through_settler.minConfidence);
  const valueLimit = policyValue(i.policy, "valueLimit", POLICY_DEFAULTS.straight_through_settler.valueLimit);
  const policyApplied = { minConfidence, valueLimit, evidenceGate: true };
  const base = { claimLineId: i.match.claimLineId, confidence: i.match.confidence, policyApplied };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "skip", amount: 0, reasons: [SWITCHED_OFF], escalatedTo: null };
  if (i.undecidedAmount <= 0) return { ...base, outcome: "skipped", action: "skip", amount: 0, reasons: ["Nothing on this line is left to decide."], escalatedTo: null };
  const reasons: string[] = [];
  if (i.match.confidence < minConfidence) reasons.push(`Confidence ${i.match.confidence.toFixed(2)} is below ${minConfidence.toFixed(2)}.`);
  if (!i.match.gate.passed) reasons.push(i.match.gate.heldAmount > 0 ? `The evidence gate holds AED ${n(i.match.gate.heldAmount)}.` : "The evidence gate has not passed.");
  if (i.undecidedAmount > valueLimit) reasons.push(`AED ${n(i.undecidedAmount)} is above the AED ${n(valueLimit)} limit.`);
  if (i.match.checks.plan !== "pass") reasons.push("The plan check did not pass.");
  if (i.match.checks.amount !== "pass") reasons.push("The claimed amount is outside tolerance.");
  for (const a of i.anomalies) reasons.push(a.message);
  if (reasons.length > 0) return { ...base, outcome: "escalated", action: "escalate", amount: 0, reasons, escalatedTo: AGENTS.straight_through_settler.escalatesTo };
  return { ...base, outcome: "done", action: "settle", amount: i.undecidedAmount, reasons: [`Confidence ${i.match.confidence.toFixed(2)}, evidence complete, AED ${n(i.undecidedAmount)} within the AED ${n(valueLimit)} limit.`], escalatedTo: null };
}

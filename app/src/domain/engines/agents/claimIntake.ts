// Claim Intake (G1, rules half): the model reads the document; this rule decides whether the agent may create the
// claim alone. Acts alone when extraction confidence ≥ policy, the promotion is identified and the totals agree.
import { AGENTS, type AgentPolicy, type Id } from "@/domain/types";
import { n, round, sum } from "../common";
import { POLICY_DEFAULTS, policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface IntakeInput {
  /** Extraction confidence reported by the reader; null for manual entry. */
  intakeConfidence: number | null;
  promotionId: Id | null;
  /** The total printed on the document. */
  documentTotal: number;
  lineAmounts: readonly number[];
  policy: AgentPolicy;
}

export interface IntakeDecision extends DecisionBase {
  action: "create" | "escalate" | "skip";
  /** Σ line amounts − document total (0 when they agree). */
  totalsDifference: number;
  /** The reader's extraction confidence the decision used (the Agent Run's confidence); null for manual entry. */
  confidence: number | null;
}

export function claimIntakeDecision(i: IntakeInput): IntakeDecision {
  const min = policyValue(i.policy, "minExtractionConfidence", POLICY_DEFAULTS.claim_intake.minExtractionConfidence);
  const totalsDifference = round(sum(i.lineAmounts) - i.documentTotal, 2);
  const base = { totalsDifference, confidence: i.intakeConfidence, policyApplied: { minExtractionConfidence: min } };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "skip", reasons: [SWITCHED_OFF], escalatedTo: null };
  const reasons: string[] = [];
  if (i.intakeConfidence !== null && i.intakeConfidence < min) reasons.push(`Extraction confidence ${i.intakeConfidence.toFixed(2)} is below ${min.toFixed(2)}.`);
  if (i.promotionId === null) reasons.push("No promotion could be identified from the reference and period.");
  if (totalsDifference !== 0) reasons.push(`The lines add up to AED ${n(sum(i.lineAmounts))}; the document says AED ${n(i.documentTotal)}.`);
  if (reasons.length > 0) return { ...base, outcome: "escalated", action: "escalate", reasons, escalatedTo: AGENTS.claim_intake.escalatesTo };
  return { ...base, outcome: "done", action: "create", reasons: [`Read ${i.lineAmounts.length} ${i.lineAmounts.length === 1 ? "line" : "lines"}; the totals agree.`], escalatedTo: null };
}

// Straight-Through Settler (G3, Rules): clears a matched line for posting only when every policy condition holds (D55:
// the line decision of record; it never settles or posts, D29).
import { AGENTS, type AgentPolicy, type ClaimLine, type Id, type RecordRef, type World } from "@/domain/types";
import type { Anomaly } from "../anomalies";
import { n } from "../common";
import type { LineMatch } from "../matching";
import { settlesMoney } from "../postingRound";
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

/**
 * Undo of the Settler's clearing (D55, undo kind reopen_line): the lines it cleared go back to undecided, while nothing
 * downstream has used them. Target a claim line (a live run) or a claim (a seeded overnight run over several lines).
 * Refused once a person decided the line since, the deduction is linked to an activity's finance review or closed, or a
 * live posting round settles the line (a set reversed before posting settles nothing, D67). Pure: the services and the
 * agent console read the same answer.
 */
export function settlerReopen(
  w: Pick<World, "claims" | "claimLines" | "settlements">,
  target: RecordRef
): { lineIds: Id[] } | { refused: string } {
  const claimId = target.kind === "claimLine" ? w.claimLines.find((l) => l.id === target.id)?.claimId : target.kind === "claim" ? target.id : undefined;
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined) return { refused: `${target.id} was not found.` };
  if (claim.status === "void") return { refused: `${claim.id} is void.` };
  const bySettler = (l: ClaimLine) => l.match?.decidedBy?.kind === "agent" && l.match.decidedBy.agent === "straight_through_settler" && l.acceptedAmount > 0;
  const lines = w.claimLines.filter((l) => (target.kind === "claimLine" ? l.id === target.id : l.claimId === claim.id));
  const cleared = lines.filter(bySettler);
  if (cleared.length === 0) return { refused: target.kind === "claimLine" ? `${target.id} is not the Settler's decision (anymore); decide it on the record.` : `No line of ${claim.id} is still the Settler's decision.` };
  if ((claim.deduction?.linkedActivityIds.length ?? 0) > 0) return { refused: `${claim.id} is linked to finance review; decide its lines there.` };
  if (claim.deduction !== undefined && claim.deduction.stageCode !== "DED.MATCH" && claim.deduction.stageCode !== "DED.INTAKE") return { refused: `${claim.id} is closed.` };
  const ids = new Set(cleared.map((l) => l.id));
  if (w.settlements.some((s) => settlesMoney(s) && s.allocations.some((a) => ids.has(a.lineId)))) return { refused: "Already in a posting round; a send-back from posting approval reverses it." };
  return { lineIds: cleared.map((l) => l.id) };
}

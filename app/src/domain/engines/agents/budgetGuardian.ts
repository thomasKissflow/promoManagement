// Budget Guardian (G6, rules half): warns at ≥ warn share, holds new drafts above the hold share, and proposes a
// reallocation from an unspent, low-evidence line. The explanation is AI; the decision and the numbers are here.
import type { AgentPolicy, Id, World } from "@/domain/types";
import { round } from "../common";
import { isCommitting, type EnvelopePosition } from "../envelope";
import { learnReturns, type ForecastWorld } from "../forecast";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface ReallocationCandidate {
  lineId: Id;
  promotionId: Id;
  partnerId: Id;
  mechanicId: Id;
  spend: number;
  /** The mechanic's return for that brand owner × partner; null = never measured there (unproven). */
  casesPerThousand: number | null;
}

export interface GuardianDecision extends DecisionBase {
  envelopeId: Id;
  action: "none" | "warn" | "hold";
  utilisationWithPlan: number;
  proposal: { lineId: Id; promotionId: Id; amount: number; utilisationAfter: number } | null;
}

/** Utilisation after moving `amount` out of committed lines on the same envelope. */
export function reallocationEffect(position: EnvelopePosition, amount: number): { committedAfter: number; utilisationAfter: number } {
  const committedAfter = position.committedWithPreview - amount;
  return { committedAfter, utilisationAfter: position.cap > 0 ? round(committedAfter / position.cap, 4) : 0 };
}

/**
 * Unspent lines on the envelope's other committing promotions that have not started, at other retail partners than the
 * draft's (support is not taken from the same retailer). Ranked: unproven mechanics first, then the lowest measured
 * return, then the largest spend.
 */
export function reallocationCandidates(w: ForecastWorld & Pick<World, "claimLines">, draftId: Id, asOf: string): ReallocationCandidate[] {
  const draft = w.promotions.find((p) => p.id === draftId);
  if (draft === undefined) throw new Error(`promotion ${draftId} not found`);
  const claimed = new Set(w.claimLines.flatMap((l) => l.promotionLineIds));
  const out: ReallocationCandidate[] = [];
  for (const p of w.promotions.filter((x) => x.id !== draft.id && x.envelopeId === draft.envelopeId && isCommitting(x) && x.start > asOf && x.partnerId !== draft.partnerId)) {
    const returns = learnReturns(w, p.id, asOf);
    for (const l of w.promotionLines.filter((x) => x.promotionId === p.id && !claimed.has(x.id))) {
      const r = returns.find((x) => x.mechanicId === l.mechanicId);
      out.push({ lineId: l.id, promotionId: p.id, partnerId: p.partnerId, mechanicId: l.mechanicId, spend: l.plannedSpend, casesPerThousand: r !== undefined && r.source === "comparable" ? r.casesPerThousand : null });
    }
  }
  const rank = (c: ReallocationCandidate) => (c.casesPerThousand === null ? -1 : c.casesPerThousand);
  return out.sort((a, b) => rank(a) - rank(b) || b.spend - a.spend || a.lineId.localeCompare(b.lineId));
}

export function budgetGuardian(i: { position: EnvelopePosition; candidates: readonly ReallocationCandidate[]; policy: AgentPolicy; step?: number }): GuardianDecision {
  const warnPct = policyValue(i.policy, "warnPct", 0.9);
  const holdPct = policyValue(i.policy, "holdPct", 1);
  const maxLineCutShare = policyValue(i.policy, "maxLineCutShare", 0.6);
  const step = i.step ?? 10_000;
  const used = i.position.utilisationWithPreview;
  const base = { envelopeId: i.position.envelopeId, utilisationWithPlan: round(used, 4), policyApplied: { warnPct, holdPct, maxLineCutShare } };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "none", proposal: null, reasons: [SWITCHED_OFF], escalatedTo: null };
  if (used < warnPct) return { ...base, outcome: "skipped", action: "none", proposal: null, reasons: [`The envelope stays at ${Math.round(used * 100)}% of its cap.`], escalatedTo: null };
  const action = used > holdPct ? "hold" : "warn";
  const top = i.candidates[0];
  // Never more than maxLineCutShare of the line (the activity must stay executable) nor more than brings the envelope back
  // to the warn share; rounded to the nearest step and never above the line.
  const needed = i.position.committedWithPreview - warnPct * i.position.cap;
  const amount = top === undefined ? 0 : Math.min(top.spend, round(Math.min(top.spend * maxLineCutShare, needed) / step) * step);
  const proposal = top === undefined || amount <= 0 ? null : { lineId: top.lineId, promotionId: top.promotionId, amount, utilisationAfter: reallocationEffect(i.position, amount).utilisationAfter };
  const reasons = [action === "hold" ? `Held: this plan takes the envelope to ${Math.round(used * 100)}% of its cap.` : `This plan takes the envelope to ${Math.round(used * 100)}% of its cap.`];
  if (proposal !== null) reasons.push(`Moving AED ${proposal.amount.toLocaleString("en-US")} from ${proposal.lineId} brings it to ${Math.round(proposal.utilisationAfter * 1000) / 10}%.`);
  return { ...base, outcome: "escalated", action, proposal, reasons, escalatedTo: "finance" };
}

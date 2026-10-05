// Funds risk score (F2 rules half): the partner's request inflation, envelope headroom after the plan, dispute rate.
import type { Id, World } from "@/domain/types";
import { clamp, pct, round, sum } from "./common";
import { envelopeWithPlan, type EnvelopeThresholds, type EnvelopeWorld } from "./envelope";
import { hasApproval } from "./stagePredicates";

export type FundsRiskWorld = EnvelopeWorld & Pick<World, "supportEnvelopes" | "disputes">;

/** Stated weights (sum to 1) and the level at which each component saturates. */
export const FUNDS_RISK_WEIGHTS = { inflation: 0.4, headroom: 0.4, disputes: 0.2 } as const;
export const FUNDS_RISK_SCALE = { inflationMax: 0.5, headroomFrom: 0.8, headroomTo: 1, disputeRateMax: 0.1 } as const;

export type RiskBand = "low" | "medium" | "high";

/** Band floors on the 0–100 score: low below 34, medium from 34, high from 67. */
export const RISK_BANDS = { medium: 34, high: 67 } as const;

export interface FundsRiskInput {
  /** Σ requested ÷ Σ approved − 1 over the partner's decided promotions, e.g. 0.18. */
  requestInflation: number;
  /** Envelope utilisation with this plan, e.g. 0.9708. */
  utilisationAfter: number;
  /** Disputed value ÷ claimed value over the partner's claims. */
  disputeRate: number;
}

export interface FundsRisk {
  /** 0–100. */
  score: number;
  band: RiskBand;
  components: { inflation: number; headroom: number; disputes: number };
  /** Whole percents for the one-line explanation, inserted by code. */
  facts: { requestInflationPct: number; utilisationAfterPct: number; disputeRatePct: number };
}

export function riskBand(score: number): RiskBand {
  return score >= RISK_BANDS.high ? "high" : score >= RISK_BANDS.medium ? "medium" : "low";
}

export function fundsRiskScore(i: FundsRiskInput): FundsRisk {
  const s = FUNDS_RISK_SCALE;
  const components = {
    inflation: round(clamp(i.requestInflation / s.inflationMax, 0, 1), 4),
    headroom: round(clamp((i.utilisationAfter - s.headroomFrom) / (s.headroomTo - s.headroomFrom), 0, 1), 4),
    disputes: round(clamp(i.disputeRate / s.disputeRateMax, 0, 1), 4)
  };
  const score = Math.round(100 * (FUNDS_RISK_WEIGHTS.inflation * components.inflation + FUNDS_RISK_WEIGHTS.headroom * components.headroom + FUNDS_RISK_WEIGHTS.disputes * components.disputes));
  return { score, band: riskBand(score), components, facts: { requestInflationPct: pct(i.requestInflation), utilisationAfterPct: pct(i.utilisationAfter), disputeRatePct: pct(i.disputeRate) } };
}

/** Σ requested vs Σ approved over a partner's approved and closed promotions (the Act 7 "18% above approved"). */
export function requestHistory(w: Pick<World, "promotions">, partnerId: Id, excludeId?: Id): { requested: number; approved: number; ratio: number; promotionIds: Id[] } {
  const decided = w.promotions.filter((p) => p.partnerId === partnerId && p.id !== excludeId && hasApproval(p) && p.requestedSpend !== null);
  const requested = sum(decided.map((p) => p.requestedSpend ?? 0));
  const approved = sum(decided.map((p) => p.plannedSpend));
  return { requested, approved, ratio: approved > 0 ? requested / approved : 1, promotionIds: decided.map((p) => p.id) };
}

/** Line-level disputed value ÷ claimed value on the partner's live claims. */
export function disputeRate(w: Pick<World, "claims" | "claimLines" | "disputes">, partnerId: Id): { disputed: number; claimed: number; rate: number } {
  const claimIds = new Set(w.claims.filter((c) => c.partnerId === partnerId && c.status !== "void").map((c) => c.id));
  const claimed = sum(w.claimLines.filter((l) => claimIds.has(l.claimId)).map((l) => l.claimedAmount));
  const disputed = sum(w.disputes.filter((d) => d.claimId !== null && claimIds.has(d.claimId) && d.claimLineId !== null).map((d) => d.amount));
  return { disputed, claimed, rate: claimed > 0 ? disputed / claimed : 0 };
}

export function fundsRiskForPromotion(w: FundsRiskWorld, promotionId: Id, thresholds?: EnvelopeThresholds): FundsRisk {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const env = envelopeWithPlan(p, w.supportEnvelopes, w, thresholds);
  return fundsRiskScore({ requestInflation: requestHistory(w, p.partnerId, p.id).ratio - 1, utilisationAfter: env.utilisationWithPreview, disputeRate: disputeRate(w, p.partnerId).rate });
}

// The Retail Partner's view (Faisal, Palmgate): only their own records. The partner comes from the session scope
// (scopeFor in app/identity.ts); Phase 6 takes it from the Kissflow identity.
import { acceptableNow } from "../shared/terms.logic";
import type { Claim, Dispute, World } from "@/domain/types";
import { OPEN_DISPUTE, undecidedAmount } from "../claims/desk.logic";
import { DISPUTE_KEYS } from "../shared/disputeView.logic";
import { partnerWindows, type Countdown, type WindowPhase } from "../shared/readiness.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const RETAIL_KEYS = [...DISPUTE_KEYS, "tradeTerms", "storeReadiness", "creditNotes", "agentPolicies"] as const;
export type RetailSlice = Pick<World, (typeof RETAIL_KEYS)[number]>;


/** Raised disputes are still with the distributor; the partner sees a dispute once it is sent. */
export const visibleToPartner = (d: Dispute, partnerId: string) => d.partnerId === partnerId && d.status !== "raised";

export interface PartnerDispute {
  dispute: Dispute;
  subject: string;
  clock: SlaClock | null;
  awaitingReply: boolean;
}

export interface RetailDeskView {
  partnerName: string;
  disputes: PartnerDispute[];
  awaiting: PartnerDispute[];
  termsToAccept: Array<{ id: string; promotionName: string }>;
  /** Open readiness windows with stores still to confirm; the countdown and reminder are the Deadline Shepherd's (Rules). */
  readiness: Array<{ promotionId: string; promotionName: string; stores: number; countdown: Countdown; phase: WindowPhase }>;
  /** Settled = carried by posted rounds (posting sets Posted in the Simulated ERP); closed = the deduction is closed. */
  claims: Array<{ claim: Claim; settled: number; disputed: number; undecided: number; closed: boolean }>;
  settledTotal: number;
  /** Customer credit notes of the posted rounds carrying the partner's lines. */
  creditNotes: number;
}

export function partnerDisputes(w: RetailSlice, asOf: string, partnerId: string): PartnerDispute[] {
  return w.disputes
    .filter((d) => visibleToPartner(d, partnerId))
    .map((d) => ({ dispute: d, subject: w.claimLines.find((l) => l.id === d.claimLineId)?.description ?? d.claimLineId ?? "", clock: OPEN_DISPUTE.has(d.status) ? slaClock(d.slaDueAt, asOf) : null, awaitingReply: d.status === "with_retailer" }))
    .sort((a, b) => Number(b.awaitingReply) - Number(a.awaitingReply) || Number(OPEN_DISPUTE.has(b.dispute.status)) - Number(OPEN_DISPUTE.has(a.dispute.status)) || a.dispute.slaDueAt.localeCompare(b.dispute.slaDueAt));
}

export function retailDeskView(w: RetailSlice, asOf: string, partnerId: string): RetailDeskView {
  const disputes = partnerDisputes(w, asOf, partnerId);
  const promos = w.promotions.filter((p) => p.partnerId === partnerId);
  const name = (id: string) => promos.find((p) => p.id === id)?.name ?? id;
  const claims = w.claims.filter((c) => c.partnerId === partnerId && c.status !== "void").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const lineClaim = new Map(w.claimLines.filter((l) => claims.some((c) => c.id === l.claimId)).map((l) => [l.id, l.claimId] as const));
  // Posted rounds carrying the partner's lines (rebase T3.4b): a set parked or reversed before posting credits nothing.
  const posted = w.settlements.filter((s) => s.postingSet?.parkStatus === "posted" && s.allocations.some((a) => lineClaim.has(a.lineId)));
  const postedOn = (claimId: string) => posted.reduce((a, s) => a + s.allocations.filter((x) => lineClaim.get(x.lineId) === claimId).reduce((b, x) => b + x.amount, 0), 0);
  return {
    partnerName: w.retailPartners.find((p) => p.id === partnerId)?.name ?? partnerId,
    disputes,
    awaiting: disputes.filter((d) => d.awaitingReply),
    // Offered only where the customer can accept now: the activity at Customer acceptance (regress-01, D115).
    termsToAccept: w.tradeTerms
      .filter((t) => t.partnerId === partnerId && acceptableNow(promos.find((p) => p.id === t.promotionId) ?? { tradeActivity: undefined }, t))
      .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))
      .map((t) => ({ id: t.id, promotionName: name(t.promotionId) })),
    readiness: partnerWindows(w, partnerId, asOf)
      .filter((x) => x.open && x.unconfirmed > 0)
      .map((x) => ({ promotionId: x.promotionId, promotionName: x.promotionName, stores: x.unconfirmed, countdown: x.countdown, phase: x.phase })),
    claims: claims.slice(0, 6).map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return { claim: c, settled: postedOn(c.id), disputed: lines.reduce((a, l) => a + l.disputedAmount, 0), undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0), closed: c.deduction === undefined ? c.status === "closed" : c.deduction.stageCode === "DED.DONE" };
    }),
    settledTotal: posted.reduce((a, s) => a + s.allocations.filter((x) => lineClaim.has(x.lineId)).reduce((b, x) => b + x.amount, 0), 0),
    creditNotes: posted.length
  };
}

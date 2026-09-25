// The Retail Partner's view (Faisal, Palmgate): only their own records. The partner comes from the session scope
// (scopeFor in app/identity.ts); Phase 6 takes it from the Kissflow identity.
import type { Claim, Dispute, World } from "@/domain/types";
import { OPEN_DISPUTE, undecidedAmount } from "../claims/desk.logic";
import { DISPUTE_KEYS } from "../shared/disputeView.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const RETAIL_KEYS = [...DISPUTE_KEYS, "tradeTerms", "storeReadiness", "creditNotes"] as const;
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
  readiness: Array<{ promotionId: string; promotionName: string; stores: number; clock: SlaClock }>;
  claims: Array<{ claim: Claim; settled: number; disputed: number; undecided: number }>;
  settledTotal: number;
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
  const readinessBy = new Map<string, { stores: number; confirmBy: string }>();
  for (const r of w.storeReadiness.filter((x) => promos.some((p) => p.id === x.promotionId) && x.confirmedQty === null && x.confirmBy > asOf)) {
    const cur = readinessBy.get(r.promotionId);
    readinessBy.set(r.promotionId, { stores: (cur?.stores ?? 0) + 1, confirmBy: cur === undefined || r.confirmBy < cur.confirmBy ? r.confirmBy : cur.confirmBy });
  }
  const claims = w.claims.filter((c) => c.partnerId === partnerId && c.status !== "void").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const live = w.settlements.filter((s) => s.status !== "reversed" && claims.some((c) => c.id === s.claimId));
  return {
    partnerName: w.retailPartners.find((p) => p.id === partnerId)?.name ?? partnerId,
    disputes,
    awaiting: disputes.filter((d) => d.awaitingReply),
    termsToAccept: w.tradeTerms.filter((t) => t.partnerId === partnerId && t.status === "sent").map((t) => ({ id: t.id, promotionName: name(t.promotionId) })),
    readiness: [...readinessBy.entries()].map(([promotionId, r]) => ({ promotionId, promotionName: name(promotionId), stores: r.stores, clock: slaClock(r.confirmBy, asOf) })),
    claims: claims.slice(0, 6).map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return { claim: c, settled: live.filter((s) => s.claimId === c.id).reduce((a, s) => a + s.amount, 0), disputed: lines.reduce((a, l) => a + l.disputedAmount, 0), undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0) };
    }),
    settledTotal: live.reduce((a, s) => a + s.amount, 0),
    creditNotes: w.creditNotes.filter((cn) => cn.partnerId === partnerId && cn.status === "issued").length
  };
}

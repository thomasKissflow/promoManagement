// One dispute as both sides see it (the analyst's record and the retail partner's response): the thread, any
// photos attached to it, and the evidence gate on the disputed line recomputed now by the 2C engines.
import { capturedInWindow, matchClaimLine, type EvidenceGateResult } from "@/domain/engines";
import type { Claim, ClaimLine, ClaimPack, Dispute, Evidence, Promotion, World } from "@/domain/types";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { actorName } from "./people";
import { slaClock, type SlaClock } from "./sla";

export const DISPUTE_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "disputes",
  "stores", "storeVisits", "retailPartners", "principals", "people", "claimPacks"
] as const;
export type DisputeSlice = Pick<World, (typeof DISPUTE_KEYS)[number]>;

export interface ThreadEntry {
  at: string;
  actorName: string;
  side: "distributor" | "external" | "agent";
  body: string;
  evidence: Evidence | null;
  storeName: string | null;
  /** Rules: whether an attached photo was taken inside the promotion window. */
  inWindow: boolean | null;
}

export interface DisputedStore {
  storeId: string;
  name: string;
  /** Proven now by a verified photo (after any confirmed counter-evidence). */
  verifiedNow: boolean;
  missedOn: string | null;
  /** The partner's own photo for the store, if one is attached. */
  counterPhoto: Evidence | null;
}

export interface DisputeView {
  dispute: Dispute;
  party: string;
  open: boolean;
  clock: SlaClock | null;
  claim: Claim | null;
  line: ClaimLine | null;
  pack: ClaimPack | null;
  promotion: Promotion | null;
  /** The distributor's letter: the first message when the distributor raised it. */
  letter: string | null;
  thread: ThreadEntry[];
  gate: EvidenceGateResult | null;
  stores: DisputedStore[];
  duplicateOf: { lineId: string; claimId: string; retailerRef: string; settlementId: string | null } | null;
  /** The promoted range on the gondola end (every SKU of the promotion's brand): what the photo check looks for. */
  range: string[];
}

export function disputeView(w: DisputeSlice, id: string, asOf: string): DisputeView | null {
  const d = w.disputes.find((x) => x.id === id);
  if (d === undefined) return null;
  const line = w.claimLines.find((l) => l.id === d.claimLineId) ?? null;
  const claim = w.claims.find((c) => c.id === (d.claimId ?? line?.claimId)) ?? null;
  const pack = w.claimPacks.find((p) => p.id === d.claimPackId) ?? null;
  const promotion = w.promotions.find((p) => p.id === (line?.promotionId ?? pack?.promotionIds[0])) ?? null;
  const side = (m: Dispute["thread"][number]): ThreadEntry["side"] => (m.actor.kind === "agent" ? "agent" : w.people.find((p) => p.id === (m.actor as { personId: string }).personId)?.orgKind === "distributor" ? "distributor" : "external");
  const thread = d.thread.map((m) => {
    const ev = w.evidence.find((e) => e.id === m.evidenceId) ?? null;
    return { at: m.at, actorName: actorName(w.people, m.actor), side: side(m), body: m.body, evidence: ev, storeName: ev === null ? null : (w.stores.find((s) => s.id === ev.storeId)?.name ?? ev.storeId), inWindow: ev === null || promotion === null ? null : capturedInWindow(ev.capturedAt, promotion) };
  });
  const match = line === null ? null : matchClaimLine(w, line.id);
  const verified = new Set(match?.gate.verifiedStoreIds ?? []);
  const counter = thread.filter((t) => t.side === "external" && t.evidence !== null).map((t) => t.evidence as Evidence);
  const stores = d.storeIds.map((storeId) => {
    const visit = w.storeVisits.filter((v) => v.promotionId === promotion?.id && v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0];
    return { storeId, name: w.stores.find((s) => s.id === storeId)?.name ?? storeId, verifiedNow: verified.has(storeId), missedOn: visit?.status === "missed" ? visit.scheduledFor : null, counterPhoto: counter.find((e) => e.storeId === storeId) ?? null };
  });
  const dupLine = match === null || match.duplicateOfLineId === null ? null : (w.claimLines.find((l) => l.id === match.duplicateOfLineId) ?? null);
  const party = d.partnerId !== null ? (w.retailPartners.find((p) => p.id === d.partnerId)?.name ?? d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner");
  return {
    dispute: d,
    party,
    open: OPEN_DISPUTE.has(d.status),
    clock: OPEN_DISPUTE.has(d.status) ? slaClock(d.slaDueAt, asOf) : null,
    claim,
    line,
    pack,
    promotion,
    letter: thread[0]?.side === "distributor" ? thread[0].body : null,
    thread,
    gate: match?.gate ?? null,
    stores,
    duplicateOf:
      dupLine === null
        ? null
        : { lineId: dupLine.id, claimId: dupLine.claimId, retailerRef: dupLine.retailerRef, settlementId: w.settlements.find((s) => s.status !== "reversed" && s.allocations.some((a) => a.lineId === dupLine.id))?.id ?? null },
    range: promotion === null ? [] : w.skus.filter((s) => s.brandId === promotion.brandId).map((s) => s.name)
  };
}

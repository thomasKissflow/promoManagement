// The claim pack to a brand owner (Act 4): its live figure, spend by mechanic and evidence from the 2C claim-pack
// engine; sell-out uplift from the uplift engine; the Principal Reporter's narrative as a stored record.
import { capturedInWindow, claimPackFigures, isPhotoMechanic, isVerified, reviewablePromotionIds, upliftReview, type ClaimPackFigures } from "@/domain/engines";
import type { AiOutput, ClaimPack, Dispute, Evidence, PaymentConfirmation, Promotion, World } from "@/domain/types";
import type { SummaryScope } from "@/services/contracts";
import { OPEN_DISPUTE } from "../claims/desk.logic";

export const PACK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "categories", "settlements",
  "claimPacks", "paymentConfirmations", "principals", "aiOutputs", "stores", "people", "disputes", "agentPolicies", "agentRuns"
] as const;
export type PackSlice = Pick<World, (typeof PACK_KEYS)[number]>;

export const PACK_STATUS_LABEL: Record<ClaimPack["status"], string> = { draft: "Draft", submitted: "Awaiting confirmation", confirmed: "Confirmed", disputed: "Disputed", paid: "Paid", withdrawn: "Withdrawn" };

/**
 * A pack still in play (2B services, "one live claim pack per promotion"): a promotion sits in at most one draft,
 * submitted or disputed pack, and a second draft for it is refused. A disputed pack stays live until its dispute is
 * settled (it then returns to submitted).
 */
export const LIVE_PACK_STATUSES: ReadonlySet<ClaimPack["status"]> = new Set<ClaimPack["status"]>(["draft", "submitted", "disputed"]);

/** The promotion's one live pack, or null. */
export function livePackFor(w: Pick<World, "claimPacks">, promotionId: string): ClaimPack | null {
  return w.claimPacks.find((p) => LIVE_PACK_STATUSES.has(p.status) && p.promotionIds.includes(promotionId)) ?? null;
}

export interface PackView {
  pack: ClaimPack;
  principalName: string;
  promotions: Promotion[];
  /** Computed now by the claim-pack engine; fixed on the pack at submission. */
  live: ClaimPackFigures;
  amount: number;
  amountIsLive: boolean;
  byMechanic: Array<{ mechanicId: string; name: string; amount: number }>;
  /** Stores proven by a verified photo on the pack's promotions, with the photos. */
  evidence: { verified: number; total: number; photos: Array<{ evidence: Evidence; storeName: string }> };
  uplift: Array<{ promotionId: string; name: string; upliftPct: number; netIncrementalUnits: number; baselineUnits: number }>;
  narrative: AiOutput | null;
  payment: PaymentConfirmation | null;
  /** Open disputes on the pack's promotions' claim lines: the pack amount only counts settled lines. */
  openLineDisputes: Dispute[];
  packDisputes: Dispute[];
  submit: { allowed: boolean; reason: string | null };
  minCoverage: number;
  /** The dispute policy's reply window, for a brand owner who disputes part of the pack. */
  slaDays: number;
}

export function packView(w: PackSlice, id: string, asOf: string): PackView | null {
  const pack = w.claimPacks.find((p) => p.id === id);
  if (pack === undefined) return null;
  const minCoverage = w.agentPolicies.find((p) => p.agent === "principal_reporter")?.values.minEvidenceCoverage ?? 0.9;
  const live = claimPackFigures(w, id, minCoverage);
  const promotions = w.promotions.filter((p) => pack.promotionIds.includes(p.id));
  // Verified = the gate's rule: a photo that passes every check, inside the promotion window (2C evidenceGate.verifiedStoreIds).
  const verified = promotions.flatMap((p) => w.evidence.filter((e) => e.promotionId === p.id && capturedInWindow(e.capturedAt, p) && isVerified(e)));
  const provenStores = new Set(verified.map((e) => `${e.promotionId}|${e.storeId}`));
  const photoMechanicIds = new Set(w.mechanics.filter(isPhotoMechanic).map((m) => m.id));
  const photoScope = promotions.flatMap((p) => [...new Set(w.promotionLines.filter((l) => l.promotionId === p.id && l.storeId !== null && photoMechanicIds.has(l.mechanicId)).map((l) => `${p.id}|${l.storeId}`))]);
  const reviewable = new Set(reviewablePromotionIds(w, asOf));
  const lineIds = new Set(w.claimLines.filter((l) => l.promotionId !== null && pack.promotionIds.includes(l.promotionId)).map((l) => l.id));
  const draft = pack.status === "draft";
  const reason = !draft ? null : live.amount <= 0 ? "Nothing is settled on these promotions yet." : !live.meetsCoveragePolicy ? `Evidence covers ${Math.round(live.evidenceCoverage * 100)}% of the settled spend; the policy needs ${Math.round(minCoverage * 100)}%.` : null;
  return {
    pack,
    principalName: w.principals.find((p) => p.id === pack.principalId)?.name ?? pack.principalId,
    promotions,
    live,
    amount: pack.amount ?? live.amount,
    amountIsLive: pack.amount === null,
    byMechanic: live.byMechanic.map((m) => ({ ...m, name: w.mechanics.find((x) => x.id === m.mechanicId)?.name ?? m.mechanicId })),
    evidence: {
      verified: photoScope.filter((k) => provenStores.has(k)).length,
      total: photoScope.length,
      photos: verified.sort((a, b) => a.storeId.localeCompare(b.storeId)).map((e) => ({ evidence: e, storeName: w.stores.find((s) => s.id === e.storeId)?.name ?? e.storeId }))
    },
    uplift: promotions.filter((p) => reviewable.has(p.id)).map((p) => {
      const r = upliftReview(w, p.id);
      return { promotionId: p.id, name: p.name, upliftPct: r.upliftPct, netIncrementalUnits: r.netIncrementalUnits, baselineUnits: r.baselineUnits };
    }),
    narrative: w.aiOutputs.find((o) => o.id === pack.narrativeId) ?? null,
    payment: w.paymentConfirmations.find((p) => p.claimPackId === id) ?? null,
    openLineDisputes: w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)),
    packDisputes: w.disputes.filter((d) => d.claimPackId === id),
    submit: { allowed: draft && reason === null, reason },
    minCoverage,
    slaDays: w.policies[0]?.disputeSlaDays ?? 10
  };
}

export interface PackRow {
  pack: ClaimPack;
  principalName: string;
  promotionNames: string[];
  amount: number;
  amountIsLive: boolean;
  evidenceCoverage: number;
}

/** A brand owner sees only their own packs, and never a draft or a withdrawn one. */
export const visibleToPrincipal = (p: ClaimPack, principalId: string) => p.principalId === principalId && p.status !== "draft" && p.status !== "withdrawn";

/** Packs for a list, in the session scope: every pack for the Claims Analyst; a brand owner's own, never drafts. */
export function packRows(w: PackSlice, scope: SummaryScope): PackRow[] {
  const order: Record<ClaimPack["status"], number> = { submitted: 0, disputed: 1, draft: 2, confirmed: 3, paid: 4, withdrawn: 5 };
  return w.claimPacks
    .filter((p) => scope.principalId === undefined || visibleToPrincipal(p, scope.principalId))
    .sort((a, b) => order[a.status] - order[b.status] || b.draftedAt.localeCompare(a.draftedAt))
    .map((p) => {
      const f = claimPackFigures(w, p.id);
      return { pack: p, principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId, promotionNames: w.promotions.filter((x) => p.promotionIds.includes(x.id)).map((x) => x.name), amount: p.amount ?? f.amount, amountIsLive: p.amount === null, evidenceCoverage: f.evidenceCoverage };
    });
}

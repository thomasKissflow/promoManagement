// Pure read model behind WorldSummary. Any Services implementation can compute it from a World.
import { COLLECTION_KEYS, PROMOTION_STATUSES, type ClaimLine, type CollectionKey, type PromotionStage, type PromotionStatus, type World } from "@/domain/types";
import { PROMOTION_STAGES } from "@/ui/signature/geometry";
import type { SummaryScope, WorldSummary } from "./contracts";

const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);

export function undecidedAmount(l: ClaimLine): number {
  return l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;
}

export function summarize(w: World, nowIso: string, scope: SummaryScope = {}): WorldSummary {
  const now = Date.parse(nowIso);
  const scoped = scope.principalId !== undefined || scope.partnerId !== undefined;
  const okParty = (principalId: string | null, partnerId: string | null) =>
    (scope.principalId === undefined || principalId === scope.principalId) && (scope.partnerId === undefined || partnerId === scope.partnerId);

  const promotions = w.promotions.filter((p) => okParty(p.principalId, p.partnerId));
  const promoIds = new Set(promotions.map((p) => p.id));
  const claims = w.claims.filter((c) => okParty(c.principalId, c.partnerId));
  const claimIds = new Set(claims.map((c) => c.id));
  const lines = w.claimLines.filter((l) => claimIds.has(l.claimId));
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const disputes = w.disputes.filter((d) => (d.claimId !== null ? claimIds.has(d.claimId) : okParty(d.principalId, d.partnerId)));
  const openDisputes = disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const today = nowIso.slice(0, 10);
  const recentRuns = scoped ? [] : w.agentRuns.filter((r) => Date.parse(r.at) <= now && Date.parse(r.at) > now - 86_400_000);

  const byStage = Object.fromEntries([...PROMOTION_STAGES.map((s) => s.key), "closed"].map((k) => [k, 0])) as Record<PromotionStage, number>;
  const byStatus = Object.fromEntries(PROMOTION_STATUSES.map((k) => [k, 0])) as Record<PromotionStatus, number>;
  for (const p of promotions) {
    byStage[p.stage] += 1;
    byStatus[p.status] += 1;
  }

  return {
    nowIso,
    counts: Object.fromEntries(COLLECTION_KEYS.map((k) => [k, w[k].length])) as Record<CollectionKey, number>,
    promotionsByStage: byStage,
    promotionsByStatus: byStatus,
    openClaims: claims.filter((c) => c.status === "open").length,
    claimLinesAwaitingDecision: lines.filter((l) => undecidedAmount(l) > 0).length,
    exceptions: w.matchResults.filter((m) => m.agentDecision === "escalated" && (lineById.get(m.claimLineId) ?? null) !== null && undecidedAmount(lineById.get(m.claimLineId) as ClaimLine) > 0).length,
    openDisputes: openDisputes.length,
    disputesPastSla: openDisputes.filter((d) => Date.parse(d.slaDueAt) < now).length,
    settlementsQueuedForErp: w.settlements.filter((s) => claimIds.has(s.claimId) && s.status === "approved" && s.erpPosting === "queued").length,
    claimPacksDraft: w.claimPacks.filter((p) => okParty(p.principalId, null) && !scope.partnerId && p.status === "draft").length,
    claimPacksAwaitingPrincipal: w.claimPacks.filter((p) => okParty(p.principalId, null) && !scope.partnerId && p.status === "submitted").length,
    termsAwaitingPartner: w.tradeTerms.filter((t) => promoIds.has(t.promotionId) && t.status === "sent").length,
    readinessAwaitingPartner: w.storeReadiness.filter((r) => promoIds.has(r.promotionId) && r.confirmedQty === null && Date.parse(r.confirmBy) > now).length,
    visitsToday: w.storeVisits.filter((v) => promoIds.has(v.promotionId) && v.status === "scheduled" && v.scheduledFor.startsWith(today)).length,
    envelopeRequestsPending: w.envelopeRequests.filter((r) => okParty(r.principalId, null) && !scope.partnerId && r.status === "pending").length,
    agentRunsLast24h: recentRuns.length,
    escalationsLast24h: recentRuns.filter((r) => r.outcome === "escalated").length
  };
}

// Pure read model behind WorldSummary. Any Services implementation can compute it from a World.
import { isOnSpine, isTradeActivity, planStanding, type PlanStanding } from "@/domain/engines";
import { COLLECTION_KEYS, SPINE_STAGES, type ClaimLine, type CollectionKey, type MatchResult, type SpineStage, type World } from "@/domain/types";
import type { SummaryScope, WorldSummary } from "./contracts";

const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);

export function undecidedAmount(l: ClaimLine): number {
  return l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;
}

/** Each claim line's most recent match result (a later record wins a tie on matchedAt). */
export function latestMatchByLine(results: readonly MatchResult[]): Map<string, MatchResult> {
  const latest = new Map<string, MatchResult>();
  for (const m of results) {
    const seen = latest.get(m.claimLineId);
    if (seen === undefined || m.matchedAt >= seen.matchedAt) latest.set(m.claimLineId, m);
  }
  return latest;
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
  // Void claims, and deductions in the Phase 4 claim loop (decided by the claim, D131), wait on no line decision.
  const voidClaimIds = new Set(claims.filter((c) => c.status === "void" || c.deduction?.claimRoute != null).map((c) => c.id));
  // Lines still waiting on someone: not fully decided, and not on a void claim.
  const awaiting = lines.filter((l) => !voidClaimIds.has(l.claimId) && undecidedAmount(l) > 0);
  const awaitingIds = new Set(awaiting.map((l) => l.id));
  const disputes = w.disputes.filter((d) => (d.claimId !== null ? claimIds.has(d.claimId) : okParty(d.principalId, d.partnerId)));
  const openDisputes = disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const today = nowIso.slice(0, 10);
  const recentRuns = scoped ? [] : w.agentRuns.filter((r) => Date.parse(r.at) <= now && Date.parse(r.at) > now - 86_400_000);

  // By spine stage (PG Stage Map) and by standing, from the stage code (D62/D95). A cancelled activity or a retired legacy
  // row is at no stage of the spine (2B final review, M6).
  const byStage = Object.fromEntries(SPINE_STAGES.map((s) => [s.key, 0])) as Record<SpineStage, number>;
  const byStatus: Record<PlanStanding, number> = { draft: 0, sent_back: 0, pending_funds: 0, pending_authority: 0, approved: 0, closed: 0, cancelled: 0, retired: 0 };
  for (const p of promotions) {
    if (isOnSpine(p) && isTradeActivity(p)) {
      const spine = w.stageMap.find((r) => r.stageCode === p.tradeActivity.stageCode)?.spineStage;
      if (spine !== undefined) byStage[spine] += 1;
    }
    byStatus[planStanding(p)] += 1;
  }

  return {
    nowIso,
    counts: Object.fromEntries(COLLECTION_KEYS.map((k) => [k, w[k].length])) as Record<CollectionKey, number>,
    promotionsByStage: byStage,
    promotionsByStatus: byStatus,
    openClaims: claims.filter((c) => c.status === "open" && c.deduction?.claimRoute == null).length,
    claimLinesAwaitingDecision: awaiting.length,
    exceptions: [...latestMatchByLine(w.matchResults).values()].filter((m) => m.agentDecision === "escalated" && awaitingIds.has(m.claimLineId)).length,
    openDisputes: openDisputes.length,
    disputesPastSla: openDisputes.filter((d) => Date.parse(d.slaDueAt) < now).length,
    settlementsQueuedForErp: w.settlements.filter((s) => s.claimId !== null && claimIds.has(s.claimId) && s.postingSet === undefined && s.status === "approved" && s.erpPosting === "queued").length,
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

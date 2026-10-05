// Promotion 360: one promotion's whole record. Envelope position, execution status, evidence, the two-sided
// ledger and the uplift review are computed by the 2C engines now; approvals, terms, the review verdict and the
// activity log are stored records.
import { capturedInWindow, envelopeWithPlan, executionStatus, isVerified, readinessPosition, reviewablePromotionIds, upliftReview, type EnvelopePosition, type ExecutionStatus, type ReadinessPosition, type UpliftReview } from "@/domain/engines";
import type { ActivityEntry, AiOutput, ApprovalEntry, Claim, ClaimPack, Evidence, Promotion, PromotionLine, Scorecard, StageKey, StoreReadiness, TradeTerms, World } from "@/domain/types";
import type { StageFlag } from "@/ui/signature/geometry";
import { formatAed } from "@/lib/format";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { livePackFor } from "../packs/claimPack.logic";
import { personName } from "../shared/people";

export const PROMOTION_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "stores", "supportEnvelopes", "claims", "claimLines", "settlements", "evidence", "storeVisits",
  "storeReadiness", "tradeTerms", "people", "retailPartners", "principals", "brands", "claimPacks", "paymentConfirmations", "disputes", "activity", "aiOutputs",
  "scorecards", "sellOut", "agentPolicies", "stageMap"
] as const;
export type PromotionSlice = Pick<World, (typeof PROMOTION_KEYS)[number]>;

export type TabKey = "plan" | "budget" | "approvals" | "terms" | "readiness" | "execution" | "claims" | "review" | "activity";

export interface Ledger {
  retailer: { deducted: number; disputed: number; recovered: number; writtenOff: number; settled: number };
  principal: { claimed: number; confirmed: number; paid: number };
}

/**
 * The decision notes of a promotion. A trade activity's level decisions come from its approvers of record; the legacy
 * authority entries (written by the pre-rebase process, with the legacy approver) are left out so the names agree with
 * the route on the spine (review finding 12).
 */
function decisionsOfRecord(w: Pick<World, "people" | "stageMap">, p: Promotion): Promotion360View["approvals"] {
  const funds = p.approvals.filter((a) => p.tradeActivity === undefined || a.step === "funds");
  const legacy = funds.map((a) => ({ label: a.step === "funds" ? "Funds step" : "Authority step", decision: a.decision, byName: personName(w.people, a.byId), at: a.at, note: a.note }));
  if (p.tradeActivity === undefined) return legacy;
  const levels = p.tradeActivity.levels
    .filter((l) => l.approvedById !== null && l.approvedAt !== null)
    .map((l) => ({
      label: `Level ${l.level} · ${w.stageMap.find((r) => r.process === "activity" && r.approvalLevel === l.level && r.overdueTwinOf === null)?.label ?? "approval"}`,
      decision: "approved" as const, byName: personName(w.people, l.approvedById as string), at: l.approvedAt as string, note: null
    }));
  return [...legacy, ...levels].sort((a, b) => a.at.localeCompare(b.at));
}

export interface Promotion360View {
  promotion: Promotion;
  partnerName: string;
  principalName: string;
  brandName: string;
  ownerName: string;
  envelopeName: string;
  stage: { current: StageKey; flags: Partial<Record<StageKey, { flag: StageFlag; note?: string }>> };
  lines: Array<{ line: PromotionLine; mechanicName: string; item: string }>;
  mix: Array<{ mechanicId: string; name: string; spend: number }>;
  budget: EnvelopePosition;
  /** Decisions of record. A trade activity shows funds review and its level decisions (the routing of record), not the legacy authority trail. */
  approvals: Array<Pick<ApprovalEntry, "decision" | "at" | "note"> & { label: string; byName: string }>;
  terms: TradeTerms | null;
  readiness: Array<{ record: StoreReadiness; storeName: string; position: ReadinessPosition }>;
  execution: ExecutionStatus;
  photos: Array<{ evidence: Evidence; storeName: string }>;
  ledger: Ledger;
  /** The promotion's one live claim pack (draft, submitted or disputed), if any. */
  livePack: ClaimPack | null;
  /** The retailer's claims on this promotion, newest first. */
  claims: Array<{ claim: Claim; settled: number; disputed: number }>;
  review: UpliftReview | null;
  scorecard: Scorecard | null;
  verdict: AiOutput | null;
  activity: ActivityEntry[];
}

/** Tabs each role sees (EXPERIENCE §3: panels switch on and off by role). */
export function tabsFor(role: string): TabKey[] {
  if (role === "principal") return ["claims", "plan", "budget", "execution", "review", "activity"];
  // Trade Marketing builds plans: its record opens on the plan (2E, the "Open next-cycle draft" landing).
  if (role === "trade") return ["plan", "budget", "approvals", "terms", "readiness", "execution", "claims", "review", "activity"];
  // Commercial Finance opens on the money, the Approver on the decisions (2E, Act 7).
  if (role === "finance") return ["budget", "approvals", "plan", "claims", "terms", "readiness", "execution", "review", "activity"];
  if (role === "approver") return ["approvals", "plan", "budget", "terms", "readiness", "execution", "claims", "review", "activity"];
  return ["claims", "plan", "budget", "approvals", "terms", "readiness", "execution", "review", "activity"];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function promotion360View(w: PromotionSlice, id: string, asOf: string): Promotion360View | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) return null;
  const lines = w.promotionLines.filter((l) => l.promotionId === id);
  const storeName = (sid: string | null) => (sid === null ? "" : (w.stores.find((s) => s.id === sid)?.name ?? sid));
  const mechanicName = (mid: string) => w.mechanics.find((m) => m.id === mid)?.name ?? mid;
  const budget = envelopeWithPlan(p, w.supportEnvelopes, w);
  const execution = executionStatus(p, w.evidence, w.storeVisits);
  const terms = w.tradeTerms.find((t) => t.promotionId === id) ?? null;
  const readiness = w.storeReadiness.filter((r) => r.promotionId === id).map((r) => ({ record: r, storeName: storeName(r.storeId), position: readinessPosition(r) }));
  const claims = w.claims.filter((c) => c.promotionId === id && c.status !== "void");
  const claimLines = w.claimLines.filter((l) => claims.some((c) => c.id === l.claimId));
  const lineIds = new Set(claimLines.map((l) => l.id));
  const settled = sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => lineIds.has(a.lineId)).map((a) => a.amount));
  const packs = w.claimPacks.filter((c) => c.promotionIds.includes(id) && c.amount !== null && c.status !== "withdrawn");
  const scorecard = w.scorecards.find((s) => s.promotionId === id) ?? null;
  const held = sum(w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)).map((d) => d.amount));
  const photoScope = p.storeIds.length;

  const flags: Promotion360View["stage"]["flags"] = {};
  if (p.approvals.length > 0 || p.status === "approved" || p.status === "closed") flags.budget = { flag: budget.tone === "critical" ? "blocked" : budget.tone === "attention" ? "warn" : "ok", note: `${Math.round(budget.utilisationWithPreview * 100)}% of the envelope` };
  if (terms !== null) flags.publish = { flag: terms.status === "accepted" ? "ok" : "warn", note: terms.status === "accepted" ? "Terms accepted" : "Terms not yet accepted" };
  if (readiness.length > 0) {
    const short = readiness.filter((r) => r.position.stockShortfall > 0 || (r.position.receiptVariance ?? 0) < 0).length;
    flags.readiness = { flag: short > 0 ? "warn" : "ok", note: short > 0 ? `${short} stores short` : "Stock confirmed" };
  }
  if (execution.verifiedStoreIds.length > 0 || ["execute", "claim", "settle", "review", "closed"].includes(p.stage)) flags.execute = { flag: execution.verifiedStoreIds.length === photoScope ? "ok" : "warn", note: `Evidence ${execution.verifiedStoreIds.length}/${photoScope}` };
  if (claims.length > 0) flags.claim = { flag: held > 0 ? "warn" : "ok", note: held > 0 ? `${formatAed(held)} in dispute` : "No open disputes" };
  if (scorecard !== null) flags.review = { flag: scorecard.status === "final" ? "ok" : "warn", note: scorecard.status === "final" ? "Review final" : "Review in draft" };

  const mix = [...new Set(lines.map((l) => l.mechanicId))].map((mid) => ({ mechanicId: mid, name: mechanicName(mid), spend: sum(lines.filter((l) => l.mechanicId === mid).map((l) => l.plannedSpend)) })).sort((a, b) => b.spend - a.spend);
  const relatedRefs = new Set([id, ...claims.map((c) => c.id), ...claimLines.map((l) => l.id), ...w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId)).map((d) => d.id), ...w.settlements.filter((s) => claims.some((c) => c.id === s.claimId)).map((s) => s.id), ...packs.map((c) => c.id)]);
  return {
    promotion: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    ownerName: personName(w.people, p.ownerId),
    envelopeName: w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId,
    stage: { current: p.stage === "closed" ? "review" : p.stage, flags },
    lines: lines.map((l) => ({ line: l, mechanicName: mechanicName(l.mechanicId), item: l.skuId !== null ? (w.skus.find((s) => s.id === l.skuId)?.name ?? l.skuId) : l.storeId !== null ? storeName(l.storeId) : (l.note ?? "Partner-wide") })),
    mix,
    budget,
    approvals: decisionsOfRecord(w, p),
    terms,
    readiness,
    execution,
    // Verified = the gate's rule: a photo that passes every check, inside the promotion window (2C evidenceGate.verifiedStoreIds).
    photos: w.evidence.filter((e) => e.promotionId === id && capturedInWindow(e.capturedAt, p) && isVerified(e)).sort((a, b) => a.storeId.localeCompare(b.storeId)).map((e) => ({ evidence: e, storeName: storeName(e.storeId) })),
    ledger: {
      retailer: { deducted: sum(claimLines.map((l) => l.claimedAmount)), disputed: sum(claimLines.map((l) => l.disputedAmount)), recovered: sum(claimLines.map((l) => l.recoveredAmount)), writtenOff: sum(claimLines.map((l) => l.writtenOffAmount)), settled },
      principal: {
        claimed: sum(packs.filter((c) => c.status !== "draft").map((c) => c.amount ?? 0)),
        confirmed: sum(packs.filter((c) => c.status === "confirmed" || c.status === "paid").map((c) => c.amount ?? 0)),
        paid: sum(w.paymentConfirmations.filter((x) => packs.some((c) => c.id === x.claimPackId)).map((x) => x.amount))
      }
    },
    livePack: livePackFor(w, id),
    claims: [...claims]
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map((c) => {
        const ids = new Set(claimLines.filter((l) => l.claimId === c.id).map((l) => l.id));
        return { claim: c, settled: sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => ids.has(a.lineId)).map((a) => a.amount)), disputed: sum(claimLines.filter((l) => l.claimId === c.id).map((l) => l.disputedAmount)) };
      }),
    review: reviewablePromotionIds(w, asOf).includes(id) ? upliftReview(w, id) : null,
    scorecard,
    verdict: w.aiOutputs.find((o) => o.id === scorecard?.verdictId) ?? null,
    activity: w.activity.filter((a) => relatedRefs.has(a.recordRef.id)).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
  };
}

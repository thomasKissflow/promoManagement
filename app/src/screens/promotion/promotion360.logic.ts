// Activity 360: one trade activity's whole record on the new spine (rebase T3.4, design v2 §5). Where it stands comes
// from its stage code and PG Stage Map (the spine, D62); the deductions that feed it (linked, or with lines matched to
// its lines), its posting rounds (posting sets: posted, parked, reversed before posting; Simulated ERP) and principal
// acceptance are read as records; envelope position, execution status, evidence, the two-sided ledger and the uplift
// review are computed by the 2C engines now; approvals, terms, the review verdict and the activity log are stored.
import { activityGroup, capturedInWindow, envelopeWithPlan, executionStatus, isTradeActivity, STAGE_GROUP_LABEL, isVerified, readinessPosition, reviewablePromotionIds, upliftReview, type EnvelopePosition, type ExecutionStatus, type ReadinessPosition, type UpliftReview } from "@/domain/engines";
import { CONFIG_LABELS, DEDUCTION_LABELS, POSTING_LABELS, type ActivityEntry, type AiOutput, type ApprovalEntry, type Claim, type ClaimPack, type DisputeRouteReason, type Evidence, type Promotion, type PromotionLine, type Scorecard, type SpineStage, type StoreReadiness, type TradeTerms, type World } from "@/domain/types";
import type { StageFlag } from "@/ui/signature/geometry";
import { formatAed } from "@/lib/format";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { roundState } from "../claims/claimRecord.logic";
import { livePackFor } from "../packs/claimPack.logic";
import { spineOf, type SpineStep } from "../shared/activity.logic";
import { personName } from "../shared/people";
import { PRINCIPAL_VISIBLE_DOCUMENTS } from "../principal/proof.logic";

export const PROMOTION_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "stores", "supportEnvelopes", "claims", "claimLines", "settlements", "evidence", "storeVisits",
  "storeReadiness", "tradeTerms", "people", "retailPartners", "principals", "brands", "claimPacks", "paymentConfirmations", "disputes", "activity", "aiOutputs",
  "scorecards", "sellOut", "agentPolicies", "stageMap", "creditNotes"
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

/** A spine stage with what the records say about it (a warning, a note). */
export interface SpineStageView extends SpineStep {
  flag?: StageFlag;
  note?: string;
}

/** One posting round of the activity (PG Posting Set, D54). */
export interface RoundRow {
  id: string;
  round: number;
  attempt: number;
  state: "posted" | "parked" | "reversed" | "legacy";
  label: string;
  preRebase: boolean;
  gross: number;
  documents: string[];
  erpNumbers: string | null;
  reversalReason: string | null;
  at: string;
}

export interface Promotion360View {
  promotion: Promotion;
  partnerName: string;
  principalName: string;
  brandName: string;
  ownerName: string;
  envelopeName: string;
  /** The spine from PG Stage Map, null for a record from before the rebase (no stage code). */
  spine: { steps: SpineStageView[]; stageLabel: string; stageCode: string; groupLabel: string } | null;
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
  /** The deductions that feed the activity (linked, or matched to its lines), newest first; settled = carried by posted rounds. */
  claims: Array<{ claim: Claim; settled: number; disputed: number; stageLabel: string; linked: boolean }>;
  /** Its posting rounds, oldest first. */
  rounds: RoundRow[];
  /** Principal acceptance (P_ACCEPT), when the activity has reached it or it is required. */
  acceptance: { required: boolean; text: string } | null;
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

/**
 * `viewerRole` "principal": the posting rounds show only the documents the principal sees on Proof acceptance (the
 * credit note and its own recovery document, with their ERP numbers); the distributor's share and margin stay internal.
 */
export function promotion360View(w: PromotionSlice, id: string, asOf: string, viewerRole?: string): Promotion360View | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) return null;
  const lines = w.promotionLines.filter((l) => l.promotionId === id);
  const storeName = (sid: string | null) => (sid === null ? "" : (w.stores.find((s) => s.id === sid)?.name ?? sid));
  const mechanicName = (mid: string) => w.mechanics.find((m) => m.id === mid)?.name ?? mid;
  const budget = envelopeWithPlan(p, w.supportEnvelopes, w);
  const execution = executionStatus(p, w.evidence, w.storeVisits);
  const terms = w.tradeTerms.find((t) => t.promotionId === id) ?? null;
  const readiness = w.storeReadiness.filter((r) => r.promotionId === id).map((r) => ({ record: r, storeName: storeName(r.storeId), position: readinessPosition(r) }));
  // The deductions that feed it: linked (D63), or with a line matched to one of its lines (the truth on PG Claim Line).
  const ownLines = new Set(lines.map((l) => l.id));
  const feeds = (c: Claim) =>
    c.deduction?.linkedActivityIds.includes(id) === true || w.claimLines.some((l) => l.claimId === c.id && l.promotionLineIds.some((x) => ownLines.has(x)) && (l.match === undefined || l.match.matchStatus !== "unmatched")) || (c.deduction === undefined && c.promotionId === id);
  const claims = w.claims.filter((c) => c.status !== "void" && feeds(c));
  const claimLines = w.claimLines.filter((l) => claims.some((c) => c.id === l.claimId));
  const lineIds = new Set(claimLines.map((l) => l.id));
  const postedSets = w.settlements.filter((s) => roundState(s) === "posted" || roundState(s) === "legacy");
  const postedOn = (ids: ReadonlySet<string>) => sum(postedSets.flatMap((s) => s.allocations).filter((a) => ids.has(a.lineId)).map((a) => a.amount));
  const settled = postedOn(lineIds);
  const packs = w.claimPacks.filter((c) => c.promotionIds.includes(id) && c.amount !== null && c.status !== "withdrawn");
  const scorecard = w.scorecards.find((s) => s.promotionId === id) ?? null;
  const held = sum(w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)).map((d) => d.amount));
  const photoScope = p.storeIds.length;

  const rounds: RoundRow[] = w.settlements
    .filter((s) => s.postingSet?.activityId === id)
    .map((s) => {
      const ps = s.postingSet as NonNullable<typeof s.postingSet>;
      const state = roundState(s);
      const shown = viewerRole === "principal" ? ps.lines.filter((l) => PRINCIPAL_VISIBLE_DOCUMENTS.has(l.document)) : ps.lines;
      const principalNumbers = shown.map((l) => l.erpDocNo).filter((x): x is string => x !== null && x !== "").join(" · ");
      const erpNumbers = state === "reversed" ? null : viewerRole === "principal" ? principalNumbers || null : ps.erpDocNumbers;
      return {
        id: s.id, round: ps.round, attempt: ps.attempt, state, label: state === "posted" ? "Posted (Simulated ERP)" : state === "parked" ? "Parked (Simulated ERP)" : state === "reversed" ? "Reversed before posting" : "Settled before the rebase",
        preRebase: ps.preRebase, gross: ps.totalGross, documents: shown.map((l) => POSTING_LABELS.document[l.document]), erpNumbers, reversalReason: ps.reversalReason, at: ps.postedAt ?? ps.reversedAt ?? ps.parkedAt ?? s.approvedAt
      };
    })
    .sort((a, b) => a.round - b.round || a.attempt - b.attempt);
  const ta = p.tradeActivity;
  const acc = ta?.acceptance;
  const acceptance =
    acc === undefined || (!acc.required && acc.outcome === null)
      ? null
      : {
          required: acc.required,
          text: acc.outcome === "accepted" ? `Accepted by ${w.principals.find((x) => x.id === p.principalId)?.name ?? "the principal"}${acc.decidedAt !== null ? ` on ${acc.decidedAt.slice(0, 10)}` : ""}`
            : acc.outcome === "disputed" ? `Disputed (${CONFIG_LABELS.disputeReason[acc.disputeReason as DisputeRouteReason] ?? acc.disputeReason ?? "no reason"})${acc.disputeResponse !== null ? `: ${acc.disputeResponse}` : ""}`
              : "Required: the principal accepts the proof after ERP posting"
        };

  // Flags on the spine, from the records (D62: where it stands is the stage code; what the records say rides on it).
  const flags: Partial<Record<SpineStage, { flag: StageFlag; note?: string }>> = {};
  const levelsDone = ta?.levels.some((l) => l.approvedAt !== null) === true || p.approvals.length > 0;
  if (levelsDone) flags.approval = { flag: budget.tone === "critical" ? "blocked" : budget.tone === "attention" ? "warn" : "ok", note: `${Math.round(budget.utilisationWithPreview * 100)}% of the envelope` };
  if (terms !== null) flags.approved = { flag: terms.status === "accepted" ? "ok" : "warn", note: terms.status === "accepted" ? "Terms accepted" : "Terms not yet accepted" };
  if (readiness.length > 0 && flags.approved === undefined) {
    const short = readiness.filter((r) => r.position.stockShortfall > 0 || (r.position.receiptVariance ?? 0) < 0).length;
    flags.approved = { flag: short > 0 ? "warn" : "ok", note: short > 0 ? `${short} stores short` : "Stock confirmed" };
  }
  if (execution.verifiedStoreIds.length > 0) flags.execution = { flag: execution.verifiedStoreIds.length === photoScope ? "ok" : "warn", note: `Evidence ${execution.verifiedStoreIds.length}/${photoScope}` };
  if (claims.length > 0) flags.finance = { flag: held > 0 ? "warn" : "ok", note: held > 0 ? `${formatAed(held)} in dispute` : "No open disputes" };
  if (rounds.length > 0) {
    const posted = rounds.filter((r) => r.state === "posted");
    flags.posting = { flag: rounds.some((r) => r.state === "parked") ? "warn" : "ok", note: `${posted.length} of ${rounds.length} rounds posted` };
  }
  if (acceptance !== null) flags.principal_acceptance = { flag: acc?.outcome === "disputed" ? "warn" : "ok", note: acceptance.text };
  if (scorecard !== null) flags.review = { flag: scorecard.status === "final" ? "ok" : "warn", note: scorecard.status === "final" ? "Review final" : "Review in draft" };
  const stageLabel = isTradeActivity(p) ? (w.stageMap.find((r) => r.stageCode === p.tradeActivity.stageCode)?.label ?? p.tradeActivity.stageCode) : "";
  // The current spine stage also names the step it is at (e.g. Approved: Readiness), since one spine stage spans several codes.
  const withFlag = (st: SpineStep): SpineStageView => {
    const f = flags[st.key];
    const note = st.state === "current" && stageLabel !== st.label ? [stageLabel, f?.note].filter((x) => x !== undefined).join("; ") : f?.note;
    return { ...st, ...(f ?? {}), ...(note !== undefined ? { note } : {}) };
  };
  const spine = isTradeActivity(p) ? { steps: spineOf(p, w).map(withFlag), stageLabel, stageCode: p.tradeActivity.stageCode, groupLabel: STAGE_GROUP_LABEL[activityGroup(p)] } : null;

  const mix = [...new Set(lines.map((l) => l.mechanicId))].map((mid) => ({ mechanicId: mid, name: mechanicName(mid), spend: sum(lines.filter((l) => l.mechanicId === mid).map((l) => l.plannedSpend)) })).sort((a, b) => b.spend - a.spend);
  const relatedRefs = new Set([id, ...claims.map((c) => c.id), ...claimLines.map((l) => l.id), ...w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId)).map((d) => d.id), ...rounds.map((r) => r.id), ...packs.map((c) => c.id)]);
  return {
    promotion: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    ownerName: personName(w.people, p.ownerId),
    envelopeName: w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId,
    spine,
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
        return { claim: c, settled: postedOn(ids), disputed: sum(claimLines.filter((l) => l.claimId === c.id).map((l) => l.disputedAmount)), stageLabel: c.deduction === undefined ? "From before the rebase" : DEDUCTION_LABELS.stage[c.deduction.stageCode], linked: c.deduction === undefined || c.deduction.linkedActivityIds.includes(id) };
      }),
    rounds,
    acceptance,
    review: reviewablePromotionIds(w, asOf).includes(id) ? upliftReview(w, id) : null,
    scorecard,
    verdict: w.aiOutputs.find((o) => o.id === scorecard?.verdictId) ?? null,
    activity: w.activity.filter((a) => relatedRefs.has(a.recordRef.id)).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
  };
}

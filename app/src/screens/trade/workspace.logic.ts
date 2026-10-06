// Trade Marketing's landing (EXPERIENCE §4.3, Act 5): what needs a decision, the pipeline by lifecycle stage, live
// execution for promotions in market and the seasonal windows ahead. Envelope position, the bounce check, execution
// status and the evidence gate are computed by the 2C engines now; the Next-Cycle Planner's draft, send-backs,
// disputes, scorecards and agent runs are stored records, shown as records.
import { envelopeWithPlan, evidenceGate, executionStatus, finalApprovalAt, isCompleted, isInPlanning, isPhotoMechanic, isTradeActivity, mechanicIdsWhere, pendingStep, planStanding, predictActivityBounce, predictBounce, verifiedStoreIds, type EnvelopePosition, type EvidenceGateResult, type ExecutionStatus } from "@/domain/engines";
import { AGENTS, SPINE_STAGES, type AgentRun, type AiOutput, type Dispute, type Id, type NextCycleRecommendation, type Promotion, type SeasonalWindow, type SpineStage, type World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { overnightSince } from "../shared/agentActivity.logic";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { personName } from "../shared/people";
import { slaClock, type SlaClock } from "../shared/sla";
import { daysBetween, onCalendar, statusLabelOf } from "./calendar.logic";

export const WORKSPACE_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "brands", "retailPartners", "principals", "people", "stores", "supportEnvelopes", "claims", "claimLines", "settlements",
  "disputes", "claimPacks", "evidence", "storeVisits", "seasonalWindows", "scorecards", "nextCycleRecommendations", "agentRuns", "aiOutputs", "policies", "tradeTerms",
  // The trade activity's send-backs and the principal's returns are on the activity log (rebase T2.4); the spine (D62).
  "activity", "stageMap"
] as const;
export type WorkspaceSlice = Pick<World, (typeof WORKSPACE_KEYS)[number]>;

/** How many seasonal windows the workspace looks ahead to. */
export const UPCOMING_WINDOWS = 4;
const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);

export interface AgentDraft {
  promotion: Promotion;
  brandName: string;
  partnerName: string;
  envelopeName: string;
  recommendation: NextCycleRecommendation;
  /** The promotion whose review the planner drafted from. */
  sourceId: Id;
  sourceName: string;
  /** Stored run: its confidence was computed when it ran ("at the time of the run"). */
  run: AgentRun | null;
  mix: Array<{ mechanicId: Id; name: string; plannedSpend: number; reason: string }>;
  /** Live: the envelope with this draft in it, and what the bounce predictor would flag if it were submitted now. */
  envelope: EnvelopePosition;
  storesWithoutTargets: string[];
  /** The bounce predictor's other blocking findings, in its own words (Rules); stores without targets are listed above. */
  blocking: string[];
  rationale: AiOutput | null;
}

export interface SentBack {
  promotion: Promotion;
  partnerName: string;
  ownerName: string;
  byName: string;
  at: string;
  note: string | null;
}

/** A trade activity the principal disputed and returned to the initiator (ACT.PRINCIPAL_RET): edit and resubmit. */
export interface PrincipalReturn {
  promotion: Promotion;
  partnerName: string;
  principalName: string;
  byName: string;
  at: string;
  reason: string;
}

export interface KamDispute {
  dispute: Dispute;
  principalName: string;
  packId: Id;
  promotionId: Id | null;
  promotionName: string;
  /** The key account manager who owns the account's promotion: principal disputes are routed to them. */
  kamName: string;
  reason: string;
  status: string;
  sla: SlaClock;
}

/** An approved plan at publish whose trade terms are not generated or not yet sent (Act 8). */
export interface TermsToSend {
  promotion: Promotion;
  partnerName: string;
  /** "generate" when there are no terms yet, "send" when a draft is waiting. */
  next: "generate" | "send";
  /** When the plan was approved, or when the draft was generated. */
  since: string;
}

export interface ReviewDue {
  promotionId: Id;
  name: string;
  scorecardId: Id;
  openedAt: string;
  ownerName: string;
}

/** A spine stage of the pipeline (PG Stage Map spineStage, D62); role assignment and cancelled are not resting stages here. */
export type PipelineStage = Exclude<SpineStage, "routing" | "cancelled">;

export interface StageCount {
  key: PipelineStage;
  label: string;
  count: number;
  spend: number;
}

export interface PipelineRow {
  promotion: Promotion;
  stage: PipelineStage;
  stageLabel: string;
  statusLabel: string;
  partnerName: string;
  brandName: string;
  ownerName: string;
}

export interface InMarket {
  promotion: Promotion;
  partnerName: string;
  /** Days left in the window, today included. */
  daysLeft: number;
  status: ExecutionStatus;
  issues: Array<{ storeName: string; what: string }>;
  /** The evidence gate over the photo-proven (display) spend, as if it were claimed now; null when no line needs a photo. */
  gate: (EvidenceGateResult & { spend: number }) | null;
  /** What proves the rest of the promotion, e.g. "ERP invoice". */
  otherProof: string[];
  /** The latest Evidence Chaser run on it, if any (a stored record). */
  chaser: AgentRun | null;
}

export interface UpcomingWindow {
  window: SeasonalWindow;
  inProgress: boolean;
  daysUntil: number;
  promotions: Array<{ id: Id; name: string; partnerName: string; statusLabel: string; spend: number }>;
  plannedSpend: number;
}

export interface WorkspaceView {
  draft: AgentDraft | null;
  sentBack: SentBack[];
  principalReturns: PrincipalReturn[];
  disputes: KamDispute[];
  termsToSend: TermsToSend[];
  reviews: ReviewDue[];
  needsCount: number;
  stages: StageCount[];
  pipeline: PipelineRow[];
  inMarket: InMarket[];
  windows: UpcomingWindow[];
  /** Agent runs since 18:00 yesterday that report to Trade Marketing, newest first. */
  agentRuns: AgentRun[];
  stats: {
    openCount: number;
    openSpend: number;
    awaitingCount: number;
    awaitingSpend: number;
    inMarketVerified: number;
    inMarketStores: number;
  };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
/** Approved, the agreement still to issue or the customer still to accept (or on hold): the terms work of Act 8. */
const TERMS_STAGES: readonly string[] = ["ACT.APPROVED", "ACT.ACCEPT", "ACT.HOLD"];
const PROOF_LABEL = { photo: "store photo", sell_out: "sell-out", erp_invoice: "ERP invoice", document: "document" } as const;

function agentDraft(w: WorkspaceSlice): AgentDraft | null {
  // The newest recommendation whose draft is still waiting on Trade Marketing (not yet submitted).
  const rec = [...w.nextCycleRecommendations]
    .filter((r) => w.promotions.some((p) => p.id === r.createdPromotionId && isInPlanning(p)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (rec === undefined) return null;
  const p = w.promotions.find((x) => x.id === rec.createdPromotionId) as Promotion;
  const mechanicName = (id: Id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
  // A trade activity runs the activity bounce checks (brands under the principal, references, co-funding; the pre-plan
  // agreement only where the principal's checkpoint asks for one). Routing is checked in the builder, live.
  const bounce = p.tradeActivity !== undefined ? predictActivityBounce(w, p.id) : predictBounce(w, p.id);
  return {
    promotion: p,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    envelopeName: w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId,
    recommendation: rec,
    sourceId: rec.sourcePromotionId,
    sourceName: w.promotions.find((x) => x.id === rec.sourcePromotionId)?.name ?? rec.sourcePromotionId,
    run: w.agentRuns.find((r) => r.id === rec.agentRunId) ?? null,
    mix: rec.proposedMix.map((m) => ({ mechanicId: m.mechanicId, name: mechanicName(m.mechanicId), plannedSpend: m.plannedSpend, reason: m.reason })),
    envelope: envelopeWithPlan(p, w.supportEnvelopes, w),
    storesWithoutTargets: bounce.storesWithoutTargets.map((id) => w.stores.find((s) => s.id === id)?.name ?? id),
    blocking: bounce.flags.filter((f) => f.severity === "blocking" && f.code !== "store_without_target").map((f) => f.message),
    rationale: w.aiOutputs.find((o) => o.id === rec.rationaleId) ?? null
  };
}

/** Is the activity in market now: approved and not completed (by stage code), and today inside its window (the last day included)? */
export function inMarketNow(p: Promotion, asOf: string): boolean {
  return planStanding(p) === "approved" && p.start <= asOf && asOf < addDays(p.end, 1);
}

function inMarket(w: WorkspaceSlice, asOf: string): InMarket[] {
  const photo = mechanicIdsWhere(w.mechanics, isPhotoMechanic);
  const threshold = w.policies[0]?.evidenceCoverageThreshold ?? 0.9;
  const storeName = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  const today = `${asOf.slice(0, 10)}T00:00:00+04:00`;
  return w.promotions
    .filter((p) => inMarketNow(p, asOf))
    .sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id))
    .map((p) => {
      const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
      const photoLines = lines.filter((l) => photo.has(l.mechanicId));
      const status = executionStatus(p, w.evidence, w.storeVisits);
      let gate: InMarket["gate"] = null;
      if (photoLines.length > 0) {
        const spend = sum(photoLines.map((l) => l.plannedSpend));
        const storeIds = [...new Set(photoLines.flatMap((l) => (l.storeId !== null ? [l.storeId] : p.storeIds)))];
        gate = { ...evidenceGate({ proof: "photo", claimedAmount: spend, storeIds, verified: verifiedStoreIds(w.evidence, p), threshold, hasProof: false }), spend };
      }
      const otherProof = [...new Set(lines.filter((l) => !photo.has(l.mechanicId)).map((l) => PROOF_LABEL[w.mechanics.find((m) => m.id === l.mechanicId)?.claimRule.evidence ?? "document"]))];
      // Shelf issues only matter where a store photo proves the claim; a volume rebate is proven by the ERP invoice.
      const issues = gate === null ? [] : [
        ...status.issues.map((x) => ({ storeName: storeName(x.storeId), what: x.checks.map((c) => (c === "skus" ? "SKUs missing" : c === "price" ? "Price tag wrong" : "No display")).join(", ") })),
        ...status.missedStoreIds.map((id) => ({ storeName: storeName(id), what: "Visit missed" })),
        ...status.notVisitedStoreIds.map((id) => ({ storeName: storeName(id), what: "Not yet visited" }))
      ];
      const chaser = w.agentRuns.filter((r) => r.agent === "evidence_chaser" && r.at <= asOf && r.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id)).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
      return { promotion: p, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, daysLeft: daysBetween(today, p.end) + 1, status, issues, gate, otherProof, chaser };
    });
}

function windows(w: WorkspaceSlice, asOf: string): UpcomingWindow[] {
  const today = `${asOf.slice(0, 10)}T00:00:00+04:00`;
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  return w.seasonalWindows
    .filter((sw) => sw.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, UPCOMING_WINDOWS)
    .map((sw) => {
      const promos = w.promotions.filter((p) => p.seasonalWindowId === sw.id && onCalendar(p)).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
      return {
        window: sw,
        inProgress: sw.start <= today,
        daysUntil: Math.max(0, daysBetween(today, sw.start)),
        promotions: promos.map((p) => ({ id: p.id, name: p.name, partnerName: partner(p.partnerId), statusLabel: statusLabelOf(p), spend: p.plannedSpend })),
        plannedSpend: sum(promos.map((p) => p.plannedSpend))
      };
    });
}

export function workspaceView(w: WorkspaceSlice, asOf: string): WorkspaceView {
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const draft = agentDraft(w);

  const sentBack: SentBack[] = w.promotions
    .filter((p) => planStanding(p) === "sent_back" && p.tradeActivity?.stageCode !== "ACT.PRINCIPAL_RET")
    .map((p) => {
      const last = [...p.approvals].filter((a) => a.decision === "sent_back").sort((a, b) => b.at.localeCompare(a.at))[0];
      // A send-back on the new spine (tradeActivities.sendBack) is on the activity log, not in the legacy approvals.
      const logged = w.activity.filter((a) => a.recordRef.id === p.id && a.action === "activity.sent_back" && a.actor.kind === "human").sort((a, b) => b.at.localeCompare(a.at))[0];
      if (logged !== undefined && logged.actor.kind === "human" && (last === undefined || logged.at > last.at))
        return { promotion: p, partnerName: partner(p.partnerId), ownerName: personName(w.people, p.ownerId), byName: personName(w.people, logged.actor.personId), at: logged.at, note: logged.note };
      return { promotion: p, partnerName: partner(p.partnerId), ownerName: personName(w.people, p.ownerId), byName: last !== undefined ? personName(w.people, last.byId) : "Commercial Finance", at: last?.at ?? p.createdAt, note: last?.note ?? null };
    })
    .sort((a, b) => b.at.localeCompare(a.at));

  const principalReturns: PrincipalReturn[] = w.promotions
    .filter((p) => p.tradeActivity?.stageCode === "ACT.PRINCIPAL_RET" && p.tradeActivity.principalDecision?.outcome === "disputed")
    .map((p) => {
      const d = p.tradeActivity?.principalDecision;
      return { promotion: p, partnerName: partner(p.partnerId), principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId, byName: personName(w.people, d?.byId ?? null), at: d?.at ?? p.createdAt, reason: d?.reason ?? "" };
    })
    .sort((a, b) => b.at.localeCompare(a.at));

  // A brand owner's dispute of a claim pack is routed to the key account manager who owns that account's promotion.
  const disputes: KamDispute[] = w.disputes
    .filter((d) => d.claimPackId !== null && OPEN_DISPUTE.has(d.status))
    .map((d) => {
      const pack = w.claimPacks.find((c) => c.id === d.claimPackId);
      const promo = w.promotions.find((p) => p.id === pack?.promotionIds[0]);
      return {
        dispute: d,
        principalName: w.principals.find((x) => x.id === (d.principalId ?? pack?.principalId))?.name ?? d.principalId ?? "",
        packId: d.claimPackId as Id,
        promotionId: promo?.id ?? null,
        promotionName: promo?.name ?? "",
        kamName: promo !== undefined ? personName(w.people, promo.ownerId) : "the account's key account manager",
        reason: DISPUTE_REASON_LABEL[d.reason],
        status: DISPUTE_STATUS_LABEL[d.status],
        sla: slaClock(d.slaDueAt, asOf)
      };
    })
    .sort((a, b) => a.dispute.slaDueAt.localeCompare(b.dispute.slaDueAt));

  const termsToSend: TermsToSend[] = w.promotions
    .filter((p) => isTradeActivity(p) && TERMS_STAGES.includes(p.tradeActivity.stageCode))
    .flatMap((p): TermsToSend[] => {
      const terms = w.tradeTerms.find((t) => t.promotionId === p.id);
      if (terms !== undefined && terms.status !== "draft") return [];
      // Approved when the last approval-phase decision of record was taken (the principal's approval or the last level, D113).
      const approvedAt = finalApprovalAt(p) ?? p.approvals[p.approvals.length - 1]?.at ?? p.createdAt;
      return [{ promotion: p, partnerName: partner(p.partnerId), next: terms === undefined ? "generate" : "send", since: terms?.generatedAt ?? approvedAt }];
    })
    .sort((a, b) => b.since.localeCompare(a.since));

  const reviews: ReviewDue[] = w.scorecards
    .filter((s) => s.status === "draft")
    .map((s) => {
      const p = w.promotions.find((x) => x.id === s.promotionId);
      return { promotionId: s.promotionId, name: p?.name ?? s.promotionId, scorecardId: s.id, openedAt: s.createdAt, ownerName: p !== undefined ? personName(w.people, p.ownerId) : "" };
    })
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));

  // The pipeline: every activity on the spine by PG Stage Map's spine stage (D62); cancelled and retired ones are off it (2B M6).
  const live = w.promotions.filter(onCalendar);
  const stageKeys = SPINE_STAGES.map((s) => s.key).filter((k): k is PipelineStage => k !== "routing" && k !== "cancelled");
  const stageLabel = (k: PipelineStage) => SPINE_STAGES.find((s) => s.key === k)?.label ?? k;
  const spineOfRow = (p: Promotion): PipelineStage => {
    const s = isTradeActivity(p) ? w.stageMap.find((r) => r.stageCode === p.tradeActivity.stageCode)?.spineStage : undefined;
    return s === undefined || s === "routing" || s === "cancelled" ? "request" : s;
  };
  const stages: StageCount[] = stageKeys.map((k) => {
    const at = live.filter((p) => spineOfRow(p) === k);
    return { key: k, label: stageLabel(k), count: at.length, spend: sum(at.map((p) => p.plannedSpend)) };
  });
  const order = (k: PipelineStage) => stageKeys.indexOf(k);
  const pipeline: PipelineRow[] = [...live]
    .sort((a, b) => order(spineOfRow(a)) - order(spineOfRow(b)) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
    .map((p) => ({ promotion: p, stage: spineOfRow(p), stageLabel: stageLabel(spineOfRow(p)), statusLabel: statusLabelOf(p), partnerName: partner(p.partnerId), brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId, ownerName: personName(w.people, p.ownerId) }));

  const market = inMarket(w, asOf);
  const since = overnightSince(asOf);
  const agentRuns = w.agentRuns
    .filter((r) => r.at >= since && r.at <= asOf && (r.escalatedTo === "trade" || (r.escalatedTo === null && AGENTS[r.agent].escalatesTo === "trade")))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const open = live.filter((p) => !isCompleted(p));
  const awaiting = live.filter((p) => pendingStep(p) !== null);

  return {
    draft,
    sentBack,
    principalReturns,
    disputes,
    termsToSend,
    reviews,
    needsCount: (draft !== null ? 1 : 0) + sentBack.length + principalReturns.length + disputes.length + termsToSend.length + reviews.length,
    stages,
    pipeline,
    inMarket: market,
    windows: windows(w, asOf),
    agentRuns,
    stats: {
      openCount: open.length,
      openSpend: sum(open.map((p) => p.plannedSpend)),
      awaitingCount: awaiting.length,
      awaitingSpend: sum(awaiting.map((p) => p.plannedSpend)),
      inMarketVerified: sum(market.filter((m) => m.gate !== null).map((m) => m.status.verifiedStoreIds.length)),
      inMarketStores: sum(market.filter((m) => m.gate !== null).map((m) => m.status.total))
    }
  };
}

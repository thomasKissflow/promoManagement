// The Claims Analyst's finance review desk on the new spine (rebase design v2 §2.4 ACT.FIN … R4, §5 Claims Analyst;
// checklist T3.4-02; D29, D30, D55, D57, D63). The queue is the activities at finance review (the directory-preferred
// reviewer first), the ones out in the finance rework with the state of each parallel arm, and the deductions whose link
// would bring an activity here. For the activity open: the claimed lines with match evidence and anomalies, the decision
// the line states imply, the four outcomes with the branches they open, the comments rule, the posting preview of the
// round Send to posting would park, and the Settler's verdict. Every figure is the engines'.
import {
  checkFinanceDecision, financeCommentsRequired, financeDecisionFor, financeLinesOf, financeLineTotals, financeOutcomesOf, financeRouting, isTradeActivity, reapprovalFlags, reapprovalSteps,
  settlerFinanceVerdict, stageAssigneesAt, POLICY_DEFAULTS, policyValue, type FinanceLineRow, type FinanceLineTotals, type SettlerFinanceVerdict
} from "@/domain/engines";
import {
  ACTIVITY_LABELS, DEDUCTION_LABELS, FINANCE_OUTCOME_DECISIONS, type ActivityStageCode, type Claim, type FinanceDecision, type FinanceOutcome, type Id, type TradeActivity, type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";
import { actingAs, spineOf, stageLabel, type ActingAs, type SpineStep } from "../shared/activity.logic";
import { linkModeFor } from "./claimRecord.logic";
import { nextRoundPreview, POSTING_DOC_KEYS, type RoundPreviewView } from "../shared/postingDocs.logic";

export const FINANCE_REVIEW_KEYS = [
  ...POSTING_DOC_KEYS, "mechanics", "evidence", "sellOut", "erpInvoices", "policies", "skus", "brands", "disputes", "people", "stageMap", "agentPolicies"
] as const;
export type FinanceReviewSlice = Pick<World, (typeof FINANCE_REVIEW_KEYS)[number]>;

/** The stages of the finance rework block: the three arms and the re-approval levels the re-approval arm walks. */
export const REWORK_STAGES: readonly ActivityStageCode[] = ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"];
/** Where a deduction may still link (D63). */
const LINKABLE: readonly ActivityStageCode[] = ["ACT.APPROVED", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE", "ACT.FIN"];

const nameOf = (w: Pick<World, "people">, id: Id) => w.people.find((x) => x.id === id)?.name ?? id;

/** The arms open in the finance rework (the first is the stage code when only one is recorded). */
export function openArms(p: TradeActivity): ActivityStageCode[] {
  const arms = p.tradeActivity.finance.openArms ?? [];
  if (arms.length > 0) return [...arms];
  return REWORK_STAGES.includes(p.tradeActivity.stageCode) ? [p.tradeActivity.stageCode] : [];
}

export interface ArmView {
  code: ActivityStageCode;
  label: string;
  /** Who holds the arm's step, in words. */
  who: string;
  holds: string;
  /** Re-approval levels are marked (design §5). */
  reapproval: boolean;
}

export function armViews(w: FinanceReviewSlice, p: TradeActivity): ArmView[] {
  return openArms(p).map((code) => {
    const a = stageAssigneesAt(p, code, w);
    return { code, label: stageLabel(w, code), who: a.personIds.map((x) => nameOf(w, x)).join(" or ") || "nobody yet", holds: a.label, reapproval: code.startsWith("ACT.R") };
  });
}

export interface FinanceQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  stageCode: ActivityStageCode;
  stageLabel: string;
  claimed: number;
  accepted: number;
  held: number;
  disputed: number;
  /** The session's person is a directory-preferred finance reviewer of this activity (decision 20). */
  preferred: boolean;
  since: string | null;
  arms: ArmView[];
  settlerMay: boolean;
}

export interface LinkItem {
  deductionId: Id;
  channel: string;
  statementAmount: number;
  matchedAmount: number;
  activityId: Id;
  activityName: string;
  activityStage: string;
  /** Proposed by the Exception Queue Worker, or recorded by an analyst who does not hold the step (M2, D30). */
  mode: "proposed" | "pending";
  note: string | null;
  /** What a link now would do, said before the click (D30, D89): M1 applied now, or M2 recorded for the holder. */
  modeNote: string;
}

export interface FinanceQueue {
  atReview: FinanceQueueItem[];
  inRework: FinanceQueueItem[];
  toLink: LinkItem[];
}

const settlerLimits = (w: Pick<World, "agentPolicies">) => {
  const p = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
  const d = POLICY_DEFAULTS.straight_through_settler;
  return p === undefined ? { ...d } : { minConfidence: policyValue(p, "minConfidence", d.minConfidence), valueLimit: policyValue(p, "valueLimit", d.valueLimit) };
};

export function settlerVerdictFor(w: FinanceReviewSlice, p: TradeActivity): SettlerFinanceVerdict {
  return settlerFinanceVerdict(w, p, w.policySettings, settlerLimits(w));
}

function queueItem(w: FinanceReviewSlice, p: TradeActivity, sessionPersonId: Id): FinanceQueueItem {
  const t = financeLineTotals(financeLinesOf(w, p));
  return {
    id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, stageCode: p.tradeActivity.stageCode, stageLabel: stageLabel(w, p.tradeActivity.stageCode),
    claimed: t.claimed, accepted: t.accepted, held: t.held, disputed: t.disputed, preferred: p.tradeActivity.financeReviewerIds.includes(sessionPersonId), since: p.tradeActivity.stageEnteredAt,
    arms: armViews(w, p), settlerMay: p.tradeActivity.stageCode === "ACT.FIN" && settlerVerdictFor(w, p).mayComplete
  };
}

/** Deductions at matching whose link would bring an activity to finance review: proposed by the Worker, or waiting for the assignee (M2). */
export function linkItems(w: FinanceReviewSlice, activityId?: Id): LinkItem[] {
  const out: LinkItem[] = [];
  for (const c of w.claims) {
    const d = c.deduction;
    if (d === undefined || c.status === "void" || d.stageCode !== "DED.MATCH") continue;
    const target = d.pendingLink?.activityId ?? d.proposedActivityId;
    if (target === null || target === undefined || d.linkedActivityIds.includes(target) || (activityId !== undefined && target !== activityId)) continue;
    const a = w.promotions.find((p) => p.id === target);
    if (a === undefined || !isTradeActivity(a) || !LINKABLE.includes(a.tradeActivity.stageCode)) continue;
    out.push({
      deductionId: c.id, channel: DEDUCTION_LABELS.channel[d.channel], statementAmount: d.statementAmount, matchedAmount: d.matchedAmount, activityId: a.id, activityName: a.name, activityStage: stageLabel(w, a.tradeActivity.stageCode),
      mode: d.pendingLink !== null && d.pendingLink !== undefined ? "pending" : "proposed", note: d.matchNote ?? null, modeNote: linkModeFor(a, w).note
    });
  }
  return out.sort((a, b) => b.statementAmount - a.statementAmount || a.deductionId.localeCompare(b.deductionId));
}

/** The desk's queue: at finance review (preferred reviewer first, then the oldest), out in the rework, and links to apply. */
export function financeQueue(w: FinanceReviewSlice, sessionPersonId: Id): FinanceQueue {
  const acts = w.promotions.filter(isTradeActivity);
  const byAge = (a: FinanceQueueItem, b: FinanceQueueItem) => Number(b.preferred) - Number(a.preferred) || (a.since ?? "").localeCompare(b.since ?? "") || a.id.localeCompare(b.id);
  return {
    atReview: acts.filter((p) => p.tradeActivity.stageCode === "ACT.FIN").map((p) => queueItem(w, p, sessionPersonId)).sort(byAge),
    inRework: acts.filter((p) => openArms(p).length > 0).map((p) => queueItem(w, p, sessionPersonId)).sort(byAge),
    toLink: linkItems(w)
  };
}

// ── The decision ─────────────────────────────────────────────────────────────────────────────────────────────────

export type ChangeWhich = "claim" | "cofunding" | "both";

/** The Finance_Decision values behind the chosen outcomes (D57: "Claim or co-funding change" asks which). */
export function decisionFromOutcomes(outcomes: readonly FinanceOutcome[], which: ChangeWhich): FinanceDecision[] {
  const out: FinanceDecision[] = [];
  for (const o of outcomes) {
    if (o !== "claim_or_cofunding_change") out.push(...FINANCE_OUTCOME_DECISIONS[o]);
    else out.push(...(which === "both" ? (["claim_change", "cofunding_change"] as const) : which === "claim" ? (["claim_change"] as const) : (["cofunding_change"] as const)));
  }
  return [...new Set(out)];
}

/** Which "claim or co-funding" choice a stored decision shows. */
export function changeWhichOf(decision: readonly FinanceDecision[]): ChangeWhich {
  const c = decision.includes("claim_change");
  const f = decision.includes("cofunding_change");
  return c && f ? "both" : f ? "cofunding" : "claim";
}

export interface BranchStep {
  code: ActivityStageCode;
  label: string;
  who: string;
  /** What happens on the step. */
  does: string;
}

export interface BranchPreview {
  /** The arms that open in parallel; empty when the decision is Send to posting alone. */
  arms: BranchStep[];
  /** Re-approval levels of record the re-approval arm walks (marked "re-approval after a finance change"). */
  reapprovals: BranchStep[];
  then: string;
  issues: string[];
  commentsRequired: boolean;
}

const ARM_DOES: Partial<Record<ActivityStageCode, string>> = {
  "ACT.FIN_PROOF": "re-attaches proof per line; the Exception Queue Worker re-checks before it returns",
  "ACT.FIN_MD": "fixes the header (proposal, plan, routing, scope, classification, terms); the bounce checks re-run",
  "ACT.FIN_RET": "edits co-funding and the line claims; the levels of record then re-approve"
};

/** What a decision would open, who holds each step, where the item goes after the join, and what blocks the submit now. */
export function branchPreview(w: FinanceReviewSlice, p: TradeActivity, decision: readonly FinanceDecision[], comments: string, cofundingAfter: number | null = p.tradeActivity.cofundingPct): BranchPreview {
  const roundNow = nextRoundPreview(w, p);
  const r = financeRouting(decision);
  const step = (code: ActivityStageCode): BranchStep => {
    const a = stageAssigneesAt(p, code, w);
    return { code, label: stageLabel(w, code), who: a.personIds.map((x) => nameOf(w, x)).join(" or ") || "nobody yet", does: ARM_DOES[code] ?? "" };
  };
  const reapprovals = r.arms.includes("ACT.FIN_RET")
    ? reapprovalSteps(p.tradeActivity.levels, reapprovalFlags(cofundingAfter, p.tradeActivity.principalWorkspace))
        .filter((s) => s.runs)
        .map((s) => ({ code: s.stage, label: stageLabel(w, s.stage), who: s.personIds.map((x) => nameOf(w, x)).join(" or "), does: "re-approval after a finance change" }))
    : [];
  const then =
    decision.length === 0
      ? "Choose at least one outcome."
      : r.arms.length === 0
        ? "Straight to posting approval: the round is parked on entry (Simulated ERP)."
        : r.afterJoin === "ACT.POST_APPR"
          ? "When every arm has closed, on to posting approval (the round is parked then)."
          : "When every arm has closed, back to finance review.";
  const issues = checkFinanceDecision(decision, comments, p.tradeActivity).issues;
  // Send to posting alone parks the round at once: with nothing cleared there is no round to park (the services refuse it).
  if (r.arms.length === 0 && decision.includes("send_to_posting") && roundNow === null) issues.push("Nothing is cleared for posting yet: accept lines or link a deduction first, or choose an outcome that returns it.");
  return { arms: r.arms.map(step), reapprovals, then, issues, commentsRequired: decision.length > 0 && financeCommentsRequired(decision) };
}

// ── The activity open ────────────────────────────────────────────────────────────────────────────────────────────

export interface FinanceSelection {
  activity: TradeActivity;
  partnerName: string;
  principalName: string;
  stageLabel: string;
  atReview: boolean;
  spine: SpineStep[];
  lines: FinanceLineRow[];
  totals: FinanceLineTotals;
  /** What the line states imply (editable before submit). */
  suggested: FinanceDecision[];
  suggestedOutcomes: FinanceOutcome[];
  preview: RoundPreviewView | null;
  settler: SettlerFinanceVerdict;
  acting: ActingAs | null;
  arms: ArmView[];
  links: LinkItem[];
  /** The decision on record (the last finance review pass), in words. */
  lastDecision: { outcomes: string; comments: string | null } | null;
  /** The claim source and the deduction that moved it here. */
  source: string;
  cofunding: { initial: number | null; now: number | null };
}

export function financeSelection(w: FinanceReviewSlice, id: Id, sessionPersonId: Id): FinanceSelection | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) return null;
  const ta = p.tradeActivity;
  const lines = financeLinesOf(w, p);
  const suggested = financeDecisionFor({ lines });
  const d = ta.deduction;
  return {
    activity: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId,
    stageLabel: stageLabel(w, ta.stageCode),
    atReview: ta.stageCode === "ACT.FIN",
    spine: spineOf(p, w),
    lines,
    totals: financeLineTotals(lines),
    suggested,
    suggestedOutcomes: financeOutcomesOf(suggested),
    preview: nextRoundPreview(w, p),
    settler: settlerVerdictFor(w, p),
    acting: ta.stageCode === "ACT.FIN" ? actingAs(p, w, sessionPersonId) : null,
    arms: armViews(w, p),
    links: linkItems(w, p.id),
    lastDecision: ta.finance.financeDecision.length === 0 ? null : { outcomes: ta.finance.financeDecision.map((x) => ACTIVITY_LABELS.financeDecision[x]).join(" + "), comments: ta.finance.financeComments },
    source:
      d.claimSource === "deduction"
        ? `Claimed through deduction ${d.deductionId ?? ""}${d.statementAmount !== null ? ` (${d.statementReference ?? ""}, statement ${formatAed(d.statementAmount)})` : ""}`
        : "Claimed through execution (line claims and proof)",
    cofunding: { initial: ta.cofundingInitial, now: ta.cofundingPct }
  };
}

export interface FinanceReviewView {
  queue: FinanceQueue;
  selectedId: Id | null;
  selected: FinanceSelection | null;
  stats: { atReview: number; value: number; inRework: number; toLink: number; settlerMay: number };
}

/** The desk: the queue, and the activity open at /claims/finance-review/:id (else the first at review, else the first in the rework). */
export function financeReviewView(w: FinanceReviewSlice, id: Id | undefined, sessionPersonId: Id): FinanceReviewView {
  const queue = financeQueue(w, sessionPersonId);
  const selectedId = id ?? queue.atReview[0]?.id ?? queue.inRework[0]?.id ?? null;
  return {
    queue,
    selectedId,
    selected: selectedId === null ? null : financeSelection(w, selectedId, sessionPersonId),
    stats: {
      atReview: queue.atReview.length,
      value: queue.atReview.reduce((a, i) => a + i.claimed, 0),
      inRework: queue.inRework.length,
      toLink: queue.toLink.length,
      settlerMay: queue.atReview.filter((i) => i.settlerMay).length
    }
  };
}

/** The deduction a link item names (for the record link). */
export const deductionOf = (w: Pick<World, "claims">, id: Id): Claim | undefined => w.claims.find((c) => c.id === id);

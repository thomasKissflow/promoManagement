// Finance review on the trade activity (rebase design v2 §2.4 ACT.FIN, FIN_PROOF, FIN_MD, FIN_RET, R1–R4 and the
// loop; D29, D55, D57). Finance_Decision is a multi-select: four outcomes behind five list values. Each outcome other
// than Send to posting opens a parallel arm in "Finance rework"; the join waits for every arm and returns to finance
// review unless Send to posting was also chosen, in which case the item goes straight to posting approval. Re-approval
// runs with the levels of record (a blank level is skipped). The Straight-Through Settler may complete finance review
// only within its limits and never acts at posting approval. Pure.
import {
  FINANCE_OUTCOME_DECISIONS, type ActivityLevelSlot, type ActivityStageCode, type AgentKey, type ApprovalLevel, type FinanceDecision, type FinanceOutcome, type Id, type PolicySetting,
  type TradeActivityFields
} from "@/domain/types";
import { n, round, sum } from "./common";
import { settingValue } from "./settings";

// ── Line decisions → the activity's decision ───────────────────────────────────────────────────────────────────────

/** What finance knows about one claimed line when it decides (deduction line or execution line). */
export interface FinanceLineFacts {
  lineId: Id;
  claimed: number;
  /** Accepted (cleared for posting). */
  accepted: number;
  /** Held by the evidence gate or missing proof. */
  held: number;
  /** In an open dispute, or a duplicate (always excluded and disputed, D58). */
  disputed: number;
  duplicate: boolean;
  /** Finance proposes another claim amount on the line. */
  claimChange: boolean;
  /** An anomaly the analyst has not cleared. */
  anomaly: boolean;
  /** A dispute on the line is still open (raised, with the retailer or responded). */
  openDispute?: boolean;
  /** Of `disputed`, the amount in open missing-evidence disputes: the stores whose proof is still awaited (story-04). */
  proofDisputed?: number;
}

export type FinanceLineState = "accepted" | "held" | "disputed" | "changed" | "open";

/** One state per line: a duplicate or a disputed remainder is disputed; held money needs proof; a proposed amount is a change. */
export function financeLineState(f: FinanceLineFacts): FinanceLineState {
  if (f.duplicate) return "disputed";
  if (f.claimChange) return "changed";
  if (f.held > 0) return "held";
  if (f.disputed > 0 && f.accepted <= 0) return "disputed";
  if (f.accepted > 0) return "accepted";
  return "open";
}

export interface FinanceDecisionInput {
  lines: readonly FinanceLineFacts[];
  /** Finance changes the principal co-funding (Claim or co-funding change: co-funding). */
  cofundingChange?: boolean;
  /** Master data to fix (wrong account, type, brand…): one plain sentence each. */
  masterDataIssues?: readonly string[];
}

/**
 * The decision the line decisions imply (the analyst may edit it before submit): accepted lines go to posting, held
 * lines need proof, proposed amounts and a co-funding change go back for re-approval, master data issues to the
 * initiator. Duplicates and disputed lines add no arm: they are excluded and disputed. A line with an open
 * missing-evidence dispute still needs proof (the proof rework is where the retailer's answer comes back), so it
 * suggests Insufficient proof too (story-04, D117: Summer Chill's 36,000 for three stores).
 */
export function financeDecisionFor(i: FinanceDecisionInput): FinanceDecision[] {
  const states = i.lines.map(financeLineState);
  const out: FinanceDecision[] = [];
  if (states.includes("held") || i.lines.some((l) => (l.proofDisputed ?? 0) > 0)) out.push("insufficient_proof");
  if ((i.masterDataIssues ?? []).length > 0) out.push("master_data_correction");
  if (states.includes("changed")) out.push("claim_change");
  if (i.cofundingChange === true) out.push("cofunding_change");
  if (states.includes("accepted") || i.lines.some((l) => l.accepted > 0 && !l.duplicate)) out.push("send_to_posting");
  return out;
}

/** The four outcomes a decision shows (D57). */
export function financeOutcomesOf(decision: readonly FinanceDecision[]): FinanceOutcome[] {
  return (Object.keys(FINANCE_OUTCOME_DECISIONS) as FinanceOutcome[]).filter((o) => FINANCE_OUTCOME_DECISIONS[o].some((d) => decision.includes(d)));
}

/** Finance_Comments is required unless the decision is exactly Send to posting (UI-enforced). */
export const financeCommentsRequired = (decision: readonly FinanceDecision[]): boolean => !(decision.length === 1 && decision[0] === "send_to_posting");

export interface FinanceDecisionCheck {
  ok: boolean;
  issues: string[];
}

/** The submit check at ACT.FIN: a decision, comments where required, and no live cancellation (a Phase 4 field; the check is present). */
export function checkFinanceDecision(decision: readonly FinanceDecision[], comments: string | null, ta: Pick<TradeActivityFields, "cancellation">): FinanceDecisionCheck {
  const issues: string[] = [];
  if (decision.length === 0) issues.push("Choose at least one outcome.");
  if (new Set(decision).size !== decision.length) issues.push("An outcome is chosen twice.");
  if (financeCommentsRequired(decision) && decision.length > 0 && (comments ?? "").trim() === "") issues.push("Comments are required unless the decision is Send to posting alone.");
  if (ta.cancellation.activityCancelled) issues.push("A cancellation is open on this activity: finance review is blocked until it is decided.");
  return { ok: issues.length === 0, issues };
}

// ── Arms, the join and the loop ────────────────────────────────────────────────────────────────────────────────────

export interface FinanceRouting {
  /** The parallel arms that run (Finance rework); empty when the decision is Send to posting alone. */
  arms: ActivityStageCode[];
  /** Where the item goes once every arm has closed (or at once when no arm runs). */
  afterJoin: "ACT.POST_APPR" | "ACT.FIN";
}

/** Insufficient proof → FIN_PROOF; master data → FIN_MD; claim or co-funding change → FIN_RET (then R1–R4). */
export function financeRouting(decision: readonly FinanceDecision[]): FinanceRouting {
  const arms: ActivityStageCode[] = [];
  if (decision.includes("insufficient_proof")) arms.push("ACT.FIN_PROOF");
  if (decision.includes("master_data_correction")) arms.push("ACT.FIN_MD");
  if (decision.includes("claim_change") || decision.includes("cofunding_change")) arms.push("ACT.FIN_RET");
  return { arms, afterJoin: decision.includes("send_to_posting") ? "ACT.POST_APPR" : "ACT.FIN" };
}

/** Cofunding_Initial is snapshotted on the first entry to ACT.FIN only. */
export const cofundingInitialOnEntry = (ta: Pick<TradeActivityFields, "cofundingPct" | "cofundingInitial">): number | null => ta.cofundingInitial ?? ta.cofundingPct;

// ── Re-approval after a finance change (R1–R4) ────────────────────────────────────────────────────────────────────

/** Reapproval_R3_Required: co-funding ≠ 100, or 100 with no principal workspace. Reapproval_R4_Required: co-funding ≠ 100. */
export function reapprovalFlags(cofundingPct: number | null, principalWorkspace: boolean): { r3: boolean; r4: boolean } {
  const c = cofundingPct ?? 0;
  return { r3: c !== 100 || !principalWorkspace, r4: c !== 100 };
}

export interface ReapprovalStep {
  stage: ActivityStageCode;
  level: ApprovalLevel;
  /** The approvers of record (Routing_JSON). */
  personIds: Id[];
  runs: boolean;
  why: string;
}

const R_STAGE: Record<ApprovalLevel, ActivityStageCode> = { 1: "ACT.R1", 2: "ACT.R2", 3: "ACT.R3", 4: "ACT.R4" };

/** Which R-steps run: each level of record re-approves; R3 and R4 also need their flag; a blank level of record is skipped. No overdue twins (D24). */
export function reapprovalSteps(levels: readonly ActivityLevelSlot[], flags: { r3: boolean; r4: boolean }): ReapprovalStep[] {
  return ([1, 2, 3, 4] as const).map((level): ReapprovalStep => {
    const slot = levels.find((l) => l.level === level);
    const personIds = slot?.approverIds ?? [];
    const flag = level === 3 ? flags.r3 : level === 4 ? flags.r4 : true;
    if (personIds.length === 0) return { stage: R_STAGE[level], level, personIds, runs: false, why: `No level ${level} of record: skipped.` };
    if (!flag) return { stage: R_STAGE[level], level, personIds, runs: false, why: level === 3 ? "Co-funding is 100% and the principal has a workspace: not needed." : "Co-funding is 100%: not needed." };
    return { stage: R_STAGE[level], level, personIds, runs: true, why: `Re-approval after a finance change by the level ${level} approver of record.` };
  });
}

// ── The Settler's limit (D29, D55) ────────────────────────────────────────────────────────────────────────────────

export interface SettlerFinanceInput {
  stageCode: ActivityStageCode;
  lines: readonly FinanceLineFacts[];
  /** Match confidence per line (deduction lines). */
  confidences: readonly number[];
  minConfidence: number;
  /** AED per line. */
  valueLimit: number;
  settings: readonly PolicySetting[];
}

export interface SettlerFinanceVerdict {
  mayComplete: boolean;
  /** "Send to posting" when it may complete. */
  decision: FinanceDecision[];
  reasons: string[];
}

/**
 * The Settler completes finance review (Send to posting) only at ACT.FIN, with settler.mayCompleteFinanceReview on, and
 * when every claimed line is cleared within its limits: confidence ≥ min, ≤ the value limit, nothing held, disputed,
 * changed or anomalous on the activity. A line partly accepted and partly disputed, or with an open dispute, stays with
 * the analyst, and so does any line with an anomaly (D55). It clears; it never posts (copy: "cleared for posting").
 */
export function settlerMayCompleteFinanceReview(i: SettlerFinanceInput): SettlerFinanceVerdict {
  const reasons: string[] = [];
  if (i.stageCode !== "ACT.FIN") reasons.push("The activity is not at finance review.");
  if (!settingValue(i.settings, "settler.mayCompleteFinanceReview")) reasons.push("The Settler may not complete finance review (policy).");
  if (i.lines.length === 0) reasons.push("No claimed line to clear.");
  i.lines.forEach((l, k) => {
    const state = financeLineState(l);
    if (state !== "accepted") reasons.push(`Line ${l.lineId} is ${state === "open" ? "not decided" : state}.`);
    else if (l.disputed > 0 || l.openDispute === true) reasons.push(`Line ${l.lineId} has ${l.disputed > 0 ? `AED ${n(l.disputed)}` : "money"} in an open dispute.`);
    if (l.anomaly) reasons.push(`Line ${l.lineId} has an anomaly.`);
    if ((i.confidences[k] ?? 0) < i.minConfidence) reasons.push(`Line ${l.lineId}: confidence ${(i.confidences[k] ?? 0).toFixed(2)} is below ${i.minConfidence.toFixed(2)}.`);
    if (l.claimed > i.valueLimit) reasons.push(`Line ${l.lineId}: AED ${n(l.claimed)} is above the AED ${n(i.valueLimit)} limit.`);
  });
  return reasons.length === 0 ? { mayComplete: true, decision: ["send_to_posting"], reasons: [`${i.lines.length} lines cleared for posting (AED ${n(round(sum(i.lines.map((l) => l.accepted)), 2))}).`] } : { mayComplete: false, decision: [], reasons };
}

/** D29: an agent never acts at posting approval (locked settler.mayApprovePosting); the Settler may complete ERP when references return. */
export function agentMayActAt(stage: ActivityStageCode, agent: AgentKey): boolean {
  if (stage === "ACT.POST_APPR") return false;
  if (agent !== "straight_through_settler") return false;
  return stage === "ACT.FIN" || stage === "ACT.ERP";
}

export const AGENT_AT_POSTING_APPROVAL = "Posting approval stays human (D29): an agent cannot approve or post.";

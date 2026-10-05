// Stage-code predicates (rebase D62, checklist §5): every screen the Phase 3 claims area rebuilds reads where a trade
// activity stands from its stage code and PG Stage Map, never from the legacy stage and status (services/legacyStage.ts
// keeps that pair as a projection for the legacy write paths and Kissflow only, D95). The spine itself (request → completed) comes from the stage map rows' `spineStage` (screens/shared spineOf);
// the predicates below are the few groupings the money screens ask for. Pure.
import type { ActivityStageCode, Promotion, TradeActivity } from "@/domain/types";
import { isRetiredActivity, isTradeActivity } from "./activity";

/** The groupings the screens use (checklist §5 replacement column). */
export type StageGroup = "in_progress" | "at_approval" | "scheduled" | "in_market" | "finance" | "posting" | "principal_acceptance" | "review" | "closed" | "off";

const GROUP: Record<ActivityStageCode, StageGroup> = {
  "ACT.REQ": "in_progress", "ACT.ROUTE": "in_progress", "ACT.UPLOAD": "in_progress", "ACT.PRINCIPAL_RET": "in_progress",
  "ACT.PRE": "at_approval", "ACT.FUNDS": "at_approval", "ACT.PRINCIPAL": "at_approval",
  "ACT.L1": "at_approval", "ACT.L1_OD": "at_approval", "ACT.L2": "at_approval", "ACT.L2_OD": "at_approval", "ACT.L3": "at_approval", "ACT.L3_OD": "at_approval", "ACT.L4": "at_approval", "ACT.L4_OD": "at_approval",
  "ACT.APPROVED": "scheduled", "ACT.ACCEPT": "scheduled", "ACT.READY": "scheduled", "ACT.HOLD": "scheduled",
  "ACT.EXEC": "in_market", "ACT.EXEC_LATE": "in_market",
  "ACT.FIN": "finance", "ACT.FIN_PROOF": "finance", "ACT.FIN_MD": "finance", "ACT.FIN_RET": "finance", "ACT.R1": "finance", "ACT.R2": "finance", "ACT.R3": "finance", "ACT.R4": "finance",
  "ACT.POST_APPR": "posting", "ACT.ERP": "posting",
  "ACT.P_ACCEPT": "principal_acceptance", "ACT.P_DISPUTE": "principal_acceptance", "ACT.P_DISPUTE_INIT": "principal_acceptance", "ACT.P_DISPUTE_L3": "principal_acceptance", "ACT.P_DISPUTE_EXTRA": "principal_acceptance",
  "ACT.REVIEW": "review", "ACT.DONE": "closed",
  "ACT.CXL_FIN": "off", "ACT.CXL_L3": "off", "ACT.CANCELLED": "off"
};

export const STAGE_GROUP_LABEL: Record<StageGroup, string> = {
  in_progress: "In progress", at_approval: "At approval", scheduled: "Scheduled", in_market: "In market", finance: "Finance review", posting: "Posting",
  principal_acceptance: "Principal acceptance", review: "Review", closed: "Completed", off: "Cancelled"
};

export const stageGroupOf = (code: ActivityStageCode): StageGroup => GROUP[code];

/** The group of a promotion: a retired legacy row or a record from before the rebase reads "off" (it is not on the spine). */
export function activityGroup(p: Promotion): StageGroup {
  if (!isTradeActivity(p) || isRetiredActivity(p)) return "off";
  return GROUP[p.tradeActivity.stageCode];
}

/** In market: execution, or execution with the proof overdue (the Evidence Chaser's activities). */
export const isInMarket = (p: Promotion): p is TradeActivity => activityGroup(p) === "in_market";

/** Approved or later and not cancelled (from ACT.APPROVED to ACT.DONE). */
export function isApprovedOrLater(p: Promotion): p is TradeActivity {
  const g = activityGroup(p);
  return g !== "in_progress" && g !== "at_approval" && g !== "off";
}

/** Past execution: finance review, posting, principal acceptance, review or completed. */
export function isPastExecution(p: Promotion): p is TradeActivity {
  const g = activityGroup(p);
  return g === "finance" || g === "posting" || g === "principal_acceptance" || g === "review" || g === "closed";
}

// ── The plan's standing (rebase T3.4c, D62 as amended by D95) ───────────────────────────────────────────────────
// The planning screens (board, workspace, approvals, funds, calendar, copilot) used to read the legacy status the
// retired compatibility map projected. They now read this: the standing a stage code gives, and nothing stored beside it.
// A record off the spine (a retired legacy row, or a record with no trade-activity fields) reads "retired".

export type PlanStanding = "draft" | "sent_back" | "pending_funds" | "pending_authority" | "approved" | "closed" | "cancelled" | "retired";

export const PLAN_STANDING_LABEL: Record<PlanStanding, string> = {
  draft: "Draft", sent_back: "Sent back", pending_funds: "Awaiting funds", pending_authority: "Awaiting authority", approved: "Approved", closed: "Closed", cancelled: "Cancelled", retired: "Retired"
};

const DRAFTING: readonly ActivityStageCode[] = ["ACT.REQ", "ACT.ROUTE", "ACT.UPLOAD", "ACT.PRE"];
const AUTHORITY: readonly ActivityStageCode[] = ["ACT.L1", "ACT.L1_OD", "ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD", "ACT.PRINCIPAL"];

/** Where the plan stands, from its stage code (and the send-back count for a request that came back). */
export function planStanding(p: Promotion): PlanStanding {
  if (!isTradeActivity(p) || isRetiredActivity(p)) return "retired";
  const ta = p.tradeActivity;
  const code = ta.stageCode;
  if (DRAFTING.includes(code)) return ta.sendBackCount > 0 ? "sent_back" : "draft";
  if (code === "ACT.PRINCIPAL_RET") return "sent_back";
  if (code === "ACT.FUNDS") return "pending_funds";
  if (AUTHORITY.includes(code)) return "pending_authority";
  if (code === "ACT.DONE") return "closed";
  if (code === "ACT.CANCELLED") return "cancelled";
  return "approved";
}

/** With the initiator, before (or back before) submission: drafting, sent back or returned by the principal. */
export const isInPlanning = (p: Promotion): boolean => {
  const s = planStanding(p);
  return s === "draft" || s === "sent_back";
};

/** The approval step it waits on: funds review, or authority (a level or the principal); null when it waits on none. */
export function pendingStep(p: Promotion): "funds" | "authority" | null {
  const s = planStanding(p);
  return s === "pending_funds" ? "funds" : s === "pending_authority" ? "authority" : null;
}

/** Holds envelope money (BR2): from funds review to completed, never cancelled or retired. */
export const isCommitted = (p: Promotion): boolean => {
  const s = planStanding(p);
  return s === "pending_funds" || s === "pending_authority" || s === "approved" || s === "closed";
};

/** Approved and not cancelled: from ACT.APPROVED to completed, including a cancellation still in approval. */
export const hasApproval = (p: Promotion): boolean => {
  const s = planStanding(p);
  return s === "approved" || s === "closed";
};

/** Completed (ACT.DONE). */
export const isCompleted = (p: Promotion): boolean => planStanding(p) === "closed";

/** On the spine: not cancelled and not a retired legacy row (the calendar, the pipeline and the summary leave the rest out). */
export const isOnSpine = (p: Promotion): boolean => {
  const s = planStanding(p);
  return s !== "cancelled" && s !== "retired";
};

/** The five calendar phases (dataviz: at most five hues), by stage group. */
export type CalendarPhase = "planning" | "approval" | "scheduled" | "in_market" | "after";

export function calendarPhase(p: Promotion): CalendarPhase {
  const g = activityGroup(p);
  if (g === "in_progress") return "planning";
  if (g === "at_approval") return "approval";
  if (g === "scheduled") return "scheduled";
  if (g === "in_market") return "in_market";
  return "after";
}

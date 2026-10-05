// Stage-code predicates (rebase D62, checklist §5): every screen the Phase 3 claims area rebuilds reads where a trade
// activity stands from its stage code and PG Stage Map, never from the legacy stage and status the compatibility map
// projects. The spine itself (request → completed) comes from the stage map rows' `spineStage`; the predicates below are
// the few groupings the money screens ask for. Pure.
import { SPINE_STAGES, type ActivityStageCode, type Promotion, type SpineStage, type StageMapRow, type TradeActivity } from "@/domain/types";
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

/** The spine as the stage map draws it: every spine stage but the routing marker, cancelled only when the activity is. */
export interface SpineView {
  steps: Array<{ key: SpineStage; label: string; state: "done" | "current" | "next" }>;
  current: SpineStage;
  /** The current stage code's business label from PG Stage Map (e.g. "Proof overdue"). */
  stageLabel: string;
}

export function spineView(code: ActivityStageCode, stageMap: readonly Pick<StageMapRow, "stageCode" | "spineStage" | "label">[]): SpineView {
  const row = stageMap.find((r) => r.stageCode === code);
  const current: SpineStage = row?.spineStage ?? "request";
  const keys = SPINE_STAGES.map((s) => s.key).filter((k) => k !== "routing" && (k !== "cancelled" || current === "cancelled"));
  const at = keys.indexOf(current);
  // A cancelled activity does not say how far it got on the spine: only the cancelled step is marked.
  const cancelled = current === "cancelled";
  return {
    steps: keys.map((k, i) => ({ key: k, label: SPINE_STAGES.find((s) => s.key === k)?.label ?? k, state: i === at ? "current" : i < at && !cancelled ? "done" : "next" })),
    current,
    stageLabel: row?.label ?? code
  };
}

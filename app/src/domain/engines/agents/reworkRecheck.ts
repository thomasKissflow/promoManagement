// Exception Queue Worker, the finance rework loops (rebase design v2 §2.4 ACT.FIN_PROOF / ACT.FIN_MD, §9.4 "re-checks
// before returning items"; checklist T3.4-08). Before an arm returns the activity to finance review (or on to posting
// approval), the Worker re-checks what the arm was opened for: on the proof arm, that no claimed line still holds money
// for proof and no missing-evidence dispute is open; on the master data arm, that the bounce checks no longer block.
// It decides only: the initiator closes the arm (the step is theirs), and the screen offers the return once the
// re-check passes. Pure.
import type { ActivityStageCode, AgentPolicy, Id, TradeActivity } from "@/domain/types";
import { predictActivityBounce, type ActivityBounceWorld } from "../bounce";
import { n } from "../common";
import { financeLinesOf, OPEN_DISPUTE_STATUSES, type FinanceDeskWorld } from "../financeDesk";
import { SWITCHED_OFF, type DecisionBase } from "./policy";

export type ReworkWorld = FinanceDeskWorld & ActivityBounceWorld;
export type ReworkArm = Extract<ActivityStageCode, "ACT.FIN_PROOF" | "ACT.FIN_MD">;

export interface ReworkRecheckDecision extends DecisionBase {
  activityId: Id;
  arm: ReworkArm;
  /** Every check passes: the arm may return the activity. */
  ready: boolean;
  /** One plain sentence per thing still open (empty when ready). */
  issues: string[];
  /** Lines (proof arm) or checks (master data arm) looked at. */
  checked: number;
}

/** The re-check of one arm. Switched off, it decides nothing and the initiator returns the arm on their own judgement. */
export function reworkRecheck(w: ReworkWorld, activity: TradeActivity, arm: ReworkArm, policy: AgentPolicy): ReworkRecheckDecision {
  const base = { activityId: activity.id, arm, policyApplied: {} as Record<string, number | boolean> };
  if (!policy.enabled) return { ...base, outcome: "skipped", ready: true, issues: [], checked: 0, reasons: [SWITCHED_OFF], escalatedTo: null };
  const issues: string[] = [];
  let checked = 0;
  if (arm === "ACT.FIN_PROOF") {
    const rows = financeLinesOf(w, activity);
    checked = rows.length;
    for (const r of rows) {
      if (r.held > 0) issues.push(r.source === "execution" ? `${r.lineId}: AED ${n(r.held)} claimed has no proof attached.` : `${r.lineId}: AED ${n(r.held)} is still held for proof.`);
    }
    const lineIds = new Set(rows.map((r) => r.lineId));
    for (const d of w.disputes.filter((x) => x.claimLineId !== null && lineIds.has(x.claimLineId) && OPEN_DISPUTE_STATUSES.has(x.status) && x.reason === "missing_evidence")) {
      issues.push(`${d.id}: the missing-evidence dispute on ${d.claimLineId} (AED ${n(d.amount)}) is still open.`);
    }
  } else {
    const bounce = predictActivityBounce(w, activity.id);
    checked = bounce.flags.length;
    for (const f of bounce.flags.filter((x) => x.severity === "blocking")) issues.push(f.message);
  }
  const ready = issues.length === 0;
  const what = arm === "ACT.FIN_PROOF" ? "proof" : "master data";
  return {
    ...base,
    outcome: ready ? "done" : "escalated",
    ready,
    issues,
    checked,
    escalatedTo: ready ? null : "trade",
    reasons: ready ? [`Re-checked the ${what} on ${activity.name}: nothing is still open, so it may return to finance review.`] : [`Re-checked the ${what} on ${activity.name}: ${issues.length} ${issues.length === 1 ? "thing is" : "things are"} still open.`, ...issues]
  };
}

/** The arms of the finance rework the Worker re-checks. */
export const RECHECKED_ARMS: readonly ReworkArm[] = ["ACT.FIN_PROOF", "ACT.FIN_MD"];


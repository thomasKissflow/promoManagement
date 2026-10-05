// Re-approvals after a finance change (rebase T3.4, design v2 §2.4 ACT.R1–R4, §5 Approver; D49, D82; checklist §3.2):
// when finance review returns an activity for a claim or co-funding change, the levels of record re-approve it inside
// the finance rework, in parallel with any other arm. Each is marked "Re-approval after a finance change", shows what
// changed (co-funding on entry to finance review → now, the claim), and is re-verified like an approval, with the
// routing of record checked as it was routed (D82: the change being re-approved does not read as drift).
import { isTradeActivity, reapprovalSteps, verifyApproval, type ApprovalCheck } from "@/domain/engines";
import type { ActivityStageCode, ApprovalLevel, Id, TradeActivity } from "@/domain/types";
import { actingAtStage, stageLabel, type ActingAs } from "../shared/activity.logic";
import type { ApprovalSlice } from "../shared/approval.logic";

export const REAPPROVAL_MARKER = "Re-approval after a finance change";
const R_STAGES: readonly ActivityStageCode[] = ["ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"];

const nameOf = (w: Pick<ApprovalSlice, "people">, id: Id) => w.people.find((x) => x.id === id)?.name ?? id;

/** The re-approval level open on the activity, if any (the re-approval arm walks one level at a time). */
export function reapprovalArm(p: TradeActivity): ActivityStageCode | null {
  const arms = p.tradeActivity.finance.openArms ?? [];
  const open = arms.length > 0 ? arms : [p.tradeActivity.stageCode];
  return open.find((a) => R_STAGES.includes(a)) ?? null;
}

export interface ReapprovalItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  stage: ActivityStageCode;
  level: ApprovalLevel;
  label: string;
  approverNames: string[];
  since: string | null;
}

/** Every activity waiting on a re-approval level, the oldest first. */
export function reapprovalQueue(w: ApprovalSlice): ReapprovalItem[] {
  return w.promotions
    .filter(isTradeActivity)
    .flatMap((p): ReapprovalItem[] => {
      const arm = reapprovalArm(p);
      if (arm === null) return [];
      const level = Number(arm.slice(-1)) as ApprovalLevel;
      return [
        {
          id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, amount: p.plannedSpend, stage: arm, level, label: stageLabel(w, arm),
          approverNames: (p.tradeActivity.levels[level - 1]?.approverIds ?? []).map((x) => nameOf(w, x)), since: p.tradeActivity.stageEnteredAt
        }
      ];
    })
    .sort((a, b) => (a.since ?? "").localeCompare(b.since ?? "") || a.id.localeCompare(b.id));
}

export interface ReapprovalSelection {
  activity: TradeActivity;
  stage: ActivityStageCode;
  level: ApprovalLevel;
  label: string;
  acting: ActingAs | null;
  check: ApprovalCheck | null;
  cofunding: { initial: number | null; now: number | null };
  claimTotal: number | null;
  financeComments: string | null;
  /** The other arms still open beside this one. */
  otherArms: string[];
  /** Where a re-approval here goes: the next level of record, or the join. */
  next: string;
}

/** The re-approval step open on the activity, who acts in this session, and the services' own check for that person. */
export function reapprovalSelection(w: ApprovalSlice, id: Id, sessionPersonId: Id): ReapprovalSelection | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) return null;
  const stage = reapprovalArm(p);
  if (stage === null) return null;
  const ta = p.tradeActivity;
  const level = Number(stage.slice(-1)) as ApprovalLevel;
  const acting = actingAtStage(p, stage, w, sessionPersonId);
  // The same re-verification the services run at re-approval (D49, D82): the routing of record as it was routed.
  const check = acting === null ? null : verifyApproval({ ...p, tradeActivity: { ...ta, cofundingPct: ta.cofundingInitial ?? ta.cofundingPct, stageCode: `ACT.L${level}` as ActivityStageCode } }, w, acting.personId);
  const steps = reapprovalSteps(ta.levels, { r3: ta.finance.reapprovalR3Required, r4: ta.finance.reapprovalR4Required });
  const nextStep = steps.find((r) => r.runs && r.level > level);
  const others = (ta.finance.openArms ?? []).filter((a) => a !== stage).map((a) => stageLabel(w, a));
  return {
    activity: p, stage, level, label: stageLabel(w, stage), acting, check, cofunding: { initial: ta.cofundingInitial, now: ta.cofundingPct }, claimTotal: ta.finance.claimTotalGross, financeComments: ta.finance.financeComments,
    otherArms: others,
    next:
      nextStep !== undefined
        ? `Then ${stageLabel(w, nextStep.stage)} (${nextStep.personIds.map((x) => nameOf(w, x)).join(" or ")}).`
        : others.length > 0
          ? `This closes the re-approval arm; the join waits for ${others.join(" and ")}.`
          : "This closes the re-approval arm; the join takes the activity on (back to finance review, or to posting approval when Send to posting was chosen)."
  };
}

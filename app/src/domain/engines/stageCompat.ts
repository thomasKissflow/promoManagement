// The compatibility map (rebase Phase 2): a trade activity's stage code ↔ the legacy stage and status that the screens
// and engines not yet rebuilt read (envelope, cockpit, queues, Promotion 360…). A record keeps a legacy value the code
// allows, so legacy behaviour does not change; otherwise it takes the code's default. Records written by the legacy
// services (no trade-activity fields yet) get the stage code their legacy stage and status stand for. Pure.
import { STAGE_COMPAT, type ActivityStageCode, type Promotion, type PromotionStage, type PromotionStatus } from "@/domain/types";

export interface LegacyStageStatus {
  stage: PromotionStage;
  status: PromotionStatus;
}

/**
 * The legacy stage and status a stage code stands for. `current` is what the record holds now: an allowed value is
 * kept (e.g. "settle" while the activity sits at ACT.EXEC in Phase 2). With no current value, a send-back count above 0
 * makes ACT.REQ read as "sent_back".
 */
export function legacyStageStatus(code: ActivityStageCode, current?: Partial<LegacyStageStatus>, opts: { sendBackCount?: number } = {}): LegacyStageStatus {
  const c = STAGE_COMPAT[code];
  const status =
    current?.status !== undefined && c.statuses.includes(current.status)
      ? current.status
      : code === "ACT.REQ" && (opts.sendBackCount ?? 0) > 0
        ? "sent_back"
        : c.statuses[0];
  const stage = current?.stage !== undefined && c.stages.includes(current.stage) ? current.stage : status === "sent_back" && c.stages.includes("build") ? "build" : c.stages[0];
  return { stage, status };
}

const IN_MARKET: Partial<Record<PromotionStage, ActivityStageCode>> = {
  publish: "ACT.APPROVED", readiness: "ACT.READY", execute: "ACT.EXEC", claim: "ACT.EXEC", settle: "ACT.EXEC", review: "ACT.REVIEW", closed: "ACT.DONE"
};

/**
 * The stage code a legacy stage and status stand for, for records with no trade-activity fields. Pending authority
 * cannot say which level, so it reads as level 1; claim and settle read as execution until Phase 3 builds finance review.
 */
export function stageCodeForLegacy(stage: PromotionStage, status: PromotionStatus): ActivityStageCode {
  switch (status) {
    case "draft":
    case "sent_back":
      return "ACT.REQ";
    case "pending_funds":
      return "ACT.FUNDS";
    case "pending_authority":
      return "ACT.L1";
    case "rejected":
    case "withdrawn":
      return "ACT.CANCELLED";
    case "closed":
      return "ACT.DONE";
    case "approved":
      return IN_MARKET[stage] ?? "ACT.APPROVED";
  }
}

/** The record's stage code: its own when it has trade-activity fields, else the one its legacy stage and status stand for. */
export function activityStageCode(p: Pick<Promotion, "stage" | "status" | "tradeActivity">): ActivityStageCode {
  return p.tradeActivity?.stageCode ?? stageCodeForLegacy(p.stage, p.status);
}

/** True when the legacy stage and status a record holds are ones its stage code allows (the seed keeps every record so). */
export function legacyMatchesStage(p: Pick<Promotion, "stage" | "status" | "tradeActivity">): boolean {
  const code = activityStageCode(p);
  const c = STAGE_COMPAT[code];
  return c.statuses.includes(p.status) && c.stages.includes(p.stage);
}

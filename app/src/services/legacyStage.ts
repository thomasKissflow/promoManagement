// The legacy stage and status, kept as a projection of the stage code in ONE place (rebase D62, amended by D95,
// Proposed). No screen, engine or agent reads Promotion.stage / Promotion.status any more: they read the stage code
// through engines/stagePredicates.ts. What still needs the legacy pair, and why:
//   1. services/demo/store.ts keepStagesInStep: after every write that touched promotions (both stores), the pair is
//      projected from the code, so the legacy write paths below and the Kissflow writer see a consistent record.
//   2. The legacy write paths (writes-plan submit/approveFunds/approveAuthority/sendBack/reject/advance, writes-field
//      acceptTerms, writes-agents undo of a draft) still run on trade activities in the contract suites and in the live
//      Kissflow contract (kissflow/contract.ts, applied by the controller): followLegacyWrite moves the stage code with them.
//   3. The Kissflow legacy-row reader (kissflow/inverse.ts) fills the pair for a live row from its stage code.
//   4. kissflow/forward.ts derives a few legacy-era fields from the pair (reached "build" / "readiness"), and
//      scripts/kf-rebase.ts writes the pair Kissflow's legacy fields still hold at a hop.
// Nothing here gates a new-spine write. Pure.
import { enterStage as enterStageCode } from "@/domain/engines";
import { APPROVAL_LEVELS, LEVEL_STAGE_CODES, type ActivityStageCode, type IsoDateTime, type Promotion, type PromotionStage, type PromotionStatus, type TradeActivity, type TradeActivityFields } from "@/domain/types";

export interface LegacyPair {
  stage: PromotionStage;
  status: PromotionStatus;
}

interface LegacyAllowed {
  statuses: readonly PromotionStatus[];
  stages: readonly PromotionStage[];
}

const DRAFTING: readonly PromotionStage[] = ["proposal", "budget", "build"];
const ALL_STAGES: readonly PromotionStage[] = ["approve", "proposal", "budget", "build", "publish", "readiness", "execute", "claim", "settle", "review", "closed"];
const LEVEL: LegacyAllowed = { statuses: ["pending_authority"], stages: ["approve"] };
const IN_MARKET: LegacyAllowed = { statuses: ["approved"], stages: ["execute", "claim", "settle"] };
const FINANCE: LegacyAllowed = { statuses: ["approved"], stages: ["claim", "settle"] };
const SETTLING: LegacyAllowed = { statuses: ["approved"], stages: ["settle"] };

const LEGACY_ALLOWED: Record<ActivityStageCode, LegacyAllowed> = {
  "ACT.REQ": { statuses: ["draft", "sent_back"], stages: DRAFTING },
  // A marker, never a resting stage: an item being routed is still a draft.
  "ACT.ROUTE": { statuses: ["draft"], stages: ["build"] },
  "ACT.UPLOAD": { statuses: ["draft"], stages: ["build", "proposal", "budget"] },
  "ACT.PRE": { statuses: ["draft"], stages: ["proposal"] },
  "ACT.FUNDS": { statuses: ["pending_funds"], stages: ["approve"] },
  "ACT.L1": LEVEL, "ACT.L1_OD": LEVEL, "ACT.L2": LEVEL, "ACT.L2_OD": LEVEL, "ACT.L3": LEVEL, "ACT.L3_OD": LEVEL, "ACT.L4": LEVEL, "ACT.L4_OD": LEVEL,
  "ACT.PRINCIPAL": LEVEL,
  // Back with the initiator to edit and resubmit, like a legacy send-back (a never-submitted legacy draft keeps "draft").
  "ACT.PRINCIPAL_RET": { statuses: ["sent_back", "draft"], stages: ["build", "proposal", "budget"] },
  "ACT.APPROVED": { statuses: ["approved"], stages: ["publish"] },
  "ACT.ACCEPT": { statuses: ["approved"], stages: ["publish"] },
  "ACT.READY": { statuses: ["approved"], stages: ["readiness"] },
  "ACT.HOLD": { statuses: ["approved"], stages: ["publish", "readiness"] },
  "ACT.EXEC": IN_MARKET, "ACT.EXEC_LATE": IN_MARKET,
  "ACT.FIN": FINANCE, "ACT.FIN_PROOF": FINANCE, "ACT.FIN_MD": FINANCE, "ACT.FIN_RET": FINANCE, "ACT.R1": FINANCE, "ACT.R2": FINANCE, "ACT.R3": FINANCE, "ACT.R4": FINANCE,
  "ACT.POST_APPR": SETTLING, "ACT.ERP": SETTLING,
  "ACT.P_ACCEPT": SETTLING, "ACT.P_DISPUTE": SETTLING, "ACT.P_DISPUTE_INIT": SETTLING, "ACT.P_DISPUTE_L3": SETTLING, "ACT.P_DISPUTE_EXTRA": SETTLING,
  "ACT.REVIEW": { statuses: ["approved"], stages: ["review"] },
  "ACT.DONE": { statuses: ["closed"], stages: ["closed"] },
  // A cancellation in approval: the activity is still live for the legacy screens.
  "ACT.CXL_FIN": { statuses: ["approved"], stages: ["execute", "publish", "readiness", "claim", "settle", "review"] },
  "ACT.CXL_L3": { statuses: ["approved"], stages: ["execute", "publish", "readiness", "claim", "settle", "review"] },
  // Ends natively Rejected (P7): the legacy screens read it as off, at whatever stage it stopped.
  "ACT.CANCELLED": { statuses: ["rejected", "withdrawn"], stages: ALL_STAGES }
};

/**
 * The legacy pair a stage code stands for. `current` is what the record holds now: an allowed value is kept (the finer
 * legacy split, e.g. "settle" while at ACT.EXEC). With no current value, a send-back count above 0 reads ACT.REQ as sent back.
 */
export function legacyPairFor(code: ActivityStageCode, current?: Partial<LegacyPair>, opts: { sendBackCount?: number } = {}): LegacyPair {
  const c = LEGACY_ALLOWED[code];
  const status =
    current?.status !== undefined && c.statuses.includes(current.status)
      ? current.status
      : code === "ACT.REQ" && (opts.sendBackCount ?? 0) > 0
        ? "sent_back"
        : c.statuses[0];
  const stage = current?.stage !== undefined && c.stages.includes(current.stage) ? current.stage : status === "sent_back" && c.stages.includes("build") ? "build" : c.stages[0];
  return { stage, status };
}

/** True when the record's legacy pair is one its stage code allows. */
export function pairAgrees(p: Promotion): boolean {
  if (p.tradeActivity === undefined) return true;
  const c = LEGACY_ALLOWED[p.tradeActivity.stageCode];
  return c.statuses.includes(p.status) && c.stages.includes(p.stage);
}

/** Projects the legacy pair from the stage code (mutates): after a new-spine write, the pair follows the code. */
export function projectLegacy(p: Promotion): void {
  if (p.tradeActivity === undefined || pairAgrees(p)) return;
  const next = legacyPairFor(p.tradeActivity.stageCode, { stage: p.stage, status: p.status }, { sendBackCount: p.tradeActivity.sendBackCount });
  p.stage = next.stage;
  p.status = next.status;
}

const firstLevelThatRuns = (ta: TradeActivityFields): ActivityStageCode | null => {
  const l = APPROVAL_LEVELS.find((n) => (ta.levels[n - 1]?.approverIds.length ?? 0) > 0);
  return l === undefined ? null : LEVEL_STAGE_CODES[l].primary;
};

/**
 * A legacy write moved the legacy pair of a trade activity: the stage code follows (mutates), so the Kissflow writer walks
 * the native graph to the matching step. Pending authority is the first level that runs; a legacy readiness or review
 * turns the matching checkpoint on. Returns the new code, or null when the record already agrees with its code.
 */
export function followLegacyWrite(p: Promotion, at: IsoDateTime): ActivityStageCode | null {
  if (p.tradeActivity === undefined || pairAgrees(p)) return null;
  const ta = p.tradeActivity;
  let code: ActivityStageCode;
  switch (p.status) {
    case "draft":
    case "sent_back":
      code = "ACT.REQ";
      break;
    case "pending_funds":
      code = "ACT.FUNDS";
      break;
    case "pending_authority":
      code = firstLevelThatRuns(ta) ?? "ACT.L1";
      break;
    case "rejected":
    case "withdrawn":
      code = "ACT.CANCELLED";
      break;
    case "closed":
      code = "ACT.DONE";
      break;
    case "approved":
      code = p.stage === "readiness" ? "ACT.READY" : p.stage === "review" ? "ACT.REVIEW" : p.stage === "execute" || p.stage === "claim" || p.stage === "settle" ? "ACT.EXEC" : "ACT.APPROVED";
      break;
  }
  if (code === "ACT.READY") ta.readinessRequired = true;
  if (code === "ACT.REVIEW") ta.reviewRequired = true;
  ta.stageCode = code;
  ta.stageEnteredAt = at;
  return code;
}

/**
 * The services' move to a stage: the engine sets the code and the entry time (engines/activityFlow.ts), and the legacy
 * pair follows at once, so the copy a write returns agrees with its code before the store's after-write projection.
 */
export function enterStage(p: TradeActivity, code: ActivityStageCode, at: IsoDateTime, graceDays?: number): void {
  enterStageCode(p, code, at, graceDays);
  projectLegacy(p);
}

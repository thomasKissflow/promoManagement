// The legacy stage and status, kept as a read-only projection of the stage code in ONE place (rebase D62, amended by
// D95 and fix-1, Proposed). No screen, engine, agent, service gate or writer reads Promotion.stage / Promotion.status:
// they read the stage code through engines/stagePredicates.ts. The pair is only computed here and stored beside the code:
//   1. services/demo/store.ts keepStagesInStep: after every write that touched promotions (both stores), the pair is
//      projected from the code (projectLegacy).
//   2. enterStage below: a services move sets the code, and the pair follows at once.
//   3. The Kissflow legacy-row reader (kissflow/inverse.ts) fills the pair for a live row from its stage code, and
//      scripts/kf-rebase.ts writes the pair Kissflow's legacy fields still hold at a hop (legacyPairFor).
// No legacy write moves a trade activity any more: the legacy submit / funds / authority / send-back / reject / advance
// writes are gone from the services (fix-1), the terms acceptance records the terms without moving the activity, and an
// agent's undo of a draft cancels it by its stage code. Pure.
import { enterStage as enterStageCode } from "@/domain/engines";
import type { ActivityStageCode, IsoDateTime, Promotion, PromotionStage, PromotionStatus, TradeActivity } from "@/domain/types";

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
  // Off, at whatever stage it stopped. Before approval a cancellation is a withdraw (D51; Reject is hidden on business
  // steps, P7), so the projection reads Withdrawn unless the record already says Rejected (a seed row from before).
  "ACT.CANCELLED": { statuses: ["withdrawn", "rejected"], stages: ALL_STAGES }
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

/**
 * The services' move to a stage: the engine sets the code and the entry time (engines/activityFlow.ts), and the legacy
 * pair follows at once, so the copy a write returns agrees with its code before the store's after-write projection.
 */
export function enterStage(p: TradeActivity, code: ActivityStageCode, at: IsoDateTime, graceDays?: number): void {
  enterStageCode(p, code, at, graceDays);
  projectLegacy(p);
}

// After posting: ERP posting, principal acceptance and the routed disputes (rebase design v2 §2.4 ACT.ERP, ACT.P_ACCEPT,
// ACT.P_DISPUTE, _INIT, _L3, _EXTRA; §3.8; D59). At ACT.ERP the services write whether principal acceptance runs and who
// would review a dispute; at ACT.P_ACCEPT the principal accepts or disputes with a reason, and the reason's PG Dispute
// Route decides the step. Each dispute step responds and returns to acceptance. Customer disputes on the board take the
// route's owner and SLA while the Claims Analyst stays the coordinator. Pure.
import type {
  ActivityAcceptance, ActivityStageCode, ApprovalLevel, Dispute, DisputeRoute, DisputeRouteReason, DisputeRouting, Id, IsoDateTime, TradeActivity, TradeActivityFields
} from "@/domain/types";
import { activityRoutingItem, routingInputsFor, type ActivityRoutingData } from "./activity";
import { resolveApprovers } from "./routing";
import { settingValue } from "./settings";

/** Co-funding > 0 and the principal has workspace access. */
export const principalAcceptanceRequired = (ta: Pick<TradeActivityFields, "cofundingPct" | "principalWorkspace">): boolean => (ta.cofundingPct ?? 0) > 0 && ta.principalWorkspace;

/** Where ACT.ERP goes when the ERP references return: principal acceptance, else review, else completed. */
export function stageAfterErp(ta: Pick<TradeActivityFields, "cofundingPct" | "principalWorkspace" | "reviewRequired">): ActivityStageCode {
  if (principalAcceptanceRequired(ta)) return "ACT.P_ACCEPT";
  return ta.reviewRequired ? "ACT.REVIEW" : "ACT.DONE";
}

/** Accept → review when required, else completed. */
export const stageAfterAcceptance = (ta: Pick<TradeActivityFields, "reviewRequired">): ActivityStageCode => (ta.reviewRequired ? "ACT.REVIEW" : "ACT.DONE");

export interface ApproverChain {
  personIds: Id[];
  /** Which link of the chain gave them. */
  from: "record" | "directory" | "higher_level_of_record" | "fallback_position" | "none";
  note: string;
}

/**
 * Dispute_Approver (level 3) or Dispute_Extra_Approver (level 4): the level of record, else the cancel-style chain
 * (design §2.4): the directory's level-3 position for the item's scope, the highest level of record above level 1, then
 * routing.fallbackPosition. Nobody → the route goes to Finance, saying so.
 */
export function disputeApproverChain(activity: TradeActivity, level: 3 | 4, data: ActivityRoutingData, asOf: IsoDateTime): ApproverChain {
  const ta = activity.tradeActivity;
  const ofRecord = ta.levels.find((l) => l.level === level)?.approverIds ?? [];
  if (ofRecord.length > 0) return { personIds: ofRecord, from: "record", note: `Level ${level} of record.` };
  const item = activityRoutingItem(activity, routingInputsFor(activity, data, null));
  const dir = resolveApprovers({ item, level: 3, roleType: "primary", asOf }, data);
  if (dir.found) return { personIds: dir.approvers.map((a) => a.personId), from: "directory", note: `No level ${level} of record: the directory's level 3 for the scope.` };
  const higher = ([4, 3, 2] as ApprovalLevel[]).map((l) => ta.levels.find((s) => s.level === l)).find((s) => s !== undefined && s.approverIds.length > 0);
  if (higher !== undefined) return { personIds: higher.approverIds, from: "higher_level_of_record", note: `No level ${level} in the directory: the highest level of record (level ${higher.level}).` };
  const fallback = resolveApprovers({ item, level: 3, roleType: "primary", asOf, position: settingValue(data.policySettings, "routing.fallbackPosition") }, data);
  if (fallback.found) return { personIds: fallback.approvers.map((a) => a.personId), from: "fallback_position", note: "No level of record above level 1: the fallback position." };
  return { personIds: [], from: "none", note: "Nobody resolves: the dispute goes to Finance." };
}

/** What ACT.ERP writes for acceptance (Principal_Acceptance_Required, Dispute_Approver, Dispute_Extra_Approver). */
export function acceptanceAtErp(activity: TradeActivity, data: ActivityRoutingData, asOf: IsoDateTime): ActivityAcceptance {
  return {
    required: principalAcceptanceRequired(activity.tradeActivity),
    disputeApproverIds: disputeApproverChain(activity, 3, data, asOf).personIds,
    disputeExtraApproverIds: disputeApproverChain(activity, 4, data, asOf).personIds,
    outcome: null, disputeReason: null, disputeRouteTo: null, requiresExtraApproval: false, disputeSlaDays: null, disputeResponse: null, decidedById: null, decidedAt: null
  };
}

/** The active route for a reason; Other covers a reason with no row. */
export function disputeRouteFor(routes: readonly DisputeRoute[], reason: DisputeRouteReason): DisputeRoute | undefined {
  const active = routes.filter((r) => r.active);
  return active.find((r) => r.reason === reason) ?? active.find((r) => r.reason === "not_in_plan");
}

export interface PrincipalDisputePlan {
  /** The dispute step, then the extra approval when the route asks for it. */
  stages: ActivityStageCode[];
  routeTo: DisputeRouting["routeTo"];
  requiresExtraApproval: boolean;
  slaDays: number;
  /** Set when a Level 3 route resolved nobody and was sent to Finance. */
  redirected: string | null;
}

/**
 * The steps a principal dispute runs (D59): Finance → ACT.P_DISPUTE, Initiator → ACT.P_DISPUTE_INIT, Level 3 →
 * ACT.P_DISPUTE_L3 (sent to Finance, saying so, when nobody resolves), plus ACT.P_DISPUTE_EXTRA when the route asks.
 */
export function principalDisputePlan(route: DisputeRoute, acceptance: Pick<ActivityAcceptance, "disputeApproverIds">): PrincipalDisputePlan {
  let routeTo = route.routeTo;
  let redirected: string | null = null;
  if (routeTo === "level_3" && acceptance.disputeApproverIds.length === 0) {
    routeTo = "finance";
    redirected = "No level 3 approver resolves for this activity: the dispute goes to Finance.";
  }
  const first: ActivityStageCode = routeTo === "finance" ? "ACT.P_DISPUTE" : routeTo === "initiator" ? "ACT.P_DISPUTE_INIT" : "ACT.P_DISPUTE_L3";
  return { stages: route.requiresExtraApproval ? [first, "ACT.P_DISPUTE_EXTRA"] : [first], routeTo, requiresExtraApproval: route.requiresExtraApproval, slaDays: route.slaDays, redirected };
}

/** A dispute step responds ("Dispute settled") and returns to principal acceptance, where the principal decides again. */
export const stageAfterDisputeStep = (from: ActivityStageCode, plan: Pick<PrincipalDisputePlan, "stages">): ActivityStageCode => {
  const i = plan.stages.indexOf(from);
  return i >= 0 && i < plan.stages.length - 1 ? plan.stages[i + 1] : "ACT.P_ACCEPT";
};

/** The principal's decision at ACT.P_ACCEPT: a dispute needs a reason. */
export function checkAcceptanceDecision(outcome: "accepted" | "disputed", reason: string | null): string[] {
  return outcome === "disputed" && (reason ?? "").trim() === "" ? ["A dispute needs a reason."] : [];
}

/**
 * A customer dispute's route (D59): the route's owner and SLA, shown and notified; the Claims Analyst resolves.
 * Finance → the Commercial Finance queue; Initiator → the activity's initiator; Level 3 → the dispute approver chain.
 */
export function customerDisputeRouting(d: Pick<Dispute, "reason">, routes: readonly DisputeRoute[], activity: TradeActivity | null, data: ActivityRoutingData, asOf: IsoDateTime): DisputeRouting | null {
  const route = disputeRouteFor(routes, d.reason);
  if (route === undefined) return null;
  const base = { routeId: route.id, reason: route.reason, routeTo: route.routeTo, requiresExtraApproval: route.requiresExtraApproval, category: route.category, slaDays: route.slaDays };
  if (route.routeTo === "initiator" && activity !== null) return { ...base, ownerIds: [activity.ownerId], ownerRole: null, ownerNote: "The activity's initiator." };
  if (route.routeTo === "level_3" && activity !== null) {
    const chain = disputeApproverChain(activity, 3, data, asOf);
    if (chain.personIds.length > 0) return { ...base, ownerIds: chain.personIds, ownerRole: null, ownerNote: chain.note };
    return { ...base, ownerIds: [], ownerRole: "finance", ownerNote: chain.note };
  }
  return { ...base, ownerIds: [], ownerRole: "finance", ownerNote: activity === null && route.routeTo !== "finance" ? "No activity to route by: the Commercial Finance queue." : "The Commercial Finance queue." };
}

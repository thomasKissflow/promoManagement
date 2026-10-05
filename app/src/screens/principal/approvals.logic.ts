// The principal's Approvals (rebase T2.4, design v2 §2.4 ACT.PRE / ACT.PRINCIPAL, §5 Principal row): the activities
// waiting on this principal (the pre-plan agreement where its checkpoint asks for one, and approval after the internal
// levels), what it co-funds, the internal approvals already on record, and what it returned to the distributor. The UI
// filters the role queue to the principal's own activities (D36: the Kissflow assignee is the Principal role).
import { isTradeActivity } from "@/domain/engines";
import type { Id, TradeActivity, World } from "@/domain/types";
import { actingAs, activityRoute, spineOf, stageLabel, type ActingAs, type ActivityRouteView, type ActivityViewSlice, type SpineStep } from "../shared/activity.logic";

export const PRINCIPAL_APPROVAL_KEYS = [
  "promotions", "promotionLines", "people", "retailPartners", "principals", "brands", "mechanics", "supportEnvelopes", "claims", "claimLines", "settlements",
  "approvalRules", "approverDirectory", "delegations", "stageMap", "policySettings", "salesUnits", "legalEntities", "activityTypes", "notificationLog", "notificationRules"
] as const;

export interface PrincipalQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  cofundingPct: number | null;
  /** This principal's share at the co-funding rate, excluding tax. */
  share: number;
  /** "Pre-plan agreement" or "Approval after the internal levels". */
  step: string;
  waitingSince: string | null;
}

export interface PrincipalSelection {
  activity: TradeActivity;
  partnerName: string;
  brandName: string;
  stepLabel: string;
  atPrincipal: boolean;
  /** The pre-plan agreement (ACT.PRE): agree or send back, rather than approve or dispute. */
  prePlan: boolean;
  share: number;
  mix: Array<{ mechanic: string; spend: number }>;
  route: ActivityRouteView;
  spine: SpineStep[];
  acting: ActingAs | null;
  /** A dispute from this principal on record (the return loop). */
  dispute: { reason: string; at: string; byName: string } | null;
}

export interface PrincipalApprovalsView {
  principalName: string;
  queue: PrincipalQueueItem[];
  returned: PrincipalQueueItem[];
  approved: PrincipalQueueItem[];
  selectedId: Id | null;
  selected: PrincipalSelection | null;
  stats: { awaiting: number; share: number; returned: number; approved: number };
}

type Slice = ActivityViewSlice & Pick<World, "mechanics">;

const share = (p: TradeActivity) => Math.round(p.plannedSpend * (p.tradeActivity.cofundingPct ?? 0)) / 100;

function item(w: Slice, p: TradeActivity): PrincipalQueueItem {
  const code = p.tradeActivity.stageCode;
  return {
    id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, amount: p.plannedSpend, cofundingPct: p.tradeActivity.cofundingPct, share: share(p),
    step: code === "ACT.PRE" ? "Pre-plan agreement" : code === "ACT.PRINCIPAL_RET" ? "Returned to the distributor" : code === "ACT.PRINCIPAL" ? "Approval after the internal levels" : stageLabel(w, code),
    waitingSince: p.tradeActivity.stageEnteredAt
  };
}

export function principalApprovalsView(w: Slice, principalId: Id, id: Id | undefined, sessionPersonId: Id, asOf: string): PrincipalApprovalsView {
  const own = w.promotions.filter(isTradeActivity).filter((p) => p.principalId === principalId);
  const waiting = own.filter((p) => p.tradeActivity.stageCode === "ACT.PRINCIPAL" || p.tradeActivity.stageCode === "ACT.PRE");
  const returned = own.filter((p) => p.tradeActivity.stageCode === "ACT.PRINCIPAL_RET" && p.tradeActivity.principalDecision?.outcome === "disputed");
  const approved = own.filter((p) => p.tradeActivity.principalDecision?.outcome === "approved" && p.tradeActivity.stageCode !== "ACT.CANCELLED");
  const byAge = (a: TradeActivity, b: TradeActivity) => (a.tradeActivity.stageEnteredAt ?? "").localeCompare(b.tradeActivity.stageEnteredAt ?? "") || a.id.localeCompare(b.id);
  const queue = [...waiting].sort(byAge).map((p) => item(w, p));
  const selectedId = id ?? queue[0]?.id ?? null;
  const p = own.find((x) => x.id === selectedId);
  let selected: PrincipalSelection | null = null;
  if (p !== undefined) {
    const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
    const mechanics = [...new Set(lines.map((l) => l.mechanicId))];
    const d = p.tradeActivity.principalDecision;
    const code = p.tradeActivity.stageCode;
    selected = {
      activity: p,
      partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
      brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
      stepLabel: stageLabel(w, code),
      atPrincipal: code === "ACT.PRINCIPAL" || code === "ACT.PRE",
      prePlan: code === "ACT.PRE",
      share: share(p),
      mix: mechanics.map((m) => ({ mechanic: w.mechanics.find((x) => x.id === m)?.shortName ?? m, spend: lines.filter((l) => l.mechanicId === m).reduce((a, l) => a + l.plannedSpend, 0) })),
      route: activityRoute(p, w, asOf),
      spine: spineOf(p, w),
      acting: code === "ACT.PRINCIPAL" || code === "ACT.PRE" ? actingAs(p, w, sessionPersonId) : null,
      dispute: d !== null && d.outcome === "disputed" ? { reason: d.reason ?? "", at: d.at, byName: w.people.find((x) => x.id === d.byId)?.name ?? d.byId } : null
    };
  }
  return {
    principalName: w.principals.find((x) => x.id === principalId)?.name ?? principalId,
    queue,
    returned: returned.map((x) => item(w, x)),
    approved: approved.map((x) => item(w, x)),
    selectedId,
    selected,
    stats: { awaiting: queue.length, share: queue.reduce((a, q) => a + q.share, 0), returned: returned.length, approved: approved.length }
  };
}

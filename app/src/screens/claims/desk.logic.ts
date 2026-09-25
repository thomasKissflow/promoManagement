// The Claims desk's view model: the exception queue ranked by value at risk (2C engine, computed now), the desk's
// figures from records, and the stored agent decisions shown as records "at the time of the run".
import { claimCycle, exceptionQueue, undecidedAmount, type ExceptionItem } from "@/domain/engines";
import { type AgentRun, type Dispute, type MatchResult, type World } from "@/domain/types";
import { DAY_MS } from "@/lib/time";
import { overnightWork, type OvernightWork } from "../shared/agentActivity.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const DESK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "disputes",
  "scorecards", "matchResults", "agentRuns", "retailPartners", "principals"
] as const;
export type DeskSlice = Pick<World, (typeof DESK_KEYS)[number]>;

export const OPEN_DISPUTE: ReadonlySet<string> = new Set(["raised", "with_retailer", "responded"]);
/** A dispute's SLA is "at risk" from this long before it falls due. */
export const SLA_WARNING_MS = 2 * DAY_MS;

// Re-exported so downstream screen modules share one import (the 2C engine is the source, not a screen redefinition).
export { undecidedAmount };

export interface DeskException extends ExceptionItem {
  partnerName: string;
  description: string;
  /** The Exception Queue Worker's stored run on this line, if it escalated it. */
  escalation: AgentRun | null;
}

export interface DeskView {
  exceptions: DeskException[];
  valueAtRisk: number;
  openClaimValue: number;
  openClaims: number;
  cycleDays: number | null;
  /** Share of settled value the Straight-Through Settler settled (stored settlements). */
  straightThrough: number | null;
  openDisputedValue: number;
  openDisputes: number;
  slaAtRisk: number;
  slaPast: number;
  /** Open disputes, the soonest reply due first. */
  disputesBySla: Array<{ dispute: Dispute; party: string; clock: SlaClock }>;
  overnight: OvernightWork;
}

/**
 * `asOf` drives the live desk figures (SLA clocks, the exception queue). `realAsOf` is the un-forwarded clock
 * (M9/D70): the overnight agent strip summarises activity from before the demo, so a presenter fast-forward must
 * not empty or misdate it.
 */
export function deskView(w: DeskSlice, asOf: string, realAsOf: string): DeskView {
  const queue = exceptionQueue(w);
  const partner = (id: string) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
  const exceptions = queue.map((x) => {
    // The line's latest match decides, as in the 2B summary counts: a later re-match replaces an old escalation.
    const latest = w.matchResults.filter((m) => m.claimLineId === x.claimLineId).reduce<MatchResult | null>((a, m) => (a === null || m.matchedAt >= a.matchedAt ? m : a), null);
    const run = latest?.agentDecision === "escalated" ? latest.agentRunId : null;
    return { ...x, partnerName: partner(x.partnerId), description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId, escalation: w.agentRuns.find((r) => r.id === run) ?? null };
  });
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const openLines = w.claimLines.filter((l) => live.has(l.claimId) && undecidedAmount(l) > 0);
  const settled = w.settlements.filter((s) => s.status !== "reversed");
  const settledTotal = settled.reduce((a, s) => a + s.amount, 0);
  const byAgent = settled.filter((s) => s.approvedBy.kind === "agent").reduce((a, s) => a + s.amount, 0);
  const open = w.disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const now = Date.parse(asOf);
  return {
    exceptions,
    valueAtRisk: queue.reduce((a, x) => a + x.valueAtRisk, 0),
    openClaimValue: openLines.reduce((a, l) => a + undecidedAmount(l), 0),
    openClaims: new Set(openLines.map((l) => l.claimId)).size,
    cycleDays: claimCycle(w).averageDays,
    straightThrough: settledTotal > 0 ? byAgent / settledTotal : null,
    openDisputedValue: open.reduce((a, d) => a + d.amount, 0),
    openDisputes: open.length,
    slaAtRisk: open.filter((d) => Date.parse(d.slaDueAt) - now <= SLA_WARNING_MS).length,
    slaPast: open.filter((d) => Date.parse(d.slaDueAt) < now).length,
    disputesBySla: [...open]
      .sort((a, b) => a.slaDueAt.localeCompare(b.slaDueAt))
      .map((d) => ({ dispute: d, party: d.partnerId !== null ? partner(d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"), clock: slaClock(d.slaDueAt, asOf) })),
    overnight: overnightWork(w, realAsOf)
  };
}

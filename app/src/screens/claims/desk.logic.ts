// The Claims desk on the new spine (rebase T3.4, design v2 §5 Claims Analyst): the exception queue ranked by value at
// risk (2C engine, computed now, deductions at intake left out until they are matched), the deductions still to work,
// the activities at finance review (the desk's link to the finance review queue, D84), the claim cycle from the line
// decisions of record, the share the Straight-Through Settler cleared for posting (D55: line decisions, it never posts),
// open disputes by reply due, and the stored agent decisions shown as records "at the time of the run".
import { activityGroup, claimCycleFromDecisions, exceptionQueue, isTradeActivity, undecidedAmount, type ExceptionItem } from "@/domain/engines";
import { type AgentRun, type Dispute, type MatchResult, type World } from "@/domain/types";
import { DAY_MS } from "@/lib/time";
import { overnightWork, type OvernightWork } from "../shared/agentActivity.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const DESK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "disputes",
  "scorecards", "matchResults", "agentRuns", "retailPartners", "principals", "stageMap"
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

/** An activity at finance review or out in its rework (the finance review desk holds it). */
export interface DeskFinanceItem {
  id: string;
  name: string;
  partnerName: string;
  /** The current step, or each open arm of the rework. */
  steps: string[];
  claimed: number;
}

export interface DeskView {
  exceptions: DeskException[];
  valueAtRisk: number;
  /** Deductions at intake, matching or close, and what they deduct. */
  openDeductions: { count: number; amount: number; atIntake: number };
  /** Undecided on the lines of live deductions (for the all-clear). */
  undecidedValue: number;
  financeQueue: DeskFinanceItem[];
  cycleDays: number | null;
  /** Share of accepted deduction value the Straight-Through Settler cleared for posting (line decisions of record, D55). */
  clearedBySettler: number | null;
  clearedAmount: number;
  openDisputedValue: number;
  openDisputes: number;
  slaAtRisk: number;
  slaPast: number;
  /** Open disputes, the soonest reply due first. */
  disputesBySla: Array<{ dispute: Dispute; party: string; clock: SlaClock }>;
  overnight: OvernightWork;
}

const ARM_STAGES = new Set(["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"]);

/**
 * `asOf` drives the live desk figures (SLA clocks, the exception queue). `realAsOf` is the un-forwarded clock
 * (M9/D70): the overnight agent strip summarises activity from before the demo, so a presenter fast-forward must
 * not empty or misdate it.
 */
export function deskView(w: DeskSlice, asOf: string, realAsOf: string): DeskView {
  const queue = exceptionQueue(w);
  const partner = (id: string) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
  const label = (code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
  const exceptions = queue.map((x) => {
    // The line's latest match decides, as in the 2B summary counts: a later re-match replaces an old escalation.
    const latest = w.matchResults.filter((m) => m.claimLineId === x.claimLineId).reduce<MatchResult | null>((a, m) => (a === null || m.matchedAt >= a.matchedAt ? m : a), null);
    const run = latest?.agentDecision === "escalated" ? latest.agentRunId : null;
    return { ...x, partnerName: partner(x.partnerId), description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId, escalation: w.agentRuns.find((r) => r.id === run) ?? null };
  });
  // The Phase 4 claim loop has its own queue on Deductions (D131): its deductions are not the desk's line work.
  const live = w.claims.filter((c) => c.status !== "void" && c.deduction?.claimRoute == null);
  const liveIds = new Set(live.map((c) => c.id));
  const open = live.filter((c) => c.deduction !== undefined && c.deduction.stageCode !== "DED.DONE" && c.deduction.stageCode !== "DED.WRITEOFF");
  const lines = w.claimLines.filter((l) => liveIds.has(l.claimId));
  const decided = lines.filter((l) => l.match?.decidedBy !== null && l.match?.decidedBy !== undefined && l.acceptedAmount > 0);
  const decidedValue = decided.reduce((a, l) => a + l.acceptedAmount, 0);
  const byAgent = decided.filter((l) => l.match?.decidedBy?.kind === "agent").reduce((a, l) => a + l.acceptedAmount, 0);
  const openDisputes = w.disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const now = Date.parse(asOf);
  return {
    exceptions,
    valueAtRisk: queue.reduce((a, x) => a + x.valueAtRisk, 0),
    openDeductions: { count: open.length, amount: open.reduce((a, c) => a + (c.deduction?.statementAmount ?? 0), 0), atIntake: open.filter((c) => c.deduction?.stageCode === "DED.INTAKE").length },
    undecidedValue: lines.reduce((a, l) => a + undecidedAmount(l), 0),
    financeQueue: w.promotions
      .filter((p) => isTradeActivity(p) && activityGroup(p) === "finance")
      .map((p) => {
        const ta = p.tradeActivity;
        const arms = (ta?.finance.openArms ?? []).filter((c) => ARM_STAGES.has(c));
        return { id: p.id, name: p.name, partnerName: partner(p.partnerId), steps: (arms.length > 0 ? arms : [ta?.stageCode ?? "ACT.FIN"]).map(label), claimed: ta?.finance.claimTotalGross ?? ta?.deduction.deductionClaimAmount ?? 0 };
      }),
    cycleDays: claimCycleFromDecisions(w).averageDays,
    clearedBySettler: decidedValue > 0 ? byAgent / decidedValue : null,
    clearedAmount: byAgent,
    openDisputedValue: openDisputes.reduce((a, d) => a + d.amount, 0),
    openDisputes: openDisputes.length,
    slaAtRisk: openDisputes.filter((d) => Date.parse(d.slaDueAt) - now <= SLA_WARNING_MS).length,
    slaPast: openDisputes.filter((d) => Date.parse(d.slaDueAt) < now).length,
    disputesBySla: [...openDisputes]
      .sort((a, b) => a.slaDueAt.localeCompare(b.slaDueAt))
      .map((d) => ({ dispute: d, party: d.partnerId !== null ? partner(d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"), clock: slaClock(d.slaDueAt, asOf) })),
    overnight: overnightWork(w, realAsOf)
  };
}

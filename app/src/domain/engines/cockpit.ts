// The four pilot metrics on the Executive cockpit (BRD §11), computed from records only.
import type { AgentPolicy, Claim, Id, Promotion, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { defaultAgentPolicy } from "./agents/policy";
import { settleOrEscalate } from "./agents/settler";
import { lineAnomalies } from "./anomalies";
import { daysBetween, round, sum, undecidedAmount } from "./common";
import { finalApprovalAt } from "./decisionRecord";
import { matchClaimLine, type LineMatch, type MatchWorld } from "./matching";
import { hasApproval } from "./stagePredicates";

export type CockpitWorld = MatchWorld & Pick<World, "settlements" | "disputes" | "scorecards" | "skus">;

export const PILOT_TARGETS = { claimCycleDays: 5, evidenceCoverage: 1, reviewedBeforeNext: 0.8 } as const;

/** Money at risk on a line awaiting a decision: the largest of what the gate holds, the over-tolerance variance and the anomalies, never more than is undecided. */
export function valueAtRisk(match: LineMatch, anomalyAmounts: readonly number[], undecided: number): number {
  const variance = match.calc.withinTolerance ? 0 : Math.max(0, match.calc.variance);
  return round(Math.min(undecided, Math.max(match.gate.heldAmount, variance, ...anomalyAmounts, 0)), 2);
}

export interface ExceptionItem {
  claimLineId: Id;
  claimId: Id;
  partnerId: Id;
  valueAtRisk: number;
  confidence: number;
  /** The match and anomaly facts, then any Settler reason they do not already state (so a clean line held by policy still says why). */
  reasons: string[];
  /** Why the Straight-Through Settler would not settle the line, exactly as it says it. */
  settlerReasons: string[];
}

export interface ExceptionQueueOptions {
  /** The Straight-Through Settler's policy from the Agent console; its POLICY_DEFAULTS when omitted. */
  settlerPolicy?: AgentPolicy;
}

/**
 * Lines awaiting a decision that the Straight-Through Settler would not settle, ranked by value at risk (the Claims
 * desk and the cockpit list). A line is an exception unless settleOrEscalate would settle it, so the queue and the
 * Settler agree on every condition: the four checks, anomalies, the value limit, minConfidence and the evidence gate.
 */
export function exceptionQueue(w: CockpitWorld, opts: ExceptionQueueOptions = {}): ExceptionItem[] {
  const policy = opts.settlerPolicy ?? defaultAgentPolicy("straight_through_settler");
  const out: ExceptionItem[] = [];
  for (const l of w.claimLines) {
    const claim = w.claims.find((c) => c.id === l.claimId);
    const open = undecidedAmount(l);
    // A deduction still at intake has not been matched yet: it is not an exception (D65, D75).
    if (claim === undefined || !inCockpitScope(claim) || open <= 0) continue;
    const m = matchClaimLine(w, l.id);
    const anomalies = lineAnomalies(w, l.id);
    const settler = settleOrEscalate({ match: m, anomalies, undecidedAmount: open, policy });
    if (settler.action === "settle") continue;
    const facts = [...m.reasons, ...anomalies.map((a) => a.message)];
    out.push({
      claimLineId: l.id,
      claimId: l.claimId,
      partnerId: claim.partnerId,
      valueAtRisk: valueAtRisk(m, anomalies.map((a) => a.amount), open),
      confidence: m.confidence,
      reasons: [...facts, ...settler.reasons.filter((r) => !facts.includes(r))],
      settlerReasons: settler.reasons
    });
  }
  return out.sort((a, b) => b.valueAtRisk - a.valueAtRisk || a.claimLineId.localeCompare(b.claimLineId));
}

/**
 * Over-claims caught per retail partner: value challenged on decided lines (disputed, recovered, written off) plus the
 * value at risk on lines still awaiting a decision. Optional window on the claim's receivedAt (inclusive ISO bounds).
 */
export function overClaimsByPartner(w: CockpitWorld, range: { from?: string; to?: string } = {}, opts: ExceptionQueueOptions = {}): Array<{ partnerId: Id; amount: number }> {
  const acc = new Map<Id, number>();
  const queue = new Map(exceptionQueue(w, opts).map((x) => [x.claimLineId, x.valueAtRisk]));
  for (const c of w.claims.filter((x) => x.status !== "void" && (range.from === undefined || x.receivedAt >= range.from) && (range.to === undefined || x.receivedAt <= range.to))) {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const amount = sum(lines.map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount + (queue.get(l.id) ?? 0)));
    acc.set(c.partnerId, (acc.get(c.partnerId) ?? 0) + amount);
  }
  return [...acc.entries()].map(([partnerId, amount]) => ({ partnerId, amount: round(amount, 2) })).sort((a, b) => b.amount - a.amount || a.partnerId.localeCompare(b.partnerId));
}

export interface ClaimCycle {
  /** Mean days from receipt to the last line decision, over fully decided claims; null when none. */
  averageDays: number | null;
  claims: Array<{ claimId: Id; days: number }>;
  /** Claims still waiting for a decision on at least one line. */
  openClaimIds: Id[];
}

/**
 * A line is decided when nothing on it is undecided and its accepted amount is settled. Its decision time is the
 * latest of its settlement allocations and the disputes raised on it (acceptance is recorded by settling).
 */
export function claimCycle(w: Pick<World, "claims" | "claimLines" | "settlements" | "disputes">): ClaimCycle {
  const live = w.settlements.filter((s) => s.status !== "reversed");
  const out: ClaimCycle = { averageDays: null, claims: [], openClaimIds: [] };
  for (const c of w.claims.filter((x) => x.status !== "void" && !inClaimLoop(x))) {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const times: string[] = [];
    let open = lines.length === 0;
    for (const l of lines) {
      const allocs = live.flatMap((s) => s.allocations.filter((a) => a.lineId === l.id).map((a) => ({ at: s.approvedAt, amount: a.amount })));
      if (undecidedAmount(l) > 0 || sum(allocs.map((a) => a.amount)) < l.acceptedAmount) open = true;
      times.push(...allocs.map((a) => a.at), ...w.disputes.filter((d) => d.claimLineId === l.id).map((d) => d.raisedAt));
    }
    const last = [...times].sort().at(-1);
    if (open || last === undefined) out.openClaimIds.push(c.id);
    else out.claims.push({ claimId: c.id, days: round(daysBetween(c.receivedAt, last), 2) });
  }
  out.averageDays = out.claims.length === 0 ? null : round(sum(out.claims.map((x) => x.days)) / out.claims.length, 1);
  return out;
}

/**
 * A deduction routed to the sales unit claim (Phase 4, Claim_Route Sales unit) is decided by its claim and its close
 * outcome, not line by line: it stays out of the line-decision metrics (the Settler's sweep, exceptions, awaiting, the
 * cockpit, the desk and the money trail), as a deduction at intake does (D65); it has its own queues (D131).
 */
export const inClaimLoop = (c: Pick<Claim, "deduction">): boolean => c.deduction?.claimRoute != null;

/** D65: cockpit metrics count live deductions from matching on; a deduction still at intake is not in them yet (nor one in the claim loop, D131). */
export const inCockpitScope = (c: Pick<Claim, "status" | "deduction">): boolean => c.status !== "void" && c.deduction?.stageCode !== "DED.INTAKE" && !inClaimLoop(c);

/**
 * The claim cycle on the new spine (T3.2-09): from receipt to the last line decision of record (Decided_At: the Settler's
 * clearing or the analyst's decision, else the dispute's raise time), over deductions in cockpit scope whose every line is
 * decided. The seed's decision times are the legacy settlement and dispute times, so it reads what claimCycle reads.
 */
export function claimCycleFromDecisions(w: Pick<World, "claims" | "claimLines">): ClaimCycle {
  const out: ClaimCycle = { averageDays: null, claims: [], openClaimIds: [] };
  for (const c of w.claims.filter(inCockpitScope)) {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const times = lines.map((l) => l.match?.decidedAt ?? null);
    const last = times.every((t): t is string => t !== null) ? [...times].sort().at(-1) : undefined;
    if (lines.length === 0 || last === undefined) out.openClaimIds.push(c.id);
    else out.claims.push({ claimId: c.id, days: round(daysBetween(c.receivedAt, last), 2) });
  }
  out.averageDays = out.claims.length === 0 ? null : round(sum(out.claims.map((x) => x.days)) / out.claims.length, 1);
  return out;
}

export interface EvidenceCoverage {
  /** Claimed value backed by proof ÷ claimed value, over live claims. */
  share: number;
  claimed: number;
  proven: number;
  held: number;
}

/** Evidence coverage over the deductions in cockpit scope (D65: a deduction at intake does not count yet). */
export const evidenceCoverageInScope = (w: MatchWorld): EvidenceCoverage => evidenceCoverage({ ...w, claims: w.claims.filter(inCockpitScope) });

/** "% of spend with evidence": how much of what retail partners claimed is backed by the proof its mechanic needs. */
export function evidenceCoverage(w: MatchWorld): EvidenceCoverage {
  const live = new Set(w.claims.filter((c) => c.status !== "void" && !inClaimLoop(c)).map((c) => c.id));
  const matches = w.claimLines.filter((l) => live.has(l.claimId)).map((l) => matchClaimLine(w, l.id));
  const claimed = sum(w.claimLines.filter((l) => live.has(l.claimId)).map((l) => l.claimedAmount));
  const held = round(sum(matches.map((m) => m.gate.heldAmount)), 2);
  return { share: claimed > 0 ? round((claimed - held) / claimed, 4) : 1, claimed, proven: round(claimed - held, 2), held };
}

export interface CaughtBeforePayment {
  /** Value stopped by a line dispute before it was paid (all dispute states). */
  caught: number;
  /** Of which the retail partner conceded: money kept. */
  recovered: number;
  writtenOff: number;
  disputeIds: Id[];
}

/** Line disputes and conceded amounts on live claims (a void claim's lines never count). */
export function caughtBeforePayment(w: Pick<World, "claims" | "claimLines" | "disputes">): CaughtBeforePayment {
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const lines = w.claimLines.filter((l) => live.has(l.claimId));
  const lineIds = new Set(lines.map((l) => l.id));
  const lineDisputes = w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId));
  return {
    caught: sum(lineDisputes.map((d) => d.amount)),
    recovered: sum(lines.map((l) => l.recoveredAmount)),
    writtenOff: sum(lines.map((l) => l.writtenOffAmount)),
    disputeIds: lineDisputes.map((d) => d.id)
  };
}

export interface ReviewedBeforeNext {
  /** Reviewed in time ÷ due; null when nothing is due yet. */
  share: number | null;
  due: Array<{ promotionId: Id; nextId: Id; nextApprovedAt: string; reviewedAt: string | null; inTime: boolean }>;
}

/**
 * BR11 as a metric: for each promotion that has ended, its next cycle is the first later proposal for the same retail
 * partner sharing a mechanic, created after its last day and since approved. It counts as reviewed in time when its
 * scorecard was finalised no later than that approval.
 */
export function reviewedBeforeNext(w: Pick<World, "promotions" | "scorecards" | "activity">, asOf: string): ReviewedBeforeNext {
  const ended = w.promotions.filter((p) => hasApproval(p) && daysBetween(p.end, asOf) >= 1);
  const due: ReviewedBeforeNext["due"] = [];
  for (const p of ended) {
    const next = w.promotions
      .filter((q) => q.id !== p.id && q.partnerId === p.partnerId && q.createdAt >= addDays(p.end, 1) && q.mechanicIds.some((m) => p.mechanicIds.includes(m)))
      // The next cycle's approval is its last approval-phase decision of record: on the spine the principal's approval or its last level (D113).
      .map((q) => ({ q, at: finalApprovalAt(q, w) }))
      .filter((x): x is { q: Promotion; at: string } => x.at !== null && x.at <= asOf)
      .sort((a, b) => a.at.localeCompare(b.at))[0];
    if (next === undefined) continue;
    const sc = w.scorecards.find((s) => s.promotionId === p.id && s.status === "final");
    const reviewedAt = sc?.finalisedAt ?? null;
    due.push({ promotionId: p.id, nextId: next.q.id, nextApprovedAt: next.at, reviewedAt, inTime: reviewedAt !== null && reviewedAt <= next.at });
  }
  return { share: due.length === 0 ? null : round(due.filter((d) => d.inTime).length / due.length, 4), due };
}

export interface PilotMetrics {
  claimCycleDays: number | null;
  evidenceCoverage: number;
  caughtBeforePayment: number;
  reviewedBeforeNext: number | null;
  recovered: number;
}

export function pilotMetrics(w: CockpitWorld & Pick<World, "activity">, asOf: string): PilotMetrics {
  const caught = caughtBeforePayment(w);
  return { claimCycleDays: claimCycleFromDecisions(w).averageDays, evidenceCoverage: evidenceCoverageInScope(w).share, caughtBeforePayment: caught.caught, reviewedBeforeNext: reviewedBeforeNext(w, asOf).share, recovered: caught.recovered };
}

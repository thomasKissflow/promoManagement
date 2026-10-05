// What the agents did overnight, from the stored Agent Run records (records, not re-derived decisions).
import { AGENTS, type AgentRun, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";

/** "Overnight" = since 18:00 on the previous Dubai day, so the sentence holds whatever time the demo runs. */
export function overnightSince(asOf: string): string {
  return toDubaiIso(Date.parse(`${asOf.slice(0, 10)}T18:00:00+04:00`) - DAY_MS);
}

export interface OvernightWork {
  since: string;
  /** Runs in the window, newest first. */
  runs: AgentRun[];
  intakeClaims: number;
  /** Deduction lines the Straight-Through Settler cleared for posting in the window (its line decisions of record, D55). */
  clearedLines: number;
  clearedAmount: number;
  escalated: number;
  /** e.g. "Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue". */
  sentence: string;
}

const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/**
 * The overnight strip (Act 1). The Settler's share comes from the line decisions it recorded overnight (PG Claim Line
 * Decided_By = the agent, D55): it clears lines for posting; posting itself is a person's step (D29), so the copy never
 * says "settled" or "posted". A decision undone since then (no longer the Settler's) drops out.
 */
export function overnightWork(w: Pick<World, "agentRuns" | "claimLines" | "claims">, asOf: string): OvernightWork {
  const since = overnightSince(asOf);
  const runs = w.agentRuns.filter((r) => r.at >= since && r.at <= asOf).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const intake = runs.filter((r) => r.agent === "claim_intake" && r.outcome === "done");
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const cleared = w.claimLines.filter((l) => {
    const by = l.match?.decidedBy;
    const at = l.match?.decidedAt ?? null;
    return live.has(l.claimId) && by?.kind === "agent" && by.agent === "straight_through_settler" && at !== null && at >= since && at <= asOf && l.acceptedAmount > 0;
  });
  const clearedAmount = Math.round(cleared.reduce((a, l) => a + l.acceptedAmount, 0) * 100) / 100;
  const escalated = runs.filter((r) => r.agent === "exception_worker" && r.outcome === "escalated").length;
  const parts = [
    `${AGENTS.claim_intake.name} read ${plural(intake.length, "deduction", "deductions")}`,
    `${AGENTS.straight_through_settler.name} cleared ${plural(cleared.length, "line", "lines")} for posting (${formatAed(clearedAmount, { compact: true })})`,
    `${escalated} sent to the exception queue`
  ];
  return { since, runs, intakeClaims: intake.length, clearedLines: cleared.length, clearedAmount, escalated, sentence: parts.join(" · ") };
}

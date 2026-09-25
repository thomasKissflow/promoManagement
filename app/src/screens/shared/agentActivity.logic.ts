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
  settledLines: number;
  settledAmount: number;
  reversedSettlements: number;
  escalated: number;
  /** e.g. "Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue". */
  sentence: string;
}

const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function overnightWork(w: Pick<World, "agentRuns" | "settlements">, asOf: string): OvernightWork {
  const since = overnightSince(asOf);
  const runs = w.agentRuns.filter((r) => r.at >= since && r.at <= asOf).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const intake = runs.filter((r) => r.agent === "claim_intake" && r.outcome === "done");
  const settlerIds = new Set(runs.filter((r) => r.agent === "straight_through_settler" && r.outcome === "done").flatMap((r) => r.recordsTouched.filter((t) => t.kind === "settlement").map((t) => t.id)));
  const touched = w.settlements.filter((s) => settlerIds.has(s.id));
  const live = touched.filter((s) => s.status !== "reversed");
  const settledLines = live.reduce((a, s) => a + s.allocations.length, 0);
  const settledAmount = live.reduce((a, s) => a + s.amount, 0);
  const escalated = runs.filter((r) => r.agent === "exception_worker" && r.outcome === "escalated").length;
  const reversedSettlements = touched.length - live.length;
  const parts = [
    `${AGENTS.claim_intake.name} read ${plural(intake.length, "deduction", "deductions")}`,
    `${AGENTS.straight_through_settler.name} settled ${plural(settledLines, "line", "lines")} (${formatAed(settledAmount, { compact: true })})`,
    `${escalated} sent to the exception queue`
  ];
  if (reversedSettlements > 0) parts.push(`${plural(reversedSettlements, "settlement", "settlements")} reversed`);
  return { since, runs, intakeClaims: intake.length, settledLines, settledAmount, reversedSettlements, escalated, sentence: parts.join(" · ") };
}

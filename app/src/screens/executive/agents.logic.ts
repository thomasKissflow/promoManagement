// Executive's Agents (operations, EXPERIENCE §4.1 depth): a read-only overview of what the eight agents have done,
// from the stored Agent Run records (not re-derived decisions). Run and edit controls live on Admin's Agent console;
// this screen only reads. "Value involved" is the one honest amount a run's own touched records carry: it never
// sums different measures together (a claim total and its lines, say), which would double-count the same money.
import { AGENT_KEYS, AGENTS, type AgentKey, type AgentRun, type RecordRef, type World } from "@/domain/types";

export const AGENT_ACTIVITY_KEYS = ["agentRuns", "claims", "claimLines", "settlements", "promotions", "promotionLines", "disputes", "claimPacks"] as const;
export type AgentActivitySlice = Pick<World, (typeof AGENT_ACTIVITY_KEYS)[number]>;

export interface AgentCardSummary {
  key: AgentKey;
  name: string;
  tag: (typeof AGENTS)[AgentKey]["tag"];
  runs: number;
  lastRunAt: string | null;
  actionsTaken: number;
  valueInvolved: number;
  escalated: number;
  undone: number;
}

export interface RecentRun {
  run: AgentRun;
  value: number;
  /** Where the run's record opens for the Executive, when it touched a claim or a promotion; null otherwise. */
  claimId: string | null;
  promotionId: string | null;
}

export interface AgentActivityView {
  cards: AgentCardSummary[];
  recent: RecentRun[];
  totals: { runs: number; escalated: number; undone: number; valueInvolved: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** The one amount a run's touched records carry, in the order that best avoids double-counting the same money. */
export function runValue(run: Pick<AgentRun, "recordsTouched">, w: AgentActivitySlice): number {
  const has = (kind: RecordRef["kind"]) => run.recordsTouched.filter((t) => t.kind === kind);
  const settlement = has("settlement")[0];
  if (settlement !== undefined) return w.settlements.find((s) => s.id === settlement.id)?.amount ?? 0;
  const dispute = has("dispute")[0];
  if (dispute !== undefined) return w.disputes.find((d) => d.id === dispute.id)?.amount ?? 0;
  const claim = has("claim")[0];
  if (claim !== undefined) return w.claims.find((c) => c.id === claim.id)?.documentTotal ?? 0;
  const promotion = has("promotion")[0];
  if (promotion !== undefined) return w.promotions.find((p) => p.id === promotion.id)?.plannedSpend ?? 0;
  // Lines alone (the Settler's clearing touches only the lines it cleared, D55): every touched line counts once.
  const lines = has("claimLine");
  if (lines.length > 0) return sum(lines.map((t) => w.claimLines.find((l) => l.id === t.id)?.claimedAmount ?? 0));
  const promotionLine = has("promotionLine")[0];
  if (promotionLine !== undefined) return w.promotionLines.find((l) => l.id === promotionLine.id)?.plannedSpend ?? 0;
  const claimPack = has("claimPack")[0];
  if (claimPack !== undefined) return w.claimPacks.find((c) => c.id === claimPack.id)?.amount ?? 0;
  return 0;
}

/** The claim id a run's touched records resolve to (a claim, or a claim line's own claim), for a link on this screen. */
function claimIdOf(run: Pick<AgentRun, "recordsTouched">, w: AgentActivitySlice): string | null {
  const direct = run.recordsTouched.find((t) => t.kind === "claim");
  if (direct !== undefined) return direct.id;
  const line = run.recordsTouched.find((t) => t.kind === "claimLine");
  if (line === undefined) return null;
  return w.claimLines.find((l) => l.id === line.id)?.claimId ?? null;
}

function promotionIdOf(run: Pick<AgentRun, "recordsTouched">): string | null {
  return run.recordsTouched.find((t) => t.kind === "promotion")?.id ?? null;
}

export function agentActivityView(w: AgentActivitySlice): AgentActivityView {
  const cards: AgentCardSummary[] = AGENT_KEYS.map((key) => {
    const runs = w.agentRuns.filter((r) => r.agent === key).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
    return {
      key,
      name: AGENTS[key].name,
      tag: AGENTS[key].tag,
      runs: runs.length,
      lastRunAt: runs[0]?.at ?? null,
      actionsTaken: sum(runs.map((r) => r.actions.length)),
      valueInvolved: sum(runs.map((r) => runValue(r, w))),
      escalated: runs.filter((r) => r.outcome === "escalated").length,
      undone: runs.filter((r) => r.undoneAt !== null).length
    };
  }).sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));

  const recent: RecentRun[] = [...w.agentRuns]
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .map((run) => ({ run, value: runValue(run, w), claimId: claimIdOf(run, w), promotionId: promotionIdOf(run) }));

  return {
    cards,
    recent,
    totals: { runs: w.agentRuns.length, escalated: w.agentRuns.filter((r) => r.outcome === "escalated").length, undone: w.agentRuns.filter((r) => r.undoneAt !== null).length, valueInvolved: sum(cards.map((c) => c.valueInvolved)) }
  };
}

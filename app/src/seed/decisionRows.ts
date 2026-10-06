// Close fix (regress-02, live-01; D114): the seeded approval decisions get the activity rows the services write for a
// live decision. Slice S2/S3 stamped each level of record (Level_n_Approved_By / _On) and the principal's decision
// (Principal_Decision) but logged no row, so:
//   - a resubmit or a send-back, which clears the stamps that run again, lost the seeded decision from the Approver's
//     History, the average decision time and the approval trail (the rows are never cleared);
//   - live read a seeded level at the Date field's day (Level_n_Approved_On is a Date) and dated the principal's decision
//     at the last level's day, where Rehearsal holds the instant.
// This adds one activity.l<n>_approved row per level stamp and one activity.principal_approved / _disputed row per
// principal decision, at the stamp's instant, by the person of record (the same row a decision taken in the app logs).
// kf:rebase seed-s3 writes the same rows live. Ids continue after the seed's own and the stage-entry rows, so no
// existing row is renumbered, and the rows come after the stage-entry rows are placed (they change none of them).
import { isTradeActivity } from "@/domain/engines";
import type { ActivityEntry, World } from "@/domain/types";

/** The decision rows the world is missing (matched by item, action and instant), in time order, with the next ids. */
export function decisionRows(w: World): ActivityEntry[] {
  const key = (id: string, action: string, at: string) => `${id}|${action}|${Date.parse(at)}`;
  const have = new Set(w.activity.filter((a) => a.recordRef.kind === "promotion").map((a) => key(a.recordRef.id, a.action, a.at)));
  let n = Math.max(0, ...w.activity.map((a) => Number(/^ACT-(\d+)$/.exec(a.id)?.[1] ?? 0)));
  const due: Array<Omit<ActivityEntry, "id">> = [];
  for (const p of w.promotions.filter(isTradeActivity)) {
    const ta = p.tradeActivity;
    for (const slot of ta.levels) {
      if (slot.approvedById === null || slot.approvedAt === null) continue;
      const action = `activity.l${slot.level}_approved`;
      if (have.has(key(p.id, action, slot.approvedAt))) continue;
      due.push({ at: slot.approvedAt, actor: { kind: "human", personId: slot.approvedById }, action, recordRef: { kind: "promotion", id: p.id }, summary: `Approved level ${slot.level} of ${p.name}`, note: null });
    }
    const pd = ta.principalDecision;
    if (pd === null) continue;
    const action = pd.outcome === "approved" ? "activity.principal_approved" : "activity.principal_disputed";
    if (have.has(key(p.id, action, pd.at))) continue;
    due.push({
      at: pd.at, actor: { kind: "human", personId: pd.byId }, action, recordRef: { kind: "promotion", id: p.id },
      summary: pd.outcome === "approved" ? `The principal approved ${p.name}` : `The principal returned ${p.name} to the initiator`, note: pd.reason
    });
  }
  return due
    .sort((a, b) => a.at.localeCompare(b.at) || a.recordRef.id.localeCompare(b.recordRef.id) || a.action.localeCompare(b.action))
    .map((r) => ({ id: `ACT-${String(++n).padStart(4, "0")}`, ...r }));
}

/** Adds the missing decision rows at their place in time (the log stays in time order). Idempotent. */
export function withDecisionRows(w: World): void {
  const rows = decisionRows(w);
  if (rows.length === 0) return;
  w.activity = [...w.activity, ...rows].map((a, i) => ({ a, i })).sort((x, y) => x.a.at.localeCompare(y.a.at) || x.i - y.i).map((x) => x.a);
}

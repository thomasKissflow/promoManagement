// Controller note 1 (Phase 2 live gate, fixed at the T3.5 gate): Kissflow keeps no stage-entered field, so the reader
// takes stageEnteredAt from the latest activity-log row that moved the item (isStageMoveAction). Slice S2/S3 placed
// activities at their stage codes with a stageEnteredAt but logged no row for that move, so live read an older row
// (PRM-2026-0166: "5 days at this level" live, 2 in Rehearsal). This adds one "activity.stage_entered" row at each
// stageEnteredAt that no moving row already carries, by the actor the story gives that move; kf:rebase seed-s3 writes
// the same rows live. Ids continue after the seed's own (ACT-0119 on), so no existing row is renumbered.
import { isStageMoveAction, isTradeActivity } from "@/domain/engines";
import type { ActivityEntry, Actor, ActivityStageCode, TradeActivity, World } from "@/domain/types";
import { S3_FIN } from "./sliceS3";

const agent = (a: "deadline_shepherd"): Actor => ({ kind: "agent", agent: a });

const human = (personId: string): Actor => ({ kind: "human", personId });

/** Who the story says made the move into the stage. */
function moverOf(w: World, p: TradeActivity, code: ActivityStageCode): Actor {
  const ta = p.tradeActivity;
  if (code === "ACT.EXEC" || /^ACT\.L\d_OD$/.test(code)) return agent("deadline_shepherd"); // start-date confirmation; approval SLA
  if (code === "ACT.FIN" && p.id === S3_FIN.activityId) return human("ps-mariam"); // the analyst linked SQ-DN-3290 (S3)
  if ((code === "ACT.APPROVED" || code === "ACT.PRINCIPAL_RET") && ta.principalDecision !== null) return human(ta.principalDecision.byId);
  if (code === "ACT.READY") {
    const partner = w.retailPartners.find((r) => r.id === p.partnerId);
    if (partner !== undefined) return human(partner.contactId); // the customer accepted the terms
  }
  if (code === "ACT.REQ" && p.origin === "agent") return { kind: "agent", agent: "next_cycle_planner" }; // it drafted the item
  return human(p.ownerId);
}

const SAYS: Partial<Record<ActivityStageCode, string>> = {
  "ACT.EXEC": "the start date was confirmed",
  "ACT.FIN": "the deduction was linked",
  "ACT.APPROVED": "the principal approved",
  "ACT.PRINCIPAL_RET": "the principal returned it",
  "ACT.READY": "the customer accepted the terms",
  "ACT.ACCEPT": "the agreement was issued to the customer",
  "ACT.HOLD": "the customer asked to hold it",
  "ACT.REQ": "the draft was created"
};

/** The stage-entry rows the world is missing (same order and ids as `withStageEntryRows` adds them). */
export function stageEntryRows(w: World): ActivityEntry[] {
  const label = (code: ActivityStageCode) => w.stageMap.find((r) => r.stageCode === code && r.status === "active")?.label ?? code;
  let n = Math.max(0, ...w.activity.map((a) => Number(/^ACT-(\d+)$/.exec(a.id)?.[1] ?? 0)));
  const out: ActivityEntry[] = [];
  const due = w.promotions
    .filter(isTradeActivity)
    .filter((p) => p.tradeActivity.stageEnteredAt !== null)
    .filter((p) => {
      const last = w.activity.filter((a) => a.recordRef.kind === "promotion" && a.recordRef.id === p.id && isStageMoveAction(a.action)).map((a) => a.at).sort().at(-1);
      return last !== p.tradeActivity.stageEnteredAt;
    })
    .sort((a, b) => (a.tradeActivity.stageEnteredAt ?? "").localeCompare(b.tradeActivity.stageEnteredAt ?? "") || a.id.localeCompare(b.id));
  for (const p of due) {
    const code = p.tradeActivity.stageCode;
    const why = SAYS[code] ?? (/^ACT\.L\d_OD$/.test(code) ? "the approval passed its SLA" : null);
    n += 1;
    out.push({
      id: `ACT-${String(n).padStart(4, "0")}`, at: p.tradeActivity.stageEnteredAt as string, actor: moverOf(w, p, code), action: "activity.stage_entered",
      recordRef: { kind: "promotion", id: p.id }, summary: `${p.name} entered ${label(code)}${why === null ? "" : `: ${why}`}`, note: null
    });
  }
  return out;
}

/**
 * Adds the missing stage-entry rows at their place in time (the log stays in time order; the new ids continue after the
 * seed's own, so no existing row is renumbered). Idempotent: a second call adds none.
 */
export function withStageEntryRows(w: World): void {
  const rows = stageEntryRows(w);
  if (rows.length === 0) return;
  w.activity = [...w.activity, ...rows].map((a, i) => ({ a, i })).sort((x, y) => x.a.at.localeCompare(y.a.at) || x.i - y.i).map((x) => x.a);
}

/** Trade activities whose stageEnteredAt is not their latest moving row (what live would read differently); [] when in step. */
export function stageEntryDrift(w: Pick<World, "promotions" | "activity">): string[] {
  return w.promotions.filter(isTradeActivity).flatMap((p) => {
    const entered = p.tradeActivity.stageEnteredAt;
    if (entered === null) return [];
    const last = w.activity.filter((a) => a.recordRef.kind === "promotion" && a.recordRef.id === p.id && isStageMoveAction(a.action)).map((a) => a.at).sort().at(-1);
    return last === entered ? [] : [`${p.id} at ${p.tradeActivity.stageCode}: entered ${entered}, latest moving row ${last ?? "none"}`];
  });
}

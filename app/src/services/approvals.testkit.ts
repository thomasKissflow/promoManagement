// Test-only (never imported by the app): a trade activity submitted and approved on its own steps (tradeActivities.*),
// the way the rebuilt screens move it. The legacy submit / funds / authority / advance writes are gone (D62, fix-1), so
// the suites and the screen tests that need "Ramadan approved" or "a plan at funds review" walk the spine through here:
// each approval step is decided by a holder who may (the level's approver of record passes verifyApproval), the
// principal step by the principal's contact.
import { levelOfStage, stageAssignees, verifyApproval } from "@/domain/engines";
import type { ActivityStageCode, TradeActivity, World } from "@/domain/types";
import type { Services } from "./contracts";

type Svc = Services & { debugWorld(): World };

/** Funds review, the principal pre-agreement and the levels (the principal step is decided by principalDecide). */
export const isApprovalStep = (code: ActivityStageCode): boolean => code === "ACT.FUNDS" || code === "ACT.PRE" || levelOfStage(code) !== null;

export interface ApproveNotes {
  /** The funds review note (Act 7: the reallocation). */
  funds?: string;
  /** A note on every level. */
  levels?: string;
}

/** Submits the activity as its owner (or `by`) and stops where routing put it (funds review or the first level). */
export async function submitActivity(svc: Svc, id: string, by?: string): Promise<TradeActivity> {
  const p = (await svc.tradeActivities.get(id)) as TradeActivity;
  return svc.tradeActivities.submit(id, { byPersonId: by ?? p.ownerId });
}

/**
 * Decides every approval step until the activity leaves approval (funds review, pre-agreement, levels and, unless
 * `principal` is false, the principal step). Returns the activity where it stops (ACT.APPROVED for a plan that needs no
 * customer acceptance). The person deciding each step is whoever the step's assignees allow.
 */
export async function approveThrough(svc: Svc, id: string, notes: ApproveNotes = {}, opts: { principal?: boolean } = {}): Promise<TradeActivity> {
  for (let guard = 0; guard < 16; guard++) {
    const p = (await svc.tradeActivities.get(id)) as TradeActivity;
    const code = p.tradeActivity.stageCode;
    const w = svc.debugWorld();
    const people = stageAssignees(p, w).personIds;
    if (code === "ACT.PRINCIPAL" && opts.principal !== false) {
      const contact = people[0];
      if (contact === undefined) throw new Error(`nobody holds the principal step of ${id}`);
      await svc.tradeActivities.principalDecide(id, { byPersonId: contact, decision: "approve" });
      continue;
    }
    if (!isApprovalStep(code)) return p;
    const who = levelOfStage(code) !== null ? people.find((x) => verifyApproval(p, w, x).allowed) : people.find((x) => x !== p.ownerId);
    if (who === undefined) throw new Error(`nobody may approve ${id} at ${code}`);
    await svc.tradeActivities.approve(id, { byPersonId: who, note: code === "ACT.FUNDS" ? (notes.funds ?? null) : (notes.levels ?? null) });
  }
  throw new Error(`${id} did not leave the approval steps`);
}

/** Submitted and approved on the spine: ends at ACT.APPROVED (or the step after it the graph gives). */
export async function submitAndApprove(svc: Svc, id: string, notes: ApproveNotes = {}): Promise<TradeActivity> {
  await submitActivity(svc, id);
  return approveThrough(svc, id, notes);
}

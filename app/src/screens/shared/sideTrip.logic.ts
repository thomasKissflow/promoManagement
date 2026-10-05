// The KAM side trip's fast-forward (fix-1, checklist T3.4-09): Chill Back to School (PRM-2026-0147) walked on its own
// steps, as posting.spec plays it, to a principal dispute routed to the initiator: its two proposed deductions linked
// (M1 in the one-account demo), finance review sends it to posting, Commercial Finance approves the posting (a person,
// D29), the Simulated ERP references return, and Halden disputes the proof on pricing (Pricing Issue routes to the
// initiator, D59). Omar answers it on Execution & proof. Each step is decided by whoever holds it; a step already
// passed is skipped, so a second press changes nothing. Services only.
import { stageAssignees } from "@/domain/engines";
import type { Person, TradeActivity } from "@/domain/types";
import { readCollection } from "@/services/collections";
import type { Services } from "@/services/contracts";

export const SIDE_KAM_ACTIVITY = "PRM-2026-0147";
export const SIDE_KAM_DEDUCTIONS = ["DF-CLM-0612", "DF-CLM-0615"] as const;
export const SIDE_KAM_DISPUTE_NOTE = "The Orange 1.5L rate is above the agreement.";

export type SideKamOutcome = { kind: "ran"; steps: string[] } | { kind: "there"; stage: string } | { kind: "blocked"; reason: string };

const DISPUTED = new Set(["ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA"]);

export async function fastForwardToPrincipalDispute(s: Services): Promise<SideKamOutcome> {
  const people = (await readCollection(s, "people")) as Person[];
  const get = async () => (await s.tradeActivities.get(SIDE_KAM_ACTIVITY)) as TradeActivity | null;
  const holder = (p: TradeActivity) => stageAssignees(p, { people }).personIds[0] ?? null;
  const steps: string[] = [];
  let p = await get();
  if (p === null) return { kind: "blocked", reason: `${SIDE_KAM_ACTIVITY} is not in the data.` };
  if (DISPUTED.has(p.tradeActivity.stageCode)) return { kind: "there", stage: p.tradeActivity.stageCode };
  const analyst = people.find((x) => x.role === "claims")?.id ?? "";
  for (let guard = 0; guard < 8; guard++) {
    p = await get();
    if (p === null) break;
    const code = p.tradeActivity.stageCode;
    if (DISPUTED.has(code)) return { kind: "ran", steps };
    if (code === "ACT.EXEC" || code === "ACT.EXEC_LATE") {
      for (const id of SIDE_KAM_DEDUCTIONS) {
        const r = await s.claims.linkDeduction(id, { by: { kind: "human", personId: analyst }, activityId: SIDE_KAM_ACTIVITY });
        steps.push(`Linked ${id} (${r.mode})`);
      }
    } else if (code === "ACT.FIN") {
      await s.tradeActivities.financeDecide(SIDE_KAM_ACTIVITY, { by: { kind: "human", personId: holder(p) ?? analyst }, decision: ["send_to_posting"] });
      steps.push("Finance review: Send to posting");
    } else if (code === "ACT.POST_APPR") {
      const by = holder(p);
      if (by === null) return { kind: "blocked", reason: "Nobody holds posting approval." };
      await s.tradeActivities.approvePosting(SIDE_KAM_ACTIVITY, { by: { kind: "human", personId: by } });
      steps.push("Posting approved (Simulated ERP)");
    } else if (code === "ACT.ERP") {
      const by = holder(p);
      if (by === null) return { kind: "blocked", reason: "Nobody holds ERP posting." };
      await s.tradeActivities.completeErp(SIDE_KAM_ACTIVITY, { by: { kind: "human", personId: by } });
      steps.push("ERP references returned (Simulated ERP)");
    } else if (code === "ACT.P_ACCEPT") {
      const by = holder(p);
      if (by === null) return { kind: "blocked", reason: "Nobody holds the principal's acceptance." };
      await s.tradeActivities.principalDispute(SIDE_KAM_ACTIVITY, { byPersonId: by, reason: "price_mismatch", note: SIDE_KAM_DISPUTE_NOTE });
      steps.push("The principal disputed on pricing: routed to the initiator");
    } else {
      return { kind: "blocked", reason: `${p.name} is at a step this fast-forward does not take on (${code}).` };
    }
  }
  return { kind: "ran", steps };
}

/** What the guided demo says after the press. */
export function sideKamMessage(o: SideKamOutcome): { tone: "proof" | "attention"; text: string } {
  if (o.kind === "ran") return { tone: "proof", text: `Chill Back to School: ${o.steps.join(" · ")}. Omar answers it on Execution & proof (all ERP steps simulated).` };
  if (o.kind === "there") return { tone: "proof", text: "Chill Back to School already waits on the initiator's answer to the principal's dispute." };
  return { tone: "attention", text: `Nothing changed: ${o.reason}` };
}

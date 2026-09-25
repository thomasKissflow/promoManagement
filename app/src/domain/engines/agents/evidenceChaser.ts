// Evidence Chaser (G7, Rules): for promotions in market, chases stores with no photo before the window closes.
import type { AgentPolicy, Id, Promotion, StoreVisit, World } from "@/domain/types";
import { dubaiDayIndex } from "@/lib/time";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ChaseAction = "nudge" | "replan" | "escalate" | "none";

export interface ChaserDecision extends DecisionBase {
  promotionId: Id;
  /** Whole Dubai days from asOf to the window's last day (0 = closes today). */
  daysLeft: number;
  stores: Array<{ storeId: Id; action: ChaseAction; visitId: Id | null; reason: string }>;
}

/** Mechanics whose claim needs a store photo. */
export const PHOTO_MECHANICS: ReadonlySet<Id> = new Set(["mech-display", "mech-listing", "mech-sampling"]);

export function evidenceChaser(p: Promotion, w: Pick<World, "promotionLines" | "evidence" | "storeVisits">, asOf: string, policy: AgentPolicy): ChaserDecision {
  const chaseDays = policyValue(policy, "chaseDaysBefore", 5);
  const escalateDays = policyValue(policy, "escalateDaysBefore", 2);
  const daysLeft = dubaiDayIndex(Date.parse(p.end)) - dubaiDayIndex(Date.parse(asOf));
  const base = { promotionId: p.id, daysLeft, policyApplied: { chaseDaysBefore: chaseDays, escalateDaysBefore: escalateDays } };
  if (!policy.enabled) return { ...base, outcome: "skipped", stores: [], reasons: [SWITCHED_OFF], escalatedTo: null };
  const inMarket = p.status === "approved" && p.start <= asOf && daysLeft >= 0;
  const needsPhotos = w.promotionLines.some((l) => l.promotionId === p.id && PHOTO_MECHANICS.has(l.mechanicId));
  if (!inMarket || !needsPhotos) return { ...base, outcome: "skipped", stores: [], reasons: [inMarket ? "No mechanic needs store photos." : "The promotion is not in market."], escalatedTo: null };
  const today = asOf.slice(0, 10);
  const stores: ChaserDecision["stores"] = [];
  for (const storeId of p.storeIds) {
    if (w.evidence.some((e) => e.promotionId === p.id && e.storeId === storeId)) continue;
    const visit: StoreVisit | undefined = w.storeVisits.find((v) => v.promotionId === p.id && v.storeId === storeId);
    const visitId = visit?.id ?? null;
    if (daysLeft <= escalateDays) stores.push({ storeId, action: "escalate", visitId, reason: `No proof ${daysLeft} ${daysLeft === 1 ? "day" : "days"} before the window closes.` });
    else if (visit?.status === "missed") stores.push({ storeId, action: "replan", visitId, reason: "The planned visit was missed." });
    else if (visit?.status === "scheduled" && visit.scheduledFor.slice(0, 10) <= today) stores.push({ storeId, action: "nudge", visitId, reason: "Visit due today and no photo yet." });
    else if (visit === undefined || visit.scheduledFor > p.end) stores.push({ storeId, action: "replan", visitId, reason: "No visit is planned inside the window." });
    else if (daysLeft <= chaseDays) stores.push({ storeId, action: "nudge", visitId, reason: `The window closes in ${daysLeft} days.` });
  }
  const escalate = stores.some((s) => s.action === "escalate");
  const acted = stores.filter((s) => s.action !== "none");
  return { ...base, outcome: acted.length === 0 ? "skipped" : escalate ? "escalated" : "done", stores, reasons: acted.length === 0 ? ["Every store has a photo or a visit in time."] : acted.map((s) => `${s.storeId}: ${s.reason}`), escalatedTo: escalate ? "trade" : null };
}

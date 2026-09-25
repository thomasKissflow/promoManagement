// Evidence Chaser (G7, Rules): for promotions in market, chases stores with no photo before the window closes.
import { AGENTS, type AgentPolicy, type Id, type Promotion, type StoreVisit, type World } from "@/domain/types";
import { addDays, dubaiDayIndex } from "@/lib/time";
import { isPhotoMechanic, mechanicIdsWhere } from "../mechanics";
import { POLICY_DEFAULTS, policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ChaseAction = "nudge" | "replan" | "escalate" | "none";

export type ChaserWorld = Pick<World, "promotionLines" | "evidence" | "storeVisits" | "mechanics" | "stores">;

export interface ChaserDecision extends DecisionBase {
  promotionId: Id;
  /** Whole Dubai days from asOf to the window's last day (0 = closes today). */
  daysLeft: number;
  stores: Array<{ storeId: Id; action: ChaseAction; visitId: Id | null; reason: string }>;
}

const days = (k: number): string => `${k} ${k === 1 ? "day" : "days"}`;

export function evidenceChaser(p: Promotion, w: ChaserWorld, asOf: string, policy: AgentPolicy): ChaserDecision {
  const chaseDays = policyValue(policy, "chaseDaysBefore", POLICY_DEFAULTS.evidence_chaser.chaseDaysBefore);
  const escalateDays = policyValue(policy, "escalateDaysBefore", POLICY_DEFAULTS.evidence_chaser.escalateDaysBefore);
  const daysLeft = dubaiDayIndex(Date.parse(p.end)) - dubaiDayIndex(Date.parse(asOf));
  const base = { promotionId: p.id, daysLeft, policyApplied: { chaseDaysBefore: chaseDays, escalateDaysBefore: escalateDays } };
  if (!policy.enabled) return { ...base, outcome: "skipped", stores: [], reasons: [SWITCHED_OFF], escalatedTo: null };
  const inMarket = p.status === "approved" && p.start <= asOf && daysLeft >= 0;
  const photo = mechanicIdsWhere(w.mechanics, isPhotoMechanic);
  const needsPhotos = w.promotionLines.some((l) => l.promotionId === p.id && photo.has(l.mechanicId));
  if (!inMarket || !needsPhotos) return { ...base, outcome: "skipped", stores: [], reasons: [inMarket ? "No mechanic needs store photos." : "The promotion is not in market."], escalatedTo: null };
  const today = asOf.slice(0, 10);
  // The window's last day is inclusive: a visit is in time when it is scheduled before the day after it.
  const closesAt = addDays(p.end, 1);
  const stores: ChaserDecision["stores"] = [];
  for (const storeId of p.storeIds) {
    if (w.evidence.some((e) => e.promotionId === p.id && e.storeId === storeId)) continue;
    const visit: StoreVisit | undefined = w.storeVisits.find((v) => v.promotionId === p.id && v.storeId === storeId);
    const visitId = visit?.id ?? null;
    if (daysLeft <= escalateDays) stores.push({ storeId, action: "escalate", visitId, reason: `No proof ${days(daysLeft)} before the window closes.` });
    else if (visit?.status === "missed") stores.push({ storeId, action: "replan", visitId, reason: "The planned visit was missed." });
    else if (visit?.status === "scheduled" && visit.scheduledFor.slice(0, 10) <= today) stores.push({ storeId, action: "nudge", visitId, reason: "Visit due today and no photo yet." });
    else if (visit === undefined || visit.scheduledFor >= closesAt) stores.push({ storeId, action: "replan", visitId, reason: "No visit is planned inside the window." });
    else if (daysLeft <= chaseDays) stores.push({ storeId, action: "nudge", visitId, reason: `The window closes in ${days(daysLeft)}.` });
  }
  const escalate = stores.some((s) => s.action === "escalate");
  const acted = stores.filter((s) => s.action !== "none");
  const storeName = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  return { ...base, outcome: acted.length === 0 ? "skipped" : escalate ? "escalated" : "done", stores, reasons: acted.length === 0 ? ["Every store has a photo or a visit in time."] : acted.map((s) => `${storeName(s.storeId)}: ${s.reason}`), escalatedTo: escalate ? AGENTS.evidence_chaser.escalatesTo : null };
}

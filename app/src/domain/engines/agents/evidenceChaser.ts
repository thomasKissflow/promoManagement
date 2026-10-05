// Evidence Chaser (G7, Rules): for activities in market (execution, or execution with the proof overdue: stage codes, not
// the legacy status, D62), chases stores with no photo before the window closes; and on Proof_Due_Date itself (zero lead
// time) nudges the initiator when lines still have no proof. The move EXEC → EXEC_LATE once the date has passed is the
// Deadline Shepherd's (design §2.4 transitions; proofOverdueMove below).
import { AGENTS, type AgentPolicy, type Id, type Promotion, type PromotionLine, type StoreVisit, type TradeActivity, type World } from "@/domain/types";
import { addDays, dubaiDayIndex } from "@/lib/time";
import { isPhotoMechanic, mechanicIdsWhere } from "../mechanics";
import { isInMarket } from "../stagePredicates";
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
  const inMarket = isInMarket(p) && p.start <= asOf && daysLeft >= 0;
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

// ── Proof due (rebase T3.4, design §2.4 ACT.EXEC → ACT.EXEC_LATE; checklist T3.4-08) ───────────────────────────────

export interface ProofDueFacts {
  /** Proof_Due_Date: the stored one, else the activity's end + proof.graceDays (what the services write at Execution). */
  due: string;
  /** Activity lines with no proof attached yet (no Proof_Ref, or a proof status of none). */
  linesWithoutProof: Id[];
  /** A deduction is linked, requested or proposed for the activity: its claim arrives by deduction (decision 28), not by proof. */
  claimedByDeduction: boolean;
}

export interface ProofDueDecision extends DecisionBase {
  activityId: Id;
  due: string;
  /** Whole Dubai days from asOf to the due date (0 = due today, negative = past). */
  daysLeft: number;
  action: "nudge" | "none";
}

/** Proof_Due_Date of an activity: stored, else end + grace days. */
export const proofDueOf = (p: Pick<TradeActivity, "end" | "tradeActivity">, graceDays: number): string => p.tradeActivity.proofDueAt ?? addDays(p.end, graceDays);

export function proofDueFacts(p: TradeActivity, lines: readonly PromotionLine[], graceDays: number, claimedByDeduction: boolean): ProofDueFacts {
  const own = lines.filter((l) => l.promotionId === p.id);
  return {
    due: proofDueOf(p, graceDays),
    linesWithoutProof: own.filter((l) => (l.tradeLine?.claim.proofRef ?? null) === null || (l.tradeLine?.claim.proofStatus ?? "none") === "none").map((l) => l.id),
    claimedByDeduction: claimedByDeduction || p.tradeActivity.deduction.claimSource === "deduction"
  };
}

/**
 * The Chaser's proof-due nudge: zero lead time, so nothing before the due date; on and after it, while the activity is
 * still at execution with lines that have no proof, the initiator is nudged once. An activity whose claim arrives by a
 * deduction is left alone (its proof is the deduction's, decision 28).
 */
export function proofDueNudge(p: TradeActivity, f: ProofDueFacts, asOf: string, policy: AgentPolicy): ProofDueDecision {
  const daysLeft = dubaiDayIndex(Date.parse(f.due)) - dubaiDayIndex(Date.parse(asOf));
  const base = { activityId: p.id, due: f.due, daysLeft, policyApplied: { leadDays: 0 } };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  const skip = (why: string): ProofDueDecision => ({ ...base, outcome: "skipped", action: "none", reasons: [why], escalatedTo: null });
  if (p.tradeActivity.stageCode !== "ACT.EXEC") return skip("Not at execution.");
  if (f.claimedByDeduction) return skip("Its claim arrives by a deduction.");
  if (daysLeft > 0) return skip(`Proof is due in ${days(daysLeft)}: no nudge before the due date.`);
  if (f.linesWithoutProof.length === 0) return skip("Every line has its proof.");
  const when = daysLeft === 0 ? "today" : `${days(-daysLeft)} ago`;
  return { ...base, outcome: "done", action: "nudge", reasons: [`Proof was due ${when} (${f.due.slice(0, 10)}): ${f.linesWithoutProof.length} ${f.linesWithoutProof.length === 1 ? "line has" : "lines have"} no proof.`], escalatedTo: null };
}

export interface ProofOverdueDecision extends DecisionBase {
  activityId: Id;
  due: string;
  action: "move" | "none";
}

/** The Deadline Shepherd's move: past Proof_Due_Date at execution with proof missing → Proof overdue (the claim cap still applies). */
export function proofOverdueMove(p: TradeActivity, f: ProofDueFacts, asOf: string, policy: AgentPolicy): ProofOverdueDecision {
  const base = { activityId: p.id, due: f.due, policyApplied: {} };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  const skip = (why: string): ProofOverdueDecision => ({ ...base, outcome: "skipped", action: "none", reasons: [why], escalatedTo: null });
  if (p.tradeActivity.stageCode !== "ACT.EXEC") return skip("Not at execution.");
  if (f.claimedByDeduction) return skip("Its claim arrives by a deduction.");
  if (Date.parse(asOf) <= Date.parse(f.due)) return skip(`Proof is due ${f.due.slice(0, 10)}: not overdue yet.`);
  if (f.linesWithoutProof.length === 0) return skip("Every line has its proof.");
  return { ...base, outcome: "done", action: "move", reasons: [`Proof was due ${f.due.slice(0, 10)} and ${f.linesWithoutProof.length} ${f.linesWithoutProof.length === 1 ? "line has" : "lines have"} none: moved to Proof overdue.`], escalatedTo: null };
}

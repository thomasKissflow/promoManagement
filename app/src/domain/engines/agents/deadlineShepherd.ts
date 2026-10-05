// Deadline Shepherd (G8, Rules): lists non-responders while a readiness window is open, reminds at T−reminderHours,
// locks at the deadline and escalates a missing critical (tier A) store. Also derives readiness shortfall and variance.
// Since the rebase it also moves an approval level past its SLA into the overdue twin and confirms an approved activity
// at its start date (design v2 §2.4 transitions performed by agents).
import { AGENTS, type AgentPolicy, type Id, type PolicySetting, type StoreReadiness, type TradeActivity, type World } from "@/domain/types";
import { approvalSla } from "../activity";
import { settingValue } from "../settings";
import { POLICY_DEFAULTS, policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface ReadinessPosition {
  readinessId: Id;
  storeId: Id;
  /** Planned cases the ERP stock cannot cover (0 when covered). */
  stockShortfall: number;
  confirmed: boolean;
  /** received − confirmed; null until receipt is recorded. Negative = short. */
  receiptVariance: number | null;
}

export function readinessPosition(r: StoreReadiness): ReadinessPosition {
  return {
    readinessId: r.id,
    storeId: r.storeId,
    stockShortfall: Math.max(0, r.plannedQty - r.erpStockQty),
    confirmed: r.confirmedQty !== null,
    receiptVariance: r.receivedQty === null || r.confirmedQty === null ? null : r.receivedQty - r.confirmedQty
  };
}

export interface ShepherdDecision extends DecisionBase {
  promotionId: Id;
  action: "list" | "remind" | "lock" | "none";
  /** The window's deadline (earliest confirmBy among the rows). */
  deadline: string | null;
  nonResponderStoreIds: Id[];
  criticalMissingStoreIds: Id[];
}

export function deadlineShepherd(promotionId: Id, w: Pick<World, "storeReadiness" | "stores">, asOf: string, policy: AgentPolicy): ShepherdDecision {
  const reminderHours = policyValue(policy, "reminderHours", POLICY_DEFAULTS.deadline_shepherd.reminderHours);
  const rows = w.storeReadiness.filter((r) => r.promotionId === promotionId);
  const deadline = rows.map((r) => r.confirmBy).sort()[0] ?? null;
  const nonResponders = rows.filter((r) => r.confirmedQty === null).map((r) => r.storeId);
  const critical = nonResponders.filter((s) => w.stores.find((x) => x.id === s)?.tier === "A");
  const base = { promotionId, deadline, nonResponderStoreIds: nonResponders, criticalMissingStoreIds: [] as Id[], policyApplied: { reminderHours } };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  if (deadline === null || nonResponders.length === 0) return { ...base, outcome: "skipped", action: "none", reasons: ["Every store has confirmed."], escalatedTo: null };
  const now = Date.parse(asOf);
  const due = Date.parse(deadline);
  const count = `${nonResponders.length} ${nonResponders.length === 1 ? "store has" : "stores have"} not confirmed quantities.`;
  if (now >= due) {
    return { ...base, criticalMissingStoreIds: critical, outcome: critical.length > 0 ? "escalated" : "done", action: "lock", reasons: [`Window locked. ${count}`, ...critical.map((s) => `${s} is a tier A store.`)], escalatedTo: critical.length > 0 ? AGENTS.deadline_shepherd.escalatesTo : null };
  }
  if (now >= due - reminderHours * 3_600_000) return { ...base, outcome: "done", action: "remind", reasons: [`The window closes within ${reminderHours} ${reminderHours === 1 ? "hour" : "hours"}. ${count}`], escalatedTo: null };
  return { ...base, outcome: "done", action: "list", reasons: [count], escalatedTo: null };
}

// ── The approval SLA and the start-date confirmation (rebase T2.4, design v2 §2.4 transitions table) ─────────────────

export interface ApprovalSlaDecision extends DecisionBase {
  promotionId: Id;
  /** "escalate": the level passed its deadline, so the Shepherd sets SLA_Breached_Ln and submits into the overdue twin (P4). */
  action: "escalate" | "none";
  level: number | null;
  dueAt: string | null;
}

/**
 * A level past policy sla.approvalDays (from when the level was entered) is moved into its overdue twin. Kissflow does
 * not move items on a breach (P4): the Shepherd sets the flag and submits in the presenter's session; where the session
 * does not hold the step the runtime notifies the escalation instead (soft escalation). Pure: asOf is passed in.
 */
export function shepherdApprovalSla(p: TradeActivity, settings: readonly PolicySetting[], asOf: string, policy: AgentPolicy): ApprovalSlaDecision {
  const sla = approvalSla(p, settings, asOf);
  const days = settingValue(settings, "sla.approvalDays");
  const base = { promotionId: p.id, level: sla?.level ?? null, dueAt: sla?.dueAt ?? null, policyApplied: { approvalDays: days } };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  if (sla === null) return { ...base, outcome: "skipped", action: "none", reasons: ["Not waiting at an approval level."], escalatedTo: null };
  if (sla.inTwin) return { ...base, outcome: "skipped", action: "none", reasons: [`Already in the overdue step of level ${sla.level}.`], escalatedTo: null };
  if (!sla.overdue) return { ...base, outcome: "skipped", action: "none", reasons: [`Level ${sla.level} is due ${sla.dueAt.slice(0, 10)}.`], escalatedTo: null };
  return { ...base, outcome: "done", action: "escalate", reasons: [`Level ${sla.level} passed its ${days}-day approval deadline (due ${sla.dueAt.slice(0, 10)}).`], escalatedTo: null };
}

export interface StartConfirmDecision extends DecisionBase {
  promotionId: Id;
  /**
   * "confirm": the start date is reached at Approved, so the Shepherd submits: Activity_Status Confirmed In Progress, or,
   * when the customer holds the activity, the hold stays and the graph takes it to On hold.
   */
  action: "confirm" | "none";
  /** The customer holds the activity (Activity_Status On Hold By Customer): the confirm keeps the hold. */
  held?: boolean;
}

/** At ACT.APPROVED on or after the start date (design §2.4, the A11 transition the reference built and never fired). */
export function shepherdStartConfirm(p: TradeActivity, asOf: string, policy: AgentPolicy): StartConfirmDecision {
  const base = { promotionId: p.id, policyApplied: {} };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  if (p.tradeActivity.stageCode !== "ACT.APPROVED") return { ...base, outcome: "skipped", action: "none", reasons: ["Not at Approved."], escalatedTo: null };
  if (Date.parse(asOf) < Date.parse(p.start)) return { ...base, outcome: "skipped", action: "none", reasons: [`Starts ${p.start.slice(0, 10)}.`], escalatedTo: null };
  const held = p.tradeActivity.activityStatus === "on_hold_by_customer";
  const why = held ? `The start date ${p.start.slice(0, 10)} is reached; the customer holds the activity, so it moves on with the hold kept.` : `The start date ${p.start.slice(0, 10)} is reached: confirmed in progress.`;
  return { ...base, outcome: "done", action: "confirm", held, reasons: [why], escalatedTo: null };
}

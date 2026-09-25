// Deadline Shepherd (G8, Rules): lists non-responders while a readiness window is open, reminds at T−reminderHours,
// locks at the deadline and escalates a missing critical (tier A) store. Also derives readiness shortfall and variance.
import { AGENTS, type AgentPolicy, type Id, type StoreReadiness, type World } from "@/domain/types";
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

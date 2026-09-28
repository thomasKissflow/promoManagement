// Admin · Policies (record, read-only): the thresholds and tolerances the code actually enforces, read straight from
// the constants and the Policy record the engines import — nothing here is retyped, and nothing unused is shown
// (Policy carries a few seeded fields no engine reads any more; they are left out on purpose).
import { CONFIDENCE_WEIGHTS, ERP_WARN_SHARE, POLICY_DEFAULTS, type DefaultedAgent } from "@/domain/engines";
import { AGENTS, type Mechanic, type Policy, type World } from "@/domain/types";
import { READINESS_WINDOW_DAYS } from "@/services/contracts";
import { POLICY_FIELDS, type PolicyField } from "./agents.logic";

export const POLICIES_KEYS = ["policies", "mechanics"] as const;
export type PoliciesSlice = Pick<World, (typeof POLICIES_KEYS)[number]>;

export interface MechanicTolerance {
  mechanicId: string;
  name: string;
  tolerancePct: number;
  evidence: Mechanic["claimRule"]["evidence"];
  qtyUnit: string;
}

export interface AgentDefaultField {
  field: PolicyField;
  value: number;
}

export interface AgentDefaultRow {
  agent: DefaultedAgent;
  name: string;
  editHref: string;
  fields: AgentDefaultField[];
}

export interface PoliciesView {
  policy: Policy | null;
  mechanicTolerances: MechanicTolerance[];
  confidenceWeights: typeof CONFIDENCE_WEIGHTS;
  erpWarnShare: number;
  readinessWindowDays: number;
  agentDefaults: AgentDefaultRow[];
}

export function policiesView(w: PoliciesSlice, editHref: string): PoliciesView {
  const policy = w.policies[0] ?? null;
  const mechanicTolerances = [...w.mechanics]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => ({ mechanicId: m.id, name: m.name, tolerancePct: m.claimRule.tolerancePct, evidence: m.claimRule.evidence, qtyUnit: m.claimRule.qtyUnit }));
  const agentDefaults: AgentDefaultRow[] = (Object.keys(POLICY_DEFAULTS) as DefaultedAgent[]).map((agent) => ({
    agent,
    name: AGENTS[agent].name,
    editHref,
    fields: POLICY_FIELDS[agent].map((field) => ({ field, value: (POLICY_DEFAULTS[agent] as Record<string, number>)[field.key] }))
  }));
  return { policy, mechanicTolerances, confidenceWeights: CONFIDENCE_WEIGHTS, erpWarnShare: ERP_WARN_SHARE, readinessWindowDays: READINESS_WINDOW_DAYS, agentDefaults };
}
